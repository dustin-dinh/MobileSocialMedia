import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { StorageService } from '../storage/storage.service';
import {
    CORE_CATEGORIES,
    CORE_CATEGORY_DESCRIPTIONS,
    CoreCategory,
    normalizeCoreCategory,
} from './core-categories';
import { ImageModerationService } from './image-moderation.service';
import {
    buildModerationPolicyPromptSection,
    enforceModerationPolicy,
} from './moderation-policy';
import { hasScamWarning, normalizeVietnamese } from './text-safety';

const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_GEMINI_EMBEDDING_MODEL = 'gemini-embedding-001';
const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const FLASH_TIMEOUT_MS = 15_000;
const FLASH_MAX_RETRIES = 2;
const FLASH_RETRY_BASE_DELAY_MS = 1500;
const EMBEDDING_TIMEOUT_MS = 10_000;
const MAX_VISUAL_ASSETS = 2;
const MAX_TAGS_PER_POST = 8;
const EMBEDDING_DIMENSIONS = 768;

const FLASH_RESPONSE_SCHEMA = {
    type: 'OBJECT',
    properties: {
        moderation: {
            type: 'OBJECT',
            properties: {
                status: {
                    type: 'STRING',
                    enum: ['APPROVED', 'PENDING', 'REJECTED'],
                },
                nsfwScore: { type: 'NUMBER' },
                violenceScore: { type: 'NUMBER' },
                sensitive: { type: 'BOOLEAN' },
                reason: { type: 'STRING', nullable: true },
            },
            required: ['status', 'nsfwScore', 'violenceScore', 'sensitive', 'reason'],
        },
        classification: {
            type: 'OBJECT',
            properties: {
                primaryCategory: {
                    type: 'STRING',
                    enum: [...CORE_CATEGORIES],
                },
                autoTags: {
                    type: 'ARRAY',
                    items: { type: 'STRING' },
                },
                visualSummary: { type: 'STRING' },
            },
            required: ['primaryCategory', 'autoTags', 'visualSummary'],
        },
    },
    required: ['moderation', 'classification'],
};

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

