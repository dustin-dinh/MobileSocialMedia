import { Injectable, Logger } from '@nestjs/common';
import { v4 as uuidv4 } from 'uuid';

import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
    blockedUserIds,
    mutedUserIds,
    postSelect,
    toPostDto,
    visiblePostWhere,
} from '../posts/post-view';
import {
    HALF_LIFE_DAYS,
    clampInterestScore,
} from './user-profile-tracker.service';

export type RecommendationReasonCode =
    | 'FOLLOWING'
    | 'FOR_YOU'
    | 'EXPLORE'
    | 'TRENDING'
    | 'FRESH';

export type RecommendationReason = {
    code: RecommendationReasonCode;
    text: string;
};

export const VECTOR_CANDIDATE_LIMIT = 60;
export const INTEREST_CANDIDATE_LIMIT = 80;
export const EXPLORE_CANDIDATE_LIMIT = 60;
export const MAX_CANDIDATE_POOL = 200;
export const SEEN_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
export const SEEN_EVENTS = ['VIEW', 'COMPLETE', 'SKIP'];
export const SEEN_PENALTY = 100;
export const MAX_CONSECUTIVE_AUTHOR = 2;
export const MAX_CONSECUTIVE_CATEGORY = 3;
export const EXPLORE_SLOT_INTERVAL = 5;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export type UserInterestRow = {
    targetType: string;
    targetValue: string;
    score: number;
    updatedAt: Date;
};

export type UserInterestProfile = {
    categoryScores: Map<string, number>;
    tagScores: Map<string, number>;
    authorScores: Map<string, number>;
    topCategories: string[];
    topTags: string[];
    topAuthors: string[];
};

export type RankableItemMeta = {
    authorId: string;
    category: string | null;
    score: number;
    createdAt: Date;
    id: string;
    isSeen?: boolean;
    isFollowing?: boolean;
    interestScore?: number;
    reason?: RecommendationReason;
};

export type HomeFeedRankable<T> = {
    item: T;
    postId: string;
    authorId: string;
    targetAuthorId: string;
    category: string | null;
    tagSlugs: string[];
    createdAt: Date;
    id: string;
    isOwnPost: boolean;
    engagementRaw: number;
};

export function emptyInterestProfile(): UserInterestProfile {
    return {
        categoryScores: new Map<string, number>(),
        tagScores: new Map<string, number>(),
        authorScores: new Map<string, number>(),
        topCategories: [],
        topTags: [],
        topAuthors: [],
    };
}

export function effectiveInterestScore(
    score: number,
    updatedAt: Date,
    now: Date = new Date(),
): number {
    const daysElapsed = Math.max(0, (now.getTime() - updatedAt.getTime()) / MS_PER_DAY);
    return clampInterestScore(score * Math.pow(0.5, daysElapsed / HALF_LIFE_DAYS));
}

export function buildInterestProfile(
    rows: UserInterestRow[],
    now: Date = new Date(),
): UserInterestProfile {
    const profile = emptyInterestProfile();

    for (const row of rows) {
        const effective = effectiveInterestScore(row.score, row.updatedAt, now);
        if (row.targetType === 'CATEGORY') {
            profile.categoryScores.set(row.targetValue, effective);
        } else if (row.targetType === 'TAG') {
            profile.tagScores.set(row.targetValue, effective);
        } else if (row.targetType === 'AUTHOR') {
            profile.authorScores.set(row.targetValue, effective);
        }
    }

    const topPositiveKeys = (map: Map<string, number>, limit: number): string[] =>
        [...map.entries()]
            .filter(([, score]) => score > 0)
            .sort((a, b) => b[1] - a[1])
            .slice(0, limit)
            .map(([key]) => key);

    profile.topCategories = topPositiveKeys(profile.categoryScores, 5);
    profile.topTags = topPositiveKeys(profile.tagScores, 10);
    profile.topAuthors = topPositiveKeys(profile.authorScores, 20);

    return profile;
}

export function computeInterestSignal(
    category: string | null | undefined,
    tagSlugs: string[],
    authorId: string,
    profile: UserInterestProfile,
): number {
    const categoryVal = category ? (profile.categoryScores.get(category) ?? 0) : 0;
    const tagVals = tagSlugs.map((slug) => profile.tagScores.get(slug) ?? 0);
    const tagComponent = tagVals.length
        ? tagVals.reduce((sum, val) => sum + val, 0) / Math.sqrt(tagVals.length)
        : 0;
    const authorVal = profile.authorScores.get(authorId) ?? 0;

    const raw = 1.0 * categoryVal + 0.8 * tagComponent + 0.9 * authorVal;
    return Math.sign(raw) * Math.log1p(Math.abs(raw));
}

