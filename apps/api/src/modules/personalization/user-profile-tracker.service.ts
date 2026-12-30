import { Injectable, Logger } from '@nestjs/common';

import { PrismaService } from '../../prisma/prisma.service';

export const INTERACTION_WEIGHTS = {
    COMPLETE: 3,
    LIKE: 4,
    REPLAY: 5,
    COMMENT: 5,
    SAVE: 6,
    REPOST: 7,
    SKIP: -2,
    HIDE: -10,
    NOT_INTERESTED: -10,
} as const;

export type InteractionAction = keyof typeof INTERACTION_WEIGHTS;

export const HALF_LIFE_DAYS = 14;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
export const MIN_INTEREST_SCORE = -50;
export const MAX_INTEREST_SCORE = 200;
export const POSITIVE_VECTOR_DELTA_THRESHOLD = 3;
export const USER_VECTOR_OLD_WEIGHT = 0.8;
export const USER_VECTOR_POST_WEIGHT = 0.2;
export const VECTOR_DIMENSIONS = 768;

type InterestTarget = {
    targetType: 'CATEGORY' | 'TAG' | 'AUTHOR';
    targetValue: string;
};

export function clampInterestScore(score: number): number {
    if (!Number.isFinite(score)) {
        return 0;
    }
    return Math.min(MAX_INTEREST_SCORE, Math.max(MIN_INTEREST_SCORE, score));
}

export function computeDecayedScore(
    oldScore: number,
    updatedAt: Date,
    delta: number,
    now: Date = new Date(),
): number {
    const daysElapsed = Math.max(0, (now.getTime() - updatedAt.getTime()) / MS_PER_DAY);
    const decayed = oldScore * Math.pow(0.5, daysElapsed / HALF_LIFE_DAYS) + delta;
    return clampInterestScore(decayed);
}

export function parsePgVector(raw: unknown): number[] | null {
    let values: unknown[];

    if (Array.isArray(raw)) {
        values = raw;
    } else if (typeof raw === 'string') {
        const trimmed = raw.trim();
        if (!trimmed.startsWith('[') || !trimmed.endsWith(']')) {
            return null;
        }
        const inner = trimmed.slice(1, -1).trim();
        if (!inner) {
            return null;
        }
        values = inner.split(',').map((part) => Number(part.trim()));
    } else {
        return null;
    }

    if (values.length !== VECTOR_DIMENSIONS) {
        return null;
    }

    const parsed: number[] = [];
    for (const item of values) {
        if (typeof item !== 'number' || !Number.isFinite(item)) {
            return null;
        }
        parsed.push(item);
    }

    return parsed;
}

export function normalizeL2(vec: number[]): number[] | null {
    if (vec.length !== VECTOR_DIMENSIONS) {
        return null;
    }

    let sumSquares = 0;
    for (const value of vec) {
        if (typeof value !== 'number' || !Number.isFinite(value)) {
            return null;
        }
        sumSquares += value * value;
    }

    const norm = Math.sqrt(sumSquares);
    if (!(norm > 0) || !Number.isFinite(norm)) {
        return null;
    }

    return vec.map((value) => value / norm);
}

export function blendUserVector(
    oldVec: number[] | null,
    postVec: number[],
): number[] | null {
    const validPost = postVec.length === VECTOR_DIMENSIONS &&
        postVec.every((value) => typeof value === 'number' && Number.isFinite(value));
    if (!validPost) {
        return null;
    }

    const validOld =
        oldVec !== null &&
        oldVec.length === VECTOR_DIMENSIONS &&
        oldVec.every((value) => typeof value === 'number' && Number.isFinite(value));

    if (!validOld) {
        return normalizeL2(postVec);
    }

    const blended = new Array<number>(VECTOR_DIMENSIONS);
    for (let i = 0; i < VECTOR_DIMENSIONS; i += 1) {
        blended[i] =
            USER_VECTOR_OLD_WEIGHT * oldVec[i] +
            USER_VECTOR_POST_WEIGHT * postVec[i];
    }

    return normalizeL2(blended);
}

@Injectable()
export class UserProfileTrackerService {
    private readonly logger = new Logger(UserProfileTrackerService.name);

    constructor(private readonly prisma: PrismaService) { }

    // Chạy nền (fire-and-forget) để không làm chậm hoặc làm lỗi các endpoint tương tác gốc.
    scheduleTrack(
        userId: string,
        postId: string,
        action: InteractionAction,
    ): void {
        void this.trackInteraction(userId, postId, action).catch((error) => {
            this.logger.warn(
                `Background profile tracking failed for user ${userId}, post ${postId}, action ${action}: ${(error as Error).message}`,
            );
        });
    }