function inferImageMimeTypeFromKey(key: string): string {
    const lower = key.toLowerCase().split('?')[0];
    if (lower.endsWith('.png')) {
        return 'image/png';
    }
    if (lower.endsWith('.webp')) {
        return 'image/webp';
    }
    if (lower.endsWith('.gif')) {
        return 'image/gif';
    }
    return 'image/jpeg';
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
        @Optional()
        private readonly notificationsService?: NotificationsService,
    ) { }

    // Bật chế độ treo PENDING kiểu TikTok trước khi AI duyệt xong:
    // ưu tiên biến env rõ ràng true/false; mặc định true khi có GEMINI_API_KEY, false khi không có.
    isPreModerationPendingEnabled(): boolean {
        const raw = this.configService
            ?.get<string>('POST_PRE_MODERATION_PENDING')
            ?.trim()
            .toLowerCase();

        if (raw === 'true') {
            return true;
        }
        if (raw === 'false') {
            return false;
        }

        const apiKey = this.configService?.get<string>('GEMINI_API_KEY')?.trim() || '';
        return Boolean(apiKey);
    }

    getInitialModerationStatus(): 'PENDING' | 'APPROVED' {
        return this.isPreModerationPendingEnabled() ? 'PENDING' : 'APPROVED';
    }

    // Chạy nền (fire-and-forget) sau khi tạo hoặc sửa bài viết để không làm chậm hoặc làm lỗi response cho client.
    schedulePostAnalysis(
        postId: string,
        options?: { isReanalysis?: boolean },
    ): void {
        void this.analyzePost(postId, options).catch((error) => {
            this.logger.warn(
                `Background content intelligence failed for post ${postId}: ${(error as Error).message}`,
            );
        });
    }

    async analyzePost(
        postId: string,
        options?: { isReanalysis?: boolean },
    ): Promise<void> {
        try {
            const post = await this.prisma.post.findUnique({
                where: { id: postId },
                select: {
                    id: true,
                    authorId: true,
                    content: true,
                    deletedAt: true,
                    moderationStatus: true,
                    moderationReason: true,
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
            const fallbackFlashModel =
                this.configService.get<string>('GEMINI_FALLBACK_MODEL')?.trim() || '';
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
                    fallbackFlashModel,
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
                    post,
                    aiResult,
                    visualAssets,
                    Boolean(flashOutcome?.textOnlyFallback),
                    Boolean(options?.isReanalysis),
                );
            } else {
                const { anySensitive } = await this.applyLocalFallbackModeration(
                    visualAssets,
                    post.media,
                );

                // Cơ chế chống kẹt bài khi Gemini lỗi/thiếu key trong lúc bài đang treo PENDING:
                // ảnh sạch + text không rủi ro -> tự mở APPROVED; có dấu hiệu rủi ro -> giữ PENDING kèm lý do.
                if (post.moderationStatus === 'PENDING') {
                    const nextStatus: ModerationVerdictStatus =
                        !anySensitive && !scamHint ? 'APPROVED' : 'PENDING';
                    const nextReason =
                        nextStatus === 'APPROVED'
                            ? null
                            : anySensitive && scamHint
                                ? 'Hình ảnh có dấu hiệu nhạy cảm và nội dung chứa từ khóa rủi ro, chờ quản trị viên duyệt.'
                                : anySensitive
                                    ? 'Hình ảnh có dấu hiệu nhạy cảm, chờ quản trị viên duyệt.'
                                    : 'Nội dung có dấu hiệu từ khóa rủi ro/lừa đảo, chờ quản trị viên duyệt.';

                    await this.prisma.post.update({
                        where: { id: post.id },
                        data: {
                            moderationStatus: nextStatus,
                            moderationReason: nextReason,
                        },
                    });

                    await this.safeEmitPostModerated(
                        post.authorId,
                        post.id,
                        nextStatus,
                        nextReason,
                    );
                }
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

            const mediaType = item.type.toLowerCase();
            const targetUrl =
                mediaType === 'image'
                    ? item.url
                    : mediaType === 'video' && item.thumbnailUrl
                        ? item.thumbnailUrl
                        : null;

            if (!targetUrl) {
                continue;
            }

            const loaded = await this.storageService.getObjectBuffer(targetUrl);
            if (!loaded) {
                continue;
            }

            const mimeType = loaded.contentType?.startsWith('image/')
                ? loaded.contentType
                : inferImageMimeTypeFromKey(targetUrl);

            assets.push({
                mediaId: item.id,
                mediaType,
                alreadySensitive: item.sensitive,
                buffer: loaded.buffer,
                mimeType,
            });
        }

        return assets;
    }

    private delay(ms: number): Promise<void> {
        return new Promise((resolve) => setTimeout(resolve, ms));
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
                    responseSchema: FLASH_RESPONSE_SCHEMA,
                    temperature: 0.1,
                },
            }),
            signal: AbortSignal.timeout(FLASH_TIMEOUT_MS),
        });
    }

    private async sendFlashRequestWithRetry(
        url: string,
        apiKey: string,
        parts: Record<string, unknown>[],
        maxRetries: number,
    ): Promise<{
        response: Response | null;
        lastStatus: number | null;
        lastSnippet: string;
        lastError: Error | null;
    }> {
        let lastResponse: Response | null = null;
        let lastStatus: number | null = null;
        let lastSnippet = '';
        let lastError: Error | null = null;

        for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
            try {
                const response = await this.sendFlashRequest(url, apiKey, parts);
                lastResponse = response;
                lastStatus = response.status;
                lastError = null;

                if (response.ok) {
                    return {
                        response,
                        lastStatus: response.status,
                        lastSnippet: '',
                        lastError: null,
                    };
                }

                lastSnippet = await readErrorSnippet(response);
                const retryable = response.status === 503 || response.status === 429;
                if (!retryable || attempt >= maxRetries) {
                    return { response, lastStatus, lastSnippet, lastError: null };
                }

                const delayMs = FLASH_RETRY_BASE_DELAY_MS * (attempt + 1);
                const detail = lastSnippet ? `: ${lastSnippet}` : '';
                this.logger.warn(
                    `Gemini Flash returned HTTP ${response.status}${detail}; retry ${attempt + 1}/${maxRetries} after ${delayMs}ms.`,
                );
                await this.delay(delayMs);
            } catch (error) {
                lastResponse = null;
                lastStatus = null;
                lastSnippet = '';
                lastError = error as Error;

                if (attempt >= maxRetries) {
                    return { response: null, lastStatus: null, lastSnippet: '', lastError };
                }

                const delayMs = FLASH_RETRY_BASE_DELAY_MS * (attempt + 1);
                this.logger.warn(
                    `Gemini Flash request failed (${lastError.message}); retry ${attempt + 1}/${maxRetries} after ${delayMs}ms.`,
                );
                await this.delay(delayMs);
            }
        }

        return { response: lastResponse, lastStatus, lastSnippet, lastError };
    }

    private async callGeminiFlash(
        apiKey: string,
        model: string,
        fallbackModel: string,
        caption: string | null,
        scamHint: boolean,
        visualAssets: FetchedVisualAsset[],
    ): Promise<{ result: GeminiAnalysisResult; textOnlyFallback: boolean } | null> {
        const categoryGuide = CORE_CATEGORIES.map(
            (cat) => `- ${cat}: ${CORE_CATEGORY_DESCRIPTIONS[cat]}`,
        ).join('\n');

        const prompt = [
            'Bạn là hệ thống kiểm duyệt nội dung và phân loại chủ đề cho mạng xã hội tiếng Việt (18+).',
            'Hãy phân tích nội dung bài viết (chữ và hình ảnh/thumbnail đính kèm nếu có) và trả về DUY NHẤT JSON hợp lệ theo schema sau:',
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
            'Danh sách 15 danh mục chuẩn:',
            categoryGuide,
            'Quy tắc phân loại:',
            '- Phân tích cả ảnh/thumbnail lẫn caption. Khi caption ngắn hoặc chung chung (ví dụ "Yeah", "Hello", icon), ưu tiên phân loại theo nội dung hiển thị trong ảnh/thumbnail.',
            '- CHỈ chọn DOI_SONG_VLOG làm phương án cuối cùng khi bài viết hoàn toàn không khớp 14 danh mục cụ thể còn lại.',
            '- Nội dung meme, ảnh chế, hài hước, troll bắt buộc chọn HAI_HUOC.',
            buildModerationPolicyPromptSection(),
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

        const primaryUrl = `${GEMINI_BASE_URL}/${encodeURIComponent(model)}:generateContent`;
        let activeUrl = primaryUrl;

        try {
            let outcome = await this.sendFlashRequestWithRetry(
                primaryUrl,
                apiKey,
                parts,
                FLASH_MAX_RETRIES,
            );

            if (
                (outcome.lastStatus === 503 || outcome.lastStatus === 429) &&
                fallbackModel &&
                fallbackModel !== model
            ) {
                const detail = outcome.lastSnippet ? `: ${outcome.lastSnippet}` : '';
                this.logger.warn(
                    `Gemini Flash primary model "${model}" exhausted retries with HTTP ${outcome.lastStatus}${detail}; trying fallback model "${fallbackModel}".`,
                );
                activeUrl = `${GEMINI_BASE_URL}/${encodeURIComponent(fallbackModel)}:generateContent`;
                outcome = await this.sendFlashRequestWithRetry(
                    activeUrl,
                    apiKey,
                    parts,
                    0,
                );
            }

            if (!outcome.response) {
                this.logger.warn(
                    `Gemini Flash request failed (${outcome.lastError?.message ?? 'unknown error'}); using local fallback.`,
                );
                return null;
            }

            let response = outcome.response;
            let textOnlyFallback = false;

            if (!response.ok) {
                const snippet = outcome.lastSnippet || (await readErrorSnippet(response));
                const detail = snippet ? `: ${snippet}` : '';

                if (response.status === 400 && visualAssets.length > 0) {
                    this.logger.warn(
                        `Gemini Flash returned HTTP 400 with attached media${detail}; retrying once with text-only prompt.`,
                    );
                    textOnlyFallback = true;
                    response = await this.sendFlashRequest(activeUrl, apiKey, [{ text: prompt }]);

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

            const rawPrimaryCategory = parsed.classification?.primaryCategory;
            let primaryCategory = normalizeCoreCategory(rawPrimaryCategory);
            if (primaryCategory === null) {
                this.logger.warn(
                    `Gemini Flash returned invalid primaryCategory: ${JSON.stringify(rawPrimaryCategory)}`,
                );
            }

            if (primaryCategory === null || primaryCategory === 'DOI_SONG_VLOG') {
                for (const tag of normalizedAutoTags) {
                    const upgraded = normalizeCoreCategory(tag);
                    if (upgraded && upgraded !== 'DOI_SONG_VLOG') {
                        primaryCategory = upgraded;
                        break;
                    }
                }
            }

            const enforcedModeration = enforceModerationPolicy({
                status: parseModerationStatus(parsed.moderation?.status),
                nsfwScore: clampScore(parsed.moderation?.nsfwScore),
                violenceScore: clampScore(parsed.moderation?.violenceScore),
                sensitive: Boolean(parsed.moderation?.sensitive),
                reason:
                    typeof parsed.moderation?.reason === 'string' &&
                        parsed.moderation.reason.trim()
                        ? parsed.moderation.reason.trim()
                        : null,
            });

            return {
                result: {
                    moderation: enforcedModeration,
                    classification: {
                        primaryCategory,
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

    private async safeNotifyPostRejected(
        authorId: string | undefined,
        postId: string,
        reason: string | null,
    ): Promise<void> {
        if (!authorId || !this.notificationsService?.notifyPostRejected) {
            return;
        }
        try {
            await this.notificationsService.notifyPostRejected(authorId, postId, reason);
        } catch (error) {
            this.logger.warn(
                `Failed to notify POST_REJECTED for post ${postId}: ${(error as Error).message}`,
            );
        }
    }

    private async safeEmitPostModerated(
        authorId: string | undefined,
        postId: string,
        moderationStatus: ModerationVerdictStatus,
        moderationReason: string | null,
    ): Promise<void> {
        if (!authorId || !this.notificationsService?.emitPostModerated) {
            return;
        }
        try {
            await this.notificationsService.emitPostModerated(authorId, {
                postId,
                moderationStatus,
                moderationReason,
            });
        } catch (error) {
            this.logger.warn(
                `Failed to emit post:moderated for post ${postId}: ${(error as Error).message}`,
            );
        }
    }

    private async applyAiModerationAndCategory(
        post: {
            id: string;
            authorId?: string;
            moderationStatus: string;
            moderationReason?: string | null;
            category: string | null;
            media: { id: string; sensitive: boolean }[];
        },
        aiResult: GeminiAnalysisResult,
        visualAssets: FetchedVisualAsset[],
        textOnlyFallback: boolean,
        isReanalysis: boolean,
    ): Promise<void> {
        const currentStatus = post.moderationStatus;
        const currentReason = post.moderationReason ?? null;

        let nextStatus: ModerationVerdictStatus =
            currentStatus === 'REJECTED' || currentStatus === 'PENDING'
                ? currentStatus
                : 'APPROVED';
        let nextReason: string | null = currentReason;

        if (aiResult.moderation.status === 'REJECTED') {
            nextStatus = 'REJECTED';
            nextReason =
                aiResult.moderation.reason ||
                'Nội dung vi phạm quy chuẩn cộng đồng.';
        } else if (aiResult.moderation.status === 'PENDING') {
            if (currentStatus === 'REJECTED' && !isReanalysis) {
                nextStatus = 'REJECTED';
            } else {
                nextStatus = 'PENDING';
                nextReason = aiResult.moderation.reason ?? null;
            }
        } else if (currentStatus !== 'REJECTED' || isReanalysis) {
            nextStatus = 'APPROVED';
            nextReason = null;
        }

        // Nếu chỉ fallback text-only thành công sau lỗi ảnh HTTP 400, vẫn chạy ONNX cục bộ cho cờ sensitive.
        if (textOnlyFallback && visualAssets.length > 0) {
            const { anySensitive } = await this.applyLocalFallbackModeration(
                visualAssets,
                post.media,
            );
            if (anySensitive && nextStatus === 'APPROVED') {
                nextStatus = 'PENDING';
                nextReason =
                    'Hình ảnh có dấu hiệu nhạy cảm, chờ quản trị viên duyệt.';
            }
        }

        const nextCategory = aiResult.classification.primaryCategory;
        const postUpdates: {
            category?: CoreCategory;
            moderationStatus?: string;
            moderationReason?: string | null;
        } = {};

        if (nextCategory && nextCategory !== post.category) {
            postUpdates.category = nextCategory;
        }
        if (nextStatus !== currentStatus) {
            postUpdates.moderationStatus = nextStatus;
        }
        if (nextReason !== currentReason) {
            postUpdates.moderationReason = nextReason;
        }

        if (Object.keys(postUpdates).length > 0) {
            await this.prisma.post.update({
                where: { id: post.id },
                data: postUpdates,
            });
        }

        if (nextStatus === 'REJECTED') {
            const mediaIdsToFlag = post.media
                .filter((media) => !media.sensitive)
                .map((media) => media.id);

            if (mediaIdsToFlag.length > 0) {
                await this.prisma.postMedia.updateMany({
                    where: { id: { in: mediaIdsToFlag } },
                    data: { sensitive: true },
                });
            }
        } else {
            const markSensitive = aiResult.moderation.sensitive;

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

        if (nextStatus === 'REJECTED' && (currentStatus !== 'REJECTED' || isReanalysis)) {
            await this.safeNotifyPostRejected(post.authorId, post.id, nextReason);
        }

        if (nextStatus !== currentStatus || nextReason !== currentReason || isReanalysis) {
            await this.safeEmitPostModerated(
                post.authorId,
                post.id,
                nextStatus,
                nextReason,
            );
        }
    }

    private async applyLocalFallbackModeration(
        visualAssets: FetchedVisualAsset[],
        allMedia: { id: string; sensitive: boolean }[] = [],
    ): Promise<{ anySensitive: boolean }> {
        let anySensitive =
            allMedia.some((media) => media.sensitive) ||
            visualAssets.some((asset) => asset.alreadySensitive);

        if (this.imageModeration.status() !== 'ready') {
            return { anySensitive };
        }

        const mediaIdsToFlag: string[] = [];

        for (const asset of visualAssets) {
            if (asset.alreadySensitive) {
                continue;
            }

            try {
                const verdict = await this.imageModeration.classify(asset.buffer);
                if (verdict.sensitive) {
                    anySensitive = true;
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

        return { anySensitive };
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
        const upsertedTags =
            slugs.length > 0
                ? await Promise.all(
                    slugs.map((slug) =>
                        this.prisma.tag.upsert({
                            where: { slug },
                            create: { slug, category, postCount: 0 },
                            update: category ? { category } : {},
                            select: { id: true },
                        }),
                    ),
                )
                : [];

        const tagIds = upsertedTags.map((tag) => tag.id);
        const targetTagIdSet = new Set(tagIds);
        const existingLinks = await this.prisma.postTag.findMany({
            where: { postId },
            select: { tagId: true },
        });
        const existingSet = new Set(existingLinks.map((link) => link.tagId));
        const staleTagIds = existingLinks
            .map((link) => link.tagId)
            .filter((tagId) => !targetTagIdSet.has(tagId));
        const newTagIds = tagIds.filter((tagId) => !existingSet.has(tagId));

        if (staleTagIds.length > 0) {
            await this.prisma.postTag.deleteMany({
                where: { postId, tagId: { in: staleTagIds } },
            });
            await this.prisma.tag.updateMany({
                where: { id: { in: staleTagIds }, postCount: { gt: 0 } },
                data: { postCount: { decrement: 1 } },
            });
        }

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