export function scoreReelCandidate(params: {
    vectorScore: number;
    category: string | null;
    tagSlugs: string[];
    authorId: string;
    profile: UserInterestProfile;
    isFollowing: boolean;
    likesCount: number;
    commentsCount: number;
    repostsCount: number;
    savesCount: number;
    createdAt: Date;
    isSeen: boolean;
    now?: Date;
}): {
    score: number;
    vectorScore: number;
    interestScore: number;
    engagementScore: number;
    freshnessScore: number;
    reason: RecommendationReason;
} {
    const nowMs = (params.now ?? new Date()).getTime();
    const ageHours = Math.max(0, (nowMs - params.createdAt.getTime()) / 3_600_000);

    const vectorScore = Math.max(0, Math.min(1, params.vectorScore));
    const interestScore = computeInterestSignal(
        params.category,
        params.tagSlugs,
        params.authorId,
        params.profile,
    );
    const weightedInterest =
        interestScore < 0 ? interestScore * 1.8 : interestScore * 1.0;

    const socialScore = params.isFollowing ? 1.5 : 0;
    const engagementScore = Math.log1p(
        Math.max(0, params.likesCount) +
        2 * Math.max(0, params.commentsCount) +
        3 * Math.max(0, params.repostsCount) +
        2 * Math.max(0, params.savesCount),
    );
    const freshnessScore = 2 / (1 + ageHours / 24);
    const seenPenalty = params.isSeen ? SEEN_PENALTY : 0;

    const score =
        3.0 * vectorScore +
        weightedInterest +
        socialScore +
        0.8 * engagementScore +
        freshnessScore -
        seenPenalty;

    let reason: RecommendationReason;
    if (params.isFollowing) {
        reason = { code: 'FOLLOWING', text: 'Bạn đang theo dõi người đăng' };
    } else if (vectorScore >= 0.45 || interestScore >= 1.0) {
        reason = { code: 'FOR_YOU', text: 'Gợi ý theo sở thích của bạn' };
    } else if (engagementScore >= 1.5) {
        reason = { code: 'TRENDING', text: 'Đang được nhiều người quan tâm' };
    } else {
        reason = { code: 'FRESH', text: 'Video mới đăng' };
    }

    return {
        score,
        vectorScore,
        interestScore,
        engagementScore,
        freshnessScore,
        reason,
    };
}

export function diversifyRankedCandidates<T extends RankableItemMeta>(
    candidates: T[],
    limit: number,
    options: {
        enableExploreSlots: boolean;
        topCategories: Set<string>;
        maxConsecutiveAuthor?: number;
        maxConsecutiveCategory?: number;
        exploreInterval?: number;
    },
): T[] {
    const maxAuthor = options.maxConsecutiveAuthor ?? MAX_CONSECUTIVE_AUTHOR;
    const maxCategory = options.maxConsecutiveCategory ?? MAX_CONSECUTIVE_CATEGORY;
    const exploreInterval = options.exploreInterval ?? EXPLORE_SLOT_INTERVAL;

    const remaining = [...candidates];
    const result: T[] = [];

    const trailingCount = (
        field: 'authorId' | 'category',
        value: string | null,
    ): number => {
        if (!value) {
            return 0;
        }
        let count = 0;
        for (let i = result.length - 1; i >= 0; i -= 1) {
            if (result[i][field] === value) {
                count += 1;
            } else {
                break;
            }
        }
        return count;
    };

    const fitsConstraints = (
        item: T,
        checkAuthor: boolean,
        checkCategory: boolean,
    ): boolean => {
        if (checkAuthor && trailingCount('authorId', item.authorId) >= maxAuthor) {
            return false;
        }
        if (
            checkCategory &&
            item.category &&
            trailingCount('category', item.category) >= maxCategory
        ) {
            return false;
        }
        return true;
    };

    const isExploreCandidate = (item: T): boolean => {
        if (item.isSeen || (item.interestScore ?? 0) < 0) {
            return false;
        }
        if (options.topCategories.size > 0) {
            return (
                !item.isFollowing &&
                (!item.category || !options.topCategories.has(item.category))
            );
        }
        return !item.isFollowing && item.reason?.code !== 'FOR_YOU';
    };

    while (result.length < limit && remaining.length > 0) {
        let pickedIndex = -1;
        let markAsExplore = false;

        const isExploreSlot =
            options.enableExploreSlots &&
            (result.length + 1) % exploreInterval === 0;

        if (isExploreSlot) {
            pickedIndex = remaining.findIndex(
                (item) => isExploreCandidate(item) && fitsConstraints(item, true, true),
            );
            if (pickedIndex === -1) {
                pickedIndex = remaining.findIndex(
                    (item) =>
                        !item.isSeen &&
                        (item.interestScore ?? 0) >= 0 &&
                        (!item.category || !options.topCategories.has(item.category)) &&
                        fitsConstraints(item, true, true),
                );
            }
            if (pickedIndex !== -1) {
                markAsExplore = true;
            }
        }

        if (pickedIndex === -1) {
            pickedIndex = remaining.findIndex((item) =>
                fitsConstraints(item, true, true),
            );
        }
        if (pickedIndex === -1) {
            pickedIndex = remaining.findIndex((item) =>
                fitsConstraints(item, true, false),
            );
        }
        if (pickedIndex === -1) {
            pickedIndex = remaining.findIndex((item) =>
                fitsConstraints(item, false, true),
            );
        }
        if (pickedIndex === -1) {
            pickedIndex = 0;
        }

        const [picked] = remaining.splice(pickedIndex, 1);
        if (markAsExplore) {
            result.push({
                ...picked,
                reason: { code: 'EXPLORE', text: 'Khám phá chủ đề mới' },
            });
        } else {
            result.push(picked);
        }
    }

    return result;
}

