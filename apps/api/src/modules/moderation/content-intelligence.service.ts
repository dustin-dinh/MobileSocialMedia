import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { CORE_CATEGORIES, CoreCategory, normalizeCoreCategory } from './core-categories';
import { ImageModerationService } from './image-moderation.service';
import { hasScamWarning, normalizeVietnamese } from './text-safety';

const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_GEMINI_EMBEDDING_MODEL = 'gemini-embedding-001';
const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const FLASH_TIMEOUT_MS = 15_000;
const EMBEDDING_TIMEOUT_MS = 10_000;
const MAX_VISUAL_ASSETS = 2;
const MAX_TAGS_PER_POST = 8;
const EMBEDDING_DIMENSIONS = 768;

type ModerationVerdictStatus = 'APPROVED' | 'PENDING' | 'REJECTED';

type GeminiAnalysisResult = {
    moderation: {
        status: ModerationVerdictStatus;
        nsfwScore: number;
        violenceScore: number;
        sensitive: boolean;
        reason: string | null;
    };
    classification: {
        primaryCategory: CoreCategory | null;
        autoTags: string[];
        visualSummary: string;
    };
};

type FetchedVisualAsset = {
    mediaId: string;
    mediaType: string;
    alreadySensitive: boolean;
    buffer: Buffer;
    mimeType: string;
};