    async trackInteraction(
        userId: string,
        postId: string,
        action: InteractionAction,
        now: Date = new Date(),
    ): Promise<void> {
        try {
            const delta = INTERACTION_WEIGHTS[action];
            if (delta === undefined || !userId || !postId) {
                return;
            }

            const post = await this.prisma.post.findUnique({
                where: { id: postId },
                select: {
                    id: true,
                    authorId: true,
                    deletedAt: true,
                    category: true,
                    tags: {
                        select: {
                            tag: {
                                select: { slug: true },
                            },
                        },
                    },
                },
            });

            // Bỏ qua nếu bài viết không tồn tại, đã xóa mềm hoặc người dùng tự tương tác bài mình.
            if (!post || post.deletedAt || post.authorId === userId) {
                return;
            }

            await this.updateUserInterests(userId, post, delta, now);

            if (delta >= POSITIVE_VECTOR_DELTA_THRESHOLD) {
                await this.updateUserVector(userId, postId);
            }
        } catch (error) {
            this.logger.warn(
                `Failed to track interaction (${action}) for user ${userId} on post ${postId}: ${(error as Error).message}`,
            );
        }
    }

    private async updateUserInterests(
        userId: string,
        post: {
            authorId: string;
            category: string | null;
            tags: { tag: { slug: string } }[];
        },
        delta: number,
        now: Date,
    ): Promise<void> {
        try {
            const targets: InterestTarget[] = [];
            const seenKeys = new Set<string>();

            const addTarget = (
                targetType: InterestTarget['targetType'],
                rawValue: string | null | undefined,
            ) => {
                const targetValue = rawValue?.trim();
                if (!targetValue) {
                    return;
                }
                const key = `${targetType}:${targetValue}`;
                if (seenKeys.has(key)) {
                    return;
                }
                seenKeys.add(key);
                targets.push({ targetType, targetValue });
            };

            addTarget('CATEGORY', post.category);
            for (const row of post.tags) {
                addTarget('TAG', row.tag.slug);
            }
            addTarget('AUTHOR', post.authorId);

            if (targets.length === 0) {
                return;
            }

            const existingRows = await this.prisma.userInterest.findMany({
                where: {
                    userId,
                    OR: targets.map(({ targetType, targetValue }) => ({
                        targetType,
                        targetValue,
                    })),
                },
                select: {
                    targetType: true,
                    targetValue: true,
                    score: true,
                    updatedAt: true,
                },
            });

            const existingMap = new Map(
                existingRows.map((row) => [
                    `${row.targetType}:${row.targetValue}`,
                    row,
                ]),
            );

            await Promise.all(
                targets.map(({ targetType, targetValue }) => {
                    const existing = existingMap.get(`${targetType}:${targetValue}`);
                    const nextScore = existing
                        ? computeDecayedScore(existing.score, existing.updatedAt, delta, now)
                        : clampInterestScore(delta);

                    return this.prisma.userInterest.upsert({
                        where: {
                            userId_targetType_targetValue: {
                                userId,
                                targetType,
                                targetValue,
                            },
                        },
                        create: {
                            userId,
                            targetType,
                            targetValue,
                            score: nextScore,
                        },
                        update: {
                            score: nextScore,
                        },
                    });
                }),
            );
        } catch (error) {
            this.logger.warn(
                `Failed to update UserInterest for user ${userId}: ${(error as Error).message}`,
            );
        }
    }

    private async updateUserVector(userId: string, postId: string): Promise<void> {
        try {
            const postRows = await this.prisma.$queryRaw<
                { embedding: string | number[] }[]
            >`
                SELECT "embedding"::text AS "embedding"
                FROM "PostEmbedding"
                WHERE "postId" = ${postId}
                LIMIT 1
            `;

            if (!postRows || postRows.length === 0) {
                return;
            }

            const postVector = parsePgVector(postRows[0].embedding);
            if (!postVector) {
                return;
            }

            const userRows = await this.prisma.$queryRaw<
                { embedding: string | number[] }[]
            >`
                SELECT "embedding"::text AS "embedding"
                FROM "UserVector"
                WHERE "userId" = ${userId}
                LIMIT 1
            `;

            const oldVector =
                userRows && userRows.length > 0
                    ? parsePgVector(userRows[0].embedding)
                    : null;

            const nextVector = blendUserVector(oldVector, postVector);
            if (!nextVector) {
                return;
            }

            const vectorLiteral = `[${nextVector.join(',')}]`;
            await this.prisma.$executeRaw`
                INSERT INTO "UserVector" ("userId", "embedding", "updatedAt")
                VALUES (${userId}, ${vectorLiteral}::vector, NOW())
                ON CONFLICT ("userId")
                DO UPDATE SET "embedding" = EXCLUDED."embedding", "updatedAt" = NOW()
            `;
        } catch (error) {
            this.logger.warn(
                `Failed to update UserVector for user ${userId}, post ${postId}: ${(error as Error).message}`,
            );
        }
    }
}