@Injectable()
export class RecommendationService {
    private readonly logger = new Logger(RecommendationService.name);

    constructor(private readonly prisma: PrismaService) { }

    async getReelsFeed(
        userId: string,
        limit: number,
        exclude: string[],
        now: Date = new Date(),
        isAdmin = false,
    ) {
        const [blocked, muted] = await Promise.all([
            blockedUserIds(this.prisma, userId),
            mutedUserIds(this.prisma, userId),
        ]);
        const blockedAndMuted = [...blocked, ...muted];

        const [followedRows, seenRows, profile] = await Promise.all([
            this.prisma.follow.findMany({
                where: { followerId: userId },
                select: { followingId: true },
            }),
            this.prisma.contentInteraction.findMany({
                where: {
                    userId,
                    eventType: { in: SEEN_EVENTS },
                    createdAt: { gte: new Date(now.getTime() - SEEN_WINDOW_MS) },
                },
                distinct: ['postId'],
                select: { postId: true },
            }),
            this.loadUserInterestProfile(userId, now),
        ]);

        const followingIds = followedRows.map((row) => row.followingId);
        const followingSet = new Set(followingIds);
        const seenSet = new Set(seenRows.map((row) => row.postId));

        // Tầng 2 (ràng buộc cơ bản dùng chung cho các nhánh truy xuất): visiblePostWhere + reelEligible + APPROVED.
        const hardReelWhere: Prisma.PostWhereInput = {
            ...visiblePostWhere(userId, blockedAndMuted),
            reelEligible: true,
            moderationStatus: 'APPROVED',
            hiddenBy: { none: { userId } },
            ...(exclude.length ? { id: { notIn: exclude } } : {}),
        };

        // Tầng 1 — Nhánh A: Truy xuất ngữ nghĩa pgvector (lỗi hoặc chưa có UserVector -> fallback an toàn).
        const vectorScoreMap = await this.fetchSemanticReelCandidates(
            userId,
            exclude,
        );

        // Tầng 1 — Nhánh B: Theo dõi + Top sở thích (CATEGORY, TAG, AUTHOR).
        const branchBOr: Prisma.PostWhereInput[] = [];
        const preferredAuthorIds = [
            ...new Set([...followingIds, ...profile.topAuthors]),
        ];
        if (preferredAuthorIds.length > 0) {
            branchBOr.push({ authorId: { in: preferredAuthorIds } });
        }
        if (profile.topCategories.length > 0) {
            branchBOr.push({ category: { in: profile.topCategories } });
        }
        if (profile.topTags.length > 0) {
            branchBOr.push({
                tags: { some: { tag: { slug: { in: profile.topTags } } } },
            });
        }

        const [branchBRows, branchCRows] = await Promise.all([
            branchBOr.length > 0
                ? this.prisma.post.findMany({
                    where: { AND: [hardReelWhere, { OR: branchBOr }] },
                    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
                    take: INTEREST_CANDIDATE_LIMIT,
                    select: { id: true },
                })
                : Promise.resolve([]),
            // Tầng 1 — Nhánh C: Video mới & khám phá (Cold-start / Exploration).
            this.prisma.post.findMany({
                where: hardReelWhere,
                orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
                take: EXPLORE_CANDIDATE_LIMIT,
                select: { id: true },
            }),
        ]);

        // Gộp & khử trùng lặp theo postId (tối đa MAX_CANDIDATE_POOL).
        const candidateIdSet = new Set<string>();
        for (const id of vectorScoreMap.keys()) {
            if (!exclude.includes(id)) {
                candidateIdSet.add(id);
            }
        }
        for (const row of branchBRows) {
            candidateIdSet.add(row.id);
        }
        for (const row of branchCRows) {
            candidateIdSet.add(row.id);
        }

        const mergedIds = [...candidateIdSet].slice(0, MAX_CANDIDATE_POOL);
        if (mergedIds.length === 0) {
            return {
                data: [],
                meta: { requestId: uuidv4() },
            };
        }

        // Tầng 2 — Lọc cứng đầy đủ qua visiblePostWhere & tải chi tiết ứng viên.
        const baseSelect = postSelect(userId);
        const candidates = await this.prisma.post.findMany({
            where: {
                ...hardReelWhere,
                id: {
                    in: mergedIds,
                    ...(exclude.length ? { notIn: exclude } : {}),
                },
            },
            select: {
                ...baseSelect,
                tags: { select: { tag: { select: { slug: true } } } },
                _count: {
                    select: {
                        ...baseSelect._count.select,
                        saves: true,
                    },
                },
            },
        });

        // Tầng 3 — Chấm điểm đa tín hiệu.
        const scored = candidates
            .map((post) => {
                const tagSlugs = (post.tags ?? []).map((t) => t.tag.slug);
                const isFollowing = followingSet.has(post.author.id);
                const isSeen = seenSet.has(post.id);
                const scoredResult = scoreReelCandidate({
                    vectorScore: vectorScoreMap.get(post.id) ?? 0,
                    category: post.category,
                    tagSlugs,
                    authorId: post.author.id,
                    profile,
                    isFollowing,
                    likesCount: post._count.likes,
                    commentsCount: post._count.comments,
                    repostsCount: post._count.reposts,
                    savesCount: post._count.saves ?? 0,
                    createdAt: post.createdAt,
                    isSeen,
                    now,
                });

                return {
                    post,
                    id: post.id,
                    authorId: post.author.id,
                    category: post.category,
                    createdAt: post.createdAt,
                    isSeen,
                    isFollowing,
                    ...scoredResult,
                };
            })
            .sort(
                (a, b) =>
                    b.score - a.score ||
                    b.createdAt.getTime() - a.createdAt.getTime() ||
                    b.id.localeCompare(a.id),
            );

        // Tầng 4 — Tái xếp hạng đa dạng hóa & chèn ~20% Explore.
        const diversified = diversifyRankedCandidates(scored, limit, {
            enableExploreSlots: true,
            topCategories: new Set(profile.topCategories),
        });

        return {
            data: diversified.map(({ post, reason }) => ({
                ...toPostDto(post, { viewerId: userId, isAdmin }),
                reason,
            })),
            meta: { requestId: uuidv4() },
        };
    }