export function normalizeTagSlug(raw: string): string | null {
    const cleaned = normalizeVietnamese(raw.replace(/^#+/, '').trim())
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');

    if (!cleaned || cleaned.length > 40) {
        return null;
    }

    return cleaned;
}

export function extractManualHashtags(content: string | null | undefined): string[] {
    if (!content) {
        return [];
    }

    const matches = content.match(/#([\p{L}\p{N}_][\p{L}\p{N}_.-]*)/gu) ?? [];
    const seen = new Set<string>();

    for (const match of matches) {
        const slug = normalizeTagSlug(match);
        if (slug) {
            seen.add(slug);
        }
    }

    return [...seen];
}

function clampScore(value: unknown): number {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        return 0;
    }
    return Math.min(1, Math.max(0, value));
}

function parseModerationStatus(value: unknown): ModerationVerdictStatus {
    if (typeof value !== 'string') {
        return 'APPROVED';
    }
    const upper = value.trim().toUpperCase();
    if (upper === 'REJECTED' || upper === 'PENDING' || upper === 'APPROVED') {
        return upper;
    }
    return 'APPROVED';
}

function stripJsonFences(text: string): string {
    return text
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
}

async function readErrorSnippet(response: Response): Promise<string> {
    const raw =
        typeof response.text === 'function'
            ? await response.text().catch(() => '')
            : '';
    return raw.replace(/\s+/g, ' ').trim().slice(0, 300);
}

@Injectable()
export class ContentIntelligenceService {
    private readonly logger = new Logger(ContentIntelligenceService.name);

    constructor(
        private readonly prisma: PrismaService,
        private readonly configService: ConfigService,
        private readonly storageService: StorageService,
        private readonly imageModeration: ImageModerationService,
    ) { }

    // Chạy nền (fire-and-forget) sau khi tạo bài viết để không làm chậm hoặc làm lỗi response cho client.
    schedulePostAnalysis(postId: string): void {
        void this.analyzePost(postId).catch((error) => {
            this.logger.warn(
                `Background content intelligence failed for post ${postId}: ${(error as Error).message}`,
            );
        });
    }

    async analyzePost(postId: string): Promise<void> {
        try {
            const post = await this.prisma.post.findUnique({
                where: { id: postId },
                select: {
                    id: true,
                    content: true,
                    deletedAt: true,
                    moderationStatus: true,
                    category: true,
                    media: {
                        orderBy: { order: 'asc' },
                        select: {
                            id: true,
                            type: true,
                            url: true,
                            thumbnailUrl: true,
                            sensitive: true,
                        },
                    },
                },
            });

            if (!post || post.deletedAt) {
                return;
            }

            // Bước A: Tách hashtag thủ công bằng Regex và kiểm tra tín hiệu lừa đảo từ text-safety.ts.
            const manualTags = extractManualHashtags(post.content);
            const scamHint = hasScamWarning(post.content);
            const visualAssets = await this.fetchVisualAssets(post.media);

            const apiKey = this.configService.get<string>('GEMINI_API_KEY')?.trim() || '';
            const flashModel =
                this.configService.get<string>('GEMINI_MODEL')?.trim() || DEFAULT_GEMINI_MODEL;
            const embeddingModel =
                this.configService.get<string>('GEMINI_EMBEDDING_MODEL')?.trim() ||
                DEFAULT_GEMINI_EMBEDDING_MODEL;

            let flashOutcome: {
                result: GeminiAnalysisResult;
                textOnlyFallback: boolean;
            } | null = null;

            // Bước B: Gọi Gemini Flash 2-trong-1 (kiểm duyệt + phân loại). Lỗi/thiếu key -> fallback cục bộ.
            if (apiKey) {
                flashOutcome = await this.callGeminiFlash(
                    apiKey,
                    flashModel,
                    post.content,
                    scamHint,
                    visualAssets,
                );
            } else {
                this.logger.debug(
                    `GEMINI_API_KEY is missing; using local fallback for post ${postId}.`,
                );
            }

            const aiResult = flashOutcome?.result ?? null;
            let resolvedCategory: CoreCategory | null = normalizeCoreCategory(post.category);
            let visualSummary = '';
            let autoTags: string[] = [];

            if (aiResult) {
                resolvedCategory = aiResult.classification.primaryCategory ?? resolvedCategory;
                visualSummary = aiResult.classification.visualSummary;
                autoTags = aiResult.classification.autoTags;

                await this.applyAiModerationAndCategory(
                    post.id,
                    post.moderationStatus,
                    post.category,
                    aiResult,
                    visualAssets,
                );

                // Nếu chỉ fallback text-only thành công sau lỗi ảnh HTTP 400, vẫn chạy ONNX cục bộ cho cờ sensitive.
                if (flashOutcome?.textOnlyFallback && visualAssets.length > 0) {
                    await this.applyLocalFallbackModeration(visualAssets);
                }
            } else {
                await this.applyLocalFallbackModeration(visualAssets);
            }

            // Bước C: Gộp hashtag thủ công + tự động (tối đa 8 tag/bài) và upsert Tag/PostTag không đếm trùng.
            const mergedTags = this.mergeTags(manualTags, autoTags);
            await this.persistPostTags(post.id, mergedTags, resolvedCategory);

            // Bước D: Tạo vector embedding 768 chiều và lưu vào PostEmbedding (lỗi thì cảnh báo & bỏ qua).
            if (apiKey) {
                await this.generateAndStoreEmbedding(
                    apiKey,
                    embeddingModel,
                    post.id,
                    post.content,
                    visualSummary,
                    mergedTags,
                );
            }
        } catch (error) {
            this.logger.warn(
                `Content intelligence pipeline error for post ${postId}: ${(error as Error).message}`,
            );
        }
    }

    private async fetchVisualAssets(
        mediaRows: {
            id: string;
            type: string;
            url: string;
            thumbnailUrl: string | null;
            sensitive: boolean;
        }[],
    ): Promise<FetchedVisualAsset[]> {
        const assets: FetchedVisualAsset[] = [];

        for (const item of mediaRows) {
            if (assets.length >= MAX_VISUAL_ASSETS) {
                break;
            }

            const targetUrl =
                item.type === 'image'
                    ? item.url
                    : item.type === 'video' && item.thumbnailUrl
                        ? item.thumbnailUrl
                        : null;

            if (!targetUrl) {
                continue;
            }

            const loaded = await this.storageService.getObjectBuffer(targetUrl);
            if (!loaded) {
                continue;
            }

            assets.push({
                mediaId: item.id,
                mediaType: item.type,
                alreadySensitive: item.sensitive,
                buffer: loaded.buffer,
                mimeType: loaded.contentType,
            });
        }

        return assets;
    }

    private async sendFlashRequest(
        url: string,
        apiKey: string,
        parts: Record<string, unknown>[],
    ): Promise<Response> {
        return fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': apiKey,
            },
            body: JSON.stringify({
                contents: [{ parts }],
                generationConfig: {
                    responseMimeType: 'application/json',
                    temperature: 0.1,
                },
            }),
            signal: AbortSignal.timeout(FLASH_TIMEOUT_MS),
        });
    }

    private async callGeminiFlash(
        apiKey: string,
        model: string,
        caption: string | null,
        scamHint: boolean,
        visualAssets: FetchedVisualAsset[],
    ): Promise<{ result: GeminiAnalysisResult; textOnlyFallback: boolean } | null> {
        const prompt = [
            'Bạn là hệ thống kiểm duyệt nội dung và phân loại chủ đề cho mạng xã hội tiếng Việt (18+).',
            'Hãy phân tích nội dung bài viết (chữ và hình ảnh đính kèm nếu có) và trả về DUY NHẤT JSON hợp lệ theo schema sau:',
            '{',
            '  "moderation": {',
            '    "status": "APPROVED" | "PENDING" | "REJECTED",',
            '    "nsfwScore": number,',
            '    "violenceScore": number,',
            '    "sensitive": boolean,',
            '    "reason": string | null',
            '  },',
            '  "classification": {',
            `    "primaryCategory": one of [${CORE_CATEGORIES.join(', ')}],`,
            '    "autoTags": string[] (3-5 slug ngắn chữ thường không dấu nối bằng dấu gạch ngang),',
            '    "visualSummary": string (mô tả ngắn gọn nội dung ảnh/bài viết bằng tiếng Việt)',
            '  }',
            '}',
            'Quy tắc kiểm duyệt:',
            '- "APPROVED": bài viết bình thường, an toàn.',
            '- "PENDING": nội dung nhạy cảm, cần làm mờ hoặc nghi ngờ lừa đảo/bạo lực nhẹ cần quản trị viên xem.',
            '- "REJECTED": chỉ dùng khi vi phạm nghiêm trọng rõ ràng (khiêu dâm/NSFW nặng, bạo lực đẫm máu, xâm hại trẻ em, lừa đảo rõ rệt).',
            '- "sensitive": true nếu ảnh chứa nội dung gợi dục/nhạy cảm/máu me cần làm mờ.',
            `Caption bài viết: ${caption?.trim() || '(không có chữ)'}`,
            `Cảnh báo từ khóa lừa đảo nội bộ: ${scamHint ? 'có dấu hiệu từ khóa rủi ro' : 'không'}`,
        ].join('\n');

        const parts: Record<string, unknown>[] = [{ text: prompt }];
        for (const asset of visualAssets) {
            parts.push({
                inlineData: {
                    mimeType: asset.mimeType,
                    data: asset.buffer.toString('base64'),
                },
            });
        }

        const url = `${GEMINI_BASE_URL}/${encodeURIComponent(model)}:generateContent`;

        try {
            let response = await this.sendFlashRequest(url, apiKey, parts);
            let textOnlyFallback = false;

            if (!response.ok) {
                const snippet = await readErrorSnippet(response);
                const detail = snippet ? `: ${snippet}` : '';

                if (response.status === 400 && visualAssets.length > 0) {
                    this.logger.warn(
                        `Gemini Flash returned HTTP 400 with attached media${detail}; retrying once with text-only prompt.`,
                    );
                    textOnlyFallback = true;
                    response = await this.sendFlashRequest(url, apiKey, [{ text: prompt }]);

                    if (!response.ok) {
                        const retrySnippet = await readErrorSnippet(response);
                        const retryDetail = retrySnippet ? `: ${retrySnippet}` : '';
                        this.logger.warn(
                            `Gemini Flash text-only retry returned HTTP ${response.status}${retryDetail}; falling back to local moderation.`,
                        );
                        return null;
                    }
                } else {
                    this.logger.warn(
                        `Gemini Flash returned HTTP ${response.status}${detail}; falling back to local moderation.`,
                    );
                    return null;
                }
            }

            const payload = (await response.json()) as {
                candidates?: {
                    content?: { parts?: { text?: string }[] };
                }[];
            };
            const rawText = payload?.candidates?.[0]?.content?.parts
                ?.map((part) => part.text ?? '')
                .join('')
                .trim();

            if (!rawText) {
                this.logger.warn('Gemini Flash returned empty content; using fallback.');
                return null;
            }

            const parsed = JSON.parse(stripJsonFences(rawText)) as {
                moderation?: {
                    status?: unknown;
                    nsfwScore?: unknown;
                    violenceScore?: unknown;
                    sensitive?: unknown;
                    reason?: unknown;
                };
                classification?: {
                    primaryCategory?: unknown;
                    autoTags?: unknown;
                    visualSummary?: unknown;
                };
            };

            if (!parsed || typeof parsed !== 'object') {
                return null;
            }

            const rawAutoTags = Array.isArray(parsed.classification?.autoTags)
                ? parsed.classification.autoTags
                : [];
            const normalizedAutoTags: string[] = [];
            for (const tag of rawAutoTags) {
                if (typeof tag === 'string') {
                    const slug = normalizeTagSlug(tag);
                    if (slug) {
                        normalizedAutoTags.push(slug);
                    }
                }
            }

            return {
                result: {
                    moderation: {
                        status: parseModerationStatus(parsed.moderation?.status),
                        nsfwScore: clampScore(parsed.moderation?.nsfwScore),
                        violenceScore: clampScore(parsed.moderation?.violenceScore),
                        sensitive: Boolean(parsed.moderation?.sensitive),
                        reason:
                            typeof parsed.moderation?.reason === 'string' &&
                                parsed.moderation.reason.trim()
                                ? parsed.moderation.reason.trim()
                                : null,
                    },
                    classification: {
                        primaryCategory: normalizeCoreCategory(
                            parsed.classification?.primaryCategory,
                        ),
                        autoTags: normalizedAutoTags,
                        visualSummary:
                            typeof parsed.classification?.visualSummary === 'string'
                                ? parsed.classification.visualSummary.trim()
                                : '',
                    },
                },
                textOnlyFallback,
            };
        } catch (error) {
            this.logger.warn(
                `Gemini Flash request failed (${(error as Error).message}); using local fallback.`,
            );
            return null;
        }
    }

    private async applyAiModerationAndCategory(
        postId: string,
        currentStatus: string,
        currentCategory: string | null,
        aiResult: GeminiAnalysisResult,
        visualAssets: FetchedVisualAsset[],
    ): Promise<void> {
        // Chỉ hạ moderationStatus khi AI phát hiện vi phạm rõ ràng; giữ nguyên nếu an toàn.
        let nextStatus = currentStatus;
        if (aiResult.moderation.status === 'REJECTED') {
            nextStatus = 'REJECTED';
        } else if (
            aiResult.moderation.status === 'PENDING' &&
            currentStatus === 'APPROVED'
        ) {
            nextStatus = 'PENDING';
        }

        const nextCategory = aiResult.classification.primaryCategory;
        const postUpdates: { category?: CoreCategory; moderationStatus?: string } = {};

        if (nextCategory && nextCategory !== currentCategory) {
            postUpdates.category = nextCategory;
        }
        if (nextStatus !== currentStatus) {
            postUpdates.moderationStatus = nextStatus;
        }

        if (Object.keys(postUpdates).length > 0) {
            await this.prisma.post.update({
                where: { id: postId },
                data: postUpdates,
            });
        }

        const markSensitive =
            aiResult.moderation.sensitive || aiResult.moderation.nsfwScore >= 0.7;

        if (markSensitive && visualAssets.length > 0) {
            const mediaIdsToFlag = visualAssets
                .filter((asset) => !asset.alreadySensitive)
                .map((asset) => asset.mediaId);

            if (mediaIdsToFlag.length > 0) {
                await this.prisma.postMedia.updateMany({
                    where: { id: { in: mediaIdsToFlag } },
                    data: { sensitive: true },
                });
            }
        }
    }

    private async applyLocalFallbackModeration(
        visualAssets: FetchedVisualAsset[],
    ): Promise<void> {
        if (this.imageModeration.status() !== 'ready') {
            return;
        }

        const mediaIdsToFlag: string[] = [];

        for (const asset of visualAssets) {
            if (asset.alreadySensitive) {
                continue;
            }

            try {
                const verdict = await this.imageModeration.classify(asset.buffer);
                if (verdict.sensitive) {
                    mediaIdsToFlag.push(asset.mediaId);
                }
            } catch (error) {
                this.logger.warn(
                    `Fallback ONNX check failed for media ${asset.mediaId}: ${(error as Error).message}`,
                );
            }
        }

        if (mediaIdsToFlag.length > 0) {
            await this.prisma.postMedia.updateMany({
                where: { id: { in: mediaIdsToFlag } },
                data: { sensitive: true },
            });
        }
    }

    private mergeTags(manualTags: string[], autoTags: string[]): string[] {
        const merged = new Set<string>();

        for (const tag of [...manualTags, ...autoTags]) {
            const slug = normalizeTagSlug(tag);
            if (slug) {
                merged.add(slug);
            }
            if (merged.size >= MAX_TAGS_PER_POST) {
                break;
            }
        }

        return [...merged];
    }

    private async persistPostTags(
        postId: string,
        slugs: string[],
        category: CoreCategory | null,
    ): Promise<void> {
        if (slugs.length === 0) {
            return;
        }

        const upsertedTags = await Promise.all(
            slugs.map((slug) =>
                this.prisma.tag.upsert({
                    where: { slug },
                    create: { slug, category, postCount: 0 },
                    update: category ? { category } : {},
                    select: { id: true },
                }),
            ),
        );

        const tagIds = upsertedTags.map((tag) => tag.id);
        const existingLinks = await this.prisma.postTag.findMany({
            where: { postId, tagId: { in: tagIds } },
            select: { tagId: true },
        });
        const existingSet = new Set(existingLinks.map((link) => link.tagId));
        const newTagIds = tagIds.filter((tagId) => !existingSet.has(tagId));

        if (newTagIds.length === 0) {
            return;
        }

        await this.prisma.postTag.createMany({
            data: newTagIds.map((tagId) => ({ postId, tagId })),
            skipDuplicates: true,
        });

        await this.prisma.tag.updateMany({
            where: { id: { in: newTagIds } },
            data: { postCount: { increment: 1 } },
        });
    }

    private async generateAndStoreEmbedding(
        apiKey: string,
        model: string,
        postId: string,
        caption: string | null,
        visualSummary: string,
        tags: string[],
    ): Promise<void> {
        const textParts = [
            caption?.trim() || '',
            visualSummary.trim(),
            tags.map((tag) => `#${tag}`).join(' '),
        ].filter(Boolean);

        const combinedText = textParts.join('\n');
        if (!combinedText) {
            return;
        }

        const url = `${GEMINI_BASE_URL}/${encodeURIComponent(model)}:embedContent`;

        try {
            const response = await fetch(url, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-goog-api-key': apiKey,
                },
                body: JSON.stringify({
                    model: `models/${model}`,
                    content: { parts: [{ text: combinedText }] },
                    taskType: 'RETRIEVAL_DOCUMENT',
                    outputDimensionality: EMBEDDING_DIMENSIONS,
                }),
                signal: AbortSignal.timeout(EMBEDDING_TIMEOUT_MS),
            });

            if (!response.ok) {
                const snippet = await readErrorSnippet(response);
                const detail = snippet ? `: ${snippet}` : '';
                this.logger.warn(
                    `Gemini Embedding returned HTTP ${response.status} for post ${postId}${detail}; skipping vector storage.`,
                );
                return;
            }

            const payload = (await response.json()) as {
                embedding?: { values?: unknown };
            };
            const values = payload?.embedding?.values;

            if (
                !Array.isArray(values) ||
                values.length !== EMBEDDING_DIMENSIONS ||
                !values.every(
                    (value): value is number =>
                        typeof value === 'number' && Number.isFinite(value),
                )
            ) {
                this.logger.warn(
                    `Gemini Embedding returned invalid vector payload for post ${postId}; skipping.`,
                );
                return;
            }

            const vectorLiteral = `[${values.join(',')}]`;
            await this.prisma.$executeRaw`
                INSERT INTO "PostEmbedding" ("postId", "embedding", "updatedAt")
                VALUES (${postId}, ${vectorLiteral}::vector, NOW())
                ON CONFLICT ("postId")
                DO UPDATE SET "embedding" = EXCLUDED."embedding", "updatedAt" = NOW()
            `;
        } catch (error) {
            this.logger.warn(
                `Gemini Embedding failed for post ${postId}: ${(error as Error).message}`,
            );
        }
    }
}