    async rankHomeFeedPage<T>(
        userId: string,
        items: HomeFeedRankable<T>[],
        now: Date = new Date(),
    ): Promise<T[]> {
        if (items.length <= 1) {
            return items.map((entry) => entry.item);
        }

        const postIds = [...new Set(items.map((entry) => entry.postId))];
        const [profile, vectorScoreMap] = await Promise.all([
            this.loadUserInterestProfile(userId, now),
            this.fetchSemanticScoresForPosts(userId, postIds),
        ]);

        const nowMs = now.getTime();
        const scored = items
            .map((entry) => {
                const ageHours = Math.max(
                    0,
                    (nowMs - entry.createdAt.getTime()) / 3_600_000,
                );
                // Ưu tiên độ mới trên Bảng tin để bài vừa đăng luôn ở nhóm đầu.
                const freshness = 12 / (1 + ageHours / 3);
                const ownRecentBoost = entry.isOwnPost && ageHours < 0.25 ? 4.0 : 0;
                const interestScore = computeInterestSignal(
                    entry.category,
                    entry.tagSlugs,
                    entry.targetAuthorId,
                    profile,
                );
                const weightedInterest =
                    interestScore < 0 ? interestScore * 1.5 : interestScore * 0.8;
                const vectorBoost = 2.0 * (vectorScoreMap.get(entry.postId) ?? 0);
                const engagementBoost = 0.4 * Math.log1p(Math.max(0, entry.engagementRaw));

                const score =
                    freshness +
                    ownRecentBoost +
                    vectorBoost +
                    weightedInterest +
                    engagementBoost;

                return {
                    item: entry.item,
                    id: entry.id,
                    authorId: entry.authorId,
                    category: entry.category,
                    createdAt: entry.createdAt,
                    score,
                };
            })
            .sort(
                (a, b) =>
                    b.score - a.score ||
                    b.createdAt.getTime() - a.createdAt.getTime() ||
                    b.id.localeCompare(a.id),
            );

        const diversified = diversifyRankedCandidates(scored, scored.length, {
            enableExploreSlots: false,
            topCategories: new Set<string>(),
        });

        return diversified.map((entry) => entry.item);
    }

    private async loadUserInterestProfile(
        userId: string,
        now: Date,
    ): Promise<UserInterestProfile> {
        if (!this.prisma.userInterest?.findMany) {
            return emptyInterestProfile();
        }

        try {
            const rows = await this.prisma.userInterest.findMany({
                where: { userId },
                select: {
                    targetType: true,
                    targetValue: true,
                    score: true,
                    updatedAt: true,
                },
            });

            return buildInterestProfile(rows, now);
        } catch (error) {
            this.logger.warn(
                `Failed to load UserInterest for ${userId}: ${(error as Error).message}`,
            );
            return emptyInterestProfile();
        }
    }

    private async fetchSemanticReelCandidates(
        userId: string,
        exclude: string[],
    ): Promise<Map<string, number>> {
        const scores = new Map<string, number>();

        if (typeof this.prisma.$queryRaw !== 'function') {
            return scores;
        }

        try {
            const rows = await this.prisma.$queryRaw<
                { postId: string; distance: number }[]
            >`
                SELECT pe."postId", (pe."embedding" <=> uv."embedding") AS "distance"
                FROM "PostEmbedding" pe
                INNER JOIN "UserVector" uv ON uv."userId" = ${userId}
                INNER JOIN "Post" p ON p."id" = pe."postId"
                WHERE p."deletedAt" IS NULL
                  AND p."moderationStatus" = 'APPROVED'
                  AND p."reelEligible" = true
                ORDER BY pe."embedding" <=> uv."embedding" ASC
                LIMIT ${VECTOR_CANDIDATE_LIMIT}
            `;

            const excludeSet = new Set(exclude);
            for (const row of rows ?? []) {
                if (!row?.postId || excludeSet.has(row.postId)) {
                    continue;
                }
                const distance = Number(row.distance);
                if (Number.isFinite(distance)) {
                    scores.set(row.postId, Math.max(0, Math.min(1, 1 - distance)));
                }
            }
        } catch (error) {
            this.logger.warn(
                `pgvector reel candidate query failed for user ${userId}; using fallback: ${(error as Error).message}`,
            );
        }

        return scores;
    }

    private async fetchSemanticScoresForPosts(
        userId: string,
        postIds: string[],
    ): Promise<Map<string, number>> {
        const scores = new Map<string, number>();

        if (postIds.length === 0 || typeof this.prisma.$queryRaw !== 'function') {
            return scores;
        }

        try {
            const rows = await this.prisma.$queryRaw<
                { postId: string; distance: number }[]
            >`
                SELECT pe."postId", (pe."embedding" <=> uv."embedding") AS "distance"
                FROM "PostEmbedding" pe
                INNER JOIN "UserVector" uv ON uv."userId" = ${userId}
                WHERE pe."postId" = ANY(${postIds}::text[])
            `;

            for (const row of rows ?? []) {
                if (!row?.postId) {
                    continue;
                }
                const distance = Number(row.distance);
                if (Number.isFinite(distance)) {
                    scores.set(row.postId, Math.max(0, Math.min(1, 1 - distance)));
                }
            }
        } catch (error) {
            this.logger.warn(
                `pgvector home feed query failed for user ${userId}: ${(error as Error).message}`,
            );
        }

        return scores;
    }
}
