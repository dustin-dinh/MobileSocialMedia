'use strict';

const assert = require('node:assert/strict');

const {
    RecommendationService,
    diversifyRankedCandidates,
} = require('../dist/src/modules/personalization/recommendation.service');
const { ReelsService } = require('../dist/src/modules/reels/reels.service');
const { PostsService } = require('../dist/src/modules/posts/posts.service');

function makeReelPost(overrides = {}) {
    const id = overrides.id ?? 'post_1';
    const authorId = overrides.authorId ?? 'author_1';
    return {
        id,
        content: overrides.content ?? `Reel ${id}`,
        privacy: overrides.privacy ?? 'PUBLIC',
        category: overrides.category ?? null,
        moderationStatus: overrides.moderationStatus ?? 'APPROVED',
        reelEligible: overrides.reelEligible ?? true,
        deletedAt: overrides.deletedAt ?? null,
        createdAt: overrides.createdAt ?? new Date('2026-12-18T00:00:00.000Z'),
        updatedAt: overrides.updatedAt ?? new Date('2026-12-18T00:00:00.000Z'),
        author: {
            id: authorId,
            username: `user_${authorId}`,
            displayName: `User ${authorId}`,
            avatarUrl: null,
            mutedBy: overrides.muted ? [{ muterId: 'viewer_1' }] : [],
        },
        media: overrides.media ?? [
            {
                id: `media_${id}`,
                url: `s3p:posts/${authorId}/${id}.mp4`,
                type: 'video',
                order: 0,
                thumbnailUrl: `s3p:posts/${authorId}/${id}.jpg`,
                width: 720,
                height: 1280,
                durationMs: 15000,
                sensitive: false,
            },
        ],
        _count: {
            likes: overrides.likes ?? 0,
            comments: overrides.comments ?? 0,
            reposts: overrides.reposts ?? 0,
            saves: overrides.saves ?? 0,
        },
        likes: [],
        saves: [],
        reposts: [],
        tags: (overrides.tagSlugs ?? []).map((slug) => ({ tag: { slug } })),
    };
}

function createReelsMockPrisma({
    posts = [],
    followedIds = [],
    blockedIds = [],
    mutedIds = [],
    seenIds = [],
    interestRows = [],
    vectorRows = [],
    throwVectorError = false,
}) {
    const capturedHardQueries = [];
    const postMap = new Map(posts.map((p) => [p.id, p]));

    const matchesHardWhere = (post, where) => {
        if (!post || post.deletedAt !== null) return false;
        if (where.reelEligible !== undefined && post.reelEligible !== where.reelEligible) return false;
        if (where.moderationStatus && post.moderationStatus !== where.moderationStatus) return false;
        if (blockedIds.includes(post.author.id) || mutedIds.includes(post.author.id)) return false;
        if (where.id?.notIn && where.id.notIn.includes(post.id)) return false;
        if (where.id?.in && !where.id.in.includes(post.id)) return false;
        if (post.privacy === 'PRIVATE' && post.author.id !== 'viewer_1') return false;
        return true;
    };

    return {
        capturedHardQueries,
        prisma: {
            block: {
                async findMany() {
                    return blockedIds.map((id) => ({ blockerId: 'viewer_1', blockedId: id }));
                },
            },
            mute: {
                async findMany() {
                    return mutedIds.map((id) => ({ mutedId: id }));
                },
            },
            follow: {
                async findMany() {
                    return followedIds.map((id) => ({ followingId: id }));
                },
            },
            contentInteraction: {
                async findMany() {
                    return seenIds.map((id) => ({ postId: id }));
                },
            },
            userInterest: {
                async findMany() {
                    return interestRows;
                },
            },
            async $queryRaw() {
                if (throwVectorError) {
                    throw new Error('pgvector unavailable');
                }
                return vectorRows;
            },
            post: {
                async findMany({ where, select }) {
                    capturedHardQueries.push(where);
                    // Simulate Branch B / C / Stage 2 hydration
                    let baseWhere = where;
                    let orBranch = null;
                    if (Array.isArray(where.AND)) {
                        baseWhere = where.AND[0];
                        orBranch = where.AND[1]?.OR ?? null;
                    }

                    let results = posts.filter((p) => matchesHardWhere(p, baseWhere));

                    if (orBranch) {
                        results = results.filter((p) =>
                            orBranch.some((cond) => {
                                if (cond.authorId?.in) return cond.authorId.in.includes(p.author.id);
                                if (cond.category?.in) return cond.category.in.includes(p.category);
                                if (cond.tags?.some?.tag?.slug?.in) {
                                    const wanted = cond.tags.some.tag.slug.in;
                                    return p.tags.some((t) => wanted.includes(t.tag.slug));
                                }
                                return false;
                            }),
                        );
                    }

                    if (!select?.author) {
                        return results.map((p) => ({ id: p.id }));
                    }
                    return results.map((p) => postMap.get(p.id));
                },
            },
        },
    };
}

async function testMultiSignalVectorInterestFollowing() {
    const now = new Date('2026-12-18T10:00:00.000Z');
    const sameTime = new Date('2026-12-18T08:00:00.000Z');

    const posts = [
        makeReelPost({
            id: 'p_plain',
            authorId: 'a_plain',
            category: 'XE_CO',
            createdAt: sameTime,
        }),
        makeReelPost({
            id: 'p_followed',
            authorId: 'a_follow',
            category: 'DU_LICH',
            createdAt: sameTime,
        }),
        makeReelPost({
            id: 'p_for_you',
            authorId: 'a_tech',
            category: 'CONG_NGHE',
            tagSlugs: ['ai'],
            createdAt: sameTime,
            likes: 10,
        }),
        makeReelPost({
            id: 'p_trending',
            authorId: 'a_trend',
            category: 'HAI_HUOC',
            createdAt: sameTime,
            likes: 50,
            comments: 20,
            reposts: 5,
        }),
    ];

    const { prisma } = createReelsMockPrisma({
        posts,
        followedIds: ['a_follow'],
        interestRows: [
            { targetType: 'CATEGORY', targetValue: 'CONG_NGHE', score: 25, updatedAt: now },
            { targetType: 'TAG', targetValue: 'ai', score: 20, updatedAt: now },
        ],
        vectorRows: [{ postId: 'p_for_you', distance: 0.05 }],
    });

    const recommender = new RecommendationService(prisma);
    const reelsService = new ReelsService(prisma, {}, {}, recommender);
    const res = await reelsService.getFeed('viewer_1', 10, []);

    assert.equal(res.data.length, 4);
    assert.ok(res.meta.requestId);
    // p_for_you wins (vector cosine 0.95 + strong category & tag UserInterest)
    assert.equal(res.data[0].id, 'p_for_you');
    assert.equal(res.data[0].reason.code, 'FOR_YOU');

    const byId = new Map(res.data.map((p) => [p.id, p]));
    assert.equal(byId.get('p_followed').reason.code, 'FOLLOWING');
    assert.equal(byId.get('p_trending').reason.code, 'TRENDING');
    assert.equal(byId.get('p_plain').reason.code, 'FRESH');
    // Verify original response shape preserved
    assert.ok('media' in res.data[0] && 'author' in res.data[0] && 'likeCount' in res.data[0]);
}

async function testColdStartFallbackWhenNoVectorOrQueryError() {
    const now = new Date('2026-12-18T10:00:00.000Z');
    const posts = [
        makeReelPost({ id: 'p_new', authorId: 'a1', category: 'AM_THUC', createdAt: now }),
        makeReelPost({
            id: 'p_old',
            authorId: 'a2',
            category: 'GAME',
            createdAt: new Date('2026-12-10T10:00:00.000Z'),
        }),
    ];

    // 1. Empty UserVector (cold start)
    const { prisma: coldPrisma } = createReelsMockPrisma({ posts, vectorRows: [] });
    const coldRes = await new RecommendationService(coldPrisma).getReelsFeed('viewer_1', 5, [], now);
    assert.deepEqual(coldRes.data.map((p) => p.id), ['p_new', 'p_old']);

    // 2. $queryRaw throws error -> must NOT throw 500, gracefully falls back
    const { prisma: errPrisma } = createReelsMockPrisma({ posts, throwVectorError: true });
    const errRes = await new RecommendationService(errPrisma).getReelsFeed('viewer_1', 5, [], now);
    assert.deepEqual(errRes.data.map((p) => p.id), ['p_new', 'p_old']);
}

async function testNegativeInterestPenalty() {
    const now = new Date('2026-12-18T10:00:00.000Z');
    const sameTime = new Date('2026-12-18T09:00:00.000Z');

    const posts = [
        makeReelPost({ id: 'p_disliked', authorId: 'a_bad', category: 'XE_CO', createdAt: sameTime, likes: 5 }),
        makeReelPost({ id: 'p_neutral', authorId: 'a_ok', category: 'AM_THUC', createdAt: sameTime }),
        makeReelPost({ id: 'p_liked', authorId: 'a_good', category: 'DU_LICH', createdAt: sameTime }),
    ];

    const { prisma } = createReelsMockPrisma({
        posts,
        interestRows: [
            { targetType: 'CATEGORY', targetValue: 'XE_CO', score: -30, updatedAt: now },
            { targetType: 'AUTHOR', targetValue: 'a_bad', score: -20, updatedAt: now },
            { targetType: 'CATEGORY', targetValue: 'DU_LICH', score: 15, updatedAt: now },
        ],
    });

    const res = await new RecommendationService(prisma).getReelsFeed('viewer_1', 5, [], now);
    assert.deepEqual(res.data.map((p) => p.id), ['p_liked', 'p_neutral', 'p_disliked']);
}

async function testDiversityAndExploreSlots() {
    const now = new Date('2026-12-18T10:00:00.000Z');

    // Pure diversity helper check: 5 items from same author + 3 from others
    const authorFlood = [
        { id: '1', authorId: 'same', category: 'C1', score: 100, createdAt: now },
        { id: '2', authorId: 'same', category: 'C1', score: 99, createdAt: now },
        { id: '3', authorId: 'same', category: 'C1', score: 98, createdAt: now },
        { id: '4', authorId: 'same', category: 'C1', score: 97, createdAt: now },
        { id: '5', authorId: 'same', category: 'C2', score: 96, createdAt: now },
        { id: '6', authorId: 'other_1', category: 'C1', score: 50, createdAt: now },
        { id: '7', authorId: 'other_2', category: 'C1', score: 49, createdAt: now },
        { id: '8', authorId: 'other_3', category: 'C3', score: 48, createdAt: now },
    ];

    const diversified = diversifyRankedCandidates(authorFlood, 8, {
        enableExploreSlots: false,
        topCategories: new Set(['C1']),
    });

    for (let i = 2; i < diversified.length; i += 1) {
        const same3Authors =
            diversified[i].authorId === diversified[i - 1].authorId &&
            diversified[i - 1].authorId === diversified[i - 2].authorId;
        assert.equal(same3Authors, false, 'Must not place > 2 consecutive posts from same author');
    }
    for (let i = 3; i < diversified.length; i += 1) {
        const cat = diversified[i].category;
        if (cat) {
            const same4Categories =
                diversified[i - 1].category === cat &&
                diversified[i - 2].category === cat &&
                diversified[i - 3].category === cat;
            assert.equal(same4Categories, false, 'Must not place > 3 consecutive posts from same category');
        }
    }

    // End-to-end Reels 5th slot EXPLORE insertion (topCategories = CONG_NGHE, GAME)
    // fav_1..3 (CONG_NGHE) + fav_4..5 (GAME) all outscore explore_1 (THU_CUNG),
    // so explore_1 is chosen at 1-based position 5 (index 4) specifically via the EXPLORE slot.
    const reelPosts = [
        makeReelPost({ id: 'fav_1', authorId: 'a1', category: 'CONG_NGHE', createdAt: now, likes: 10 }),
        makeReelPost({ id: 'fav_2', authorId: 'a2', category: 'CONG_NGHE', createdAt: now, likes: 9 }),
        makeReelPost({ id: 'fav_3', authorId: 'a3', category: 'CONG_NGHE', createdAt: now, likes: 8 }),
        makeReelPost({ id: 'fav_4', authorId: 'a4', category: 'GAME', createdAt: now, likes: 7 }),
        makeReelPost({ id: 'fav_5', authorId: 'a5', category: 'GAME', createdAt: now, likes: 6 }),
        makeReelPost({ id: 'explore_1', authorId: 'a_exp', category: 'THU_CUNG', createdAt: now, likes: 1 }),
    ];

    const { prisma } = createReelsMockPrisma({
        posts: reelPosts,
        interestRows: [
            { targetType: 'CATEGORY', targetValue: 'CONG_NGHE', score: 40, updatedAt: now },
            { targetType: 'CATEGORY', targetValue: 'GAME', score: 35, updatedAt: now },
        ],
    });

    const res = await new RecommendationService(prisma).getReelsFeed('viewer_1', 6, [], now);
    assert.equal(res.data.length, 6);
    assert.equal(res.data[4].id, 'explore_1');
    assert.equal(res.data[4].reason.code, 'EXPLORE');
}

async function testHardFilteringAndSeenPenalty() {
    const now = new Date('2026-12-18T10:00:00.000Z');
    const posts = [
        makeReelPost({ id: 'p_ok_unseen', authorId: 'a1', createdAt: now }),
        makeReelPost({ id: 'p_ok_seen', authorId: 'a2', createdAt: now, likes: 100 }),
        makeReelPost({ id: 'p_horizontal', authorId: 'a3', reelEligible: false, createdAt: now }),
        makeReelPost({ id: 'p_pending', authorId: 'a4', moderationStatus: 'PENDING', createdAt: now }),
        makeReelPost({ id: 'p_own_pending', authorId: 'viewer_1', moderationStatus: 'PENDING', createdAt: now }),
        makeReelPost({ id: 'p_rejected', authorId: 'a5', moderationStatus: 'REJECTED', createdAt: now }),
        makeReelPost({ id: 'p_own_rejected', authorId: 'viewer_1', moderationStatus: 'REJECTED', createdAt: now }),
        makeReelPost({ id: 'p_blocked', authorId: 'a_blocked', createdAt: now }),
        makeReelPost({ id: 'p_muted', authorId: 'a_muted', createdAt: now }),
        makeReelPost({ id: 'p_excluded', authorId: 'a6', createdAt: now }),
    ];

    const { prisma, capturedHardQueries } = createReelsMockPrisma({
        posts,
        blockedIds: ['a_blocked'],
        mutedIds: ['a_muted'],
        seenIds: ['p_ok_seen'],
    });

    const res = await new RecommendationService(prisma).getReelsFeed(
        'viewer_1',
        10,
        ['p_excluded'],
        now,
    );

    // Only p_ok_unseen and p_ok_seen remain, with seen pushed to the end
    assert.deepEqual(res.data.map((p) => p.id), ['p_ok_unseen', 'p_ok_seen']);

    // Verify Stage 2 query enforces hard filters
    const stage2Where = capturedHardQueries[capturedHardQueries.length - 1];
    assert.equal(stage2Where.reelEligible, true);
    assert.equal(stage2Where.moderationStatus, 'APPROVED');
    assert.deepEqual(stage2Where.hiddenBy, { none: { userId: 'viewer_1' } });
    assert.deepEqual(stage2Where.id.notIn, ['p_excluded']);
}

async function testHomeFeedFreshnessFirstAndPersonalization() {
    const now = new Date();
    const brandNew = new Date(now.getTime() - 2 * 60_000);
    const olderSameTime = new Date(now.getTime() - 14 * 3_600_000);

    const posts = [
        makeReelPost({
            id: 'post_own_new',
            authorId: 'viewer_1',
            category: 'DOI_SONG_VLOG',
            reelEligible: false,
            createdAt: brandNew,
        }),
        makeReelPost({
            id: 'post_disliked_old',
            authorId: 'author_bad',
            category: 'XE_CO',
            reelEligible: false,
            createdAt: olderSameTime,
        }),
        makeReelPost({
            id: 'post_preferred_old',
            authorId: 'author_good',
            category: 'CONG_NGHE',
            reelEligible: false,
            createdAt: olderSameTime,
        }),
    ];

    const prisma = {
        block: { async findMany() { return []; } },
        mute: { async findMany() { return []; } },
        post: {
            async findMany() { return posts; },
            async count() { return posts.length; },
        },
        repost: {
            async findMany() { return []; },
            async count() { return 0; },
        },
        postTag: {
            async findMany() {
                return [{ postId: 'post_preferred_old', tag: { slug: 'ai' } }];
            },
        },
        userInterest: {
            async findMany() {
                return [
                    { targetType: 'CATEGORY', targetValue: 'CONG_NGHE', score: 25, updatedAt: now },
                    { targetType: 'TAG', targetValue: 'ai', score: 15, updatedAt: now },
                    { targetType: 'CATEGORY', targetValue: 'XE_CO', score: -25, updatedAt: now },
                ];
            },
        },
        async $queryRaw() {
            return [{ postId: 'post_preferred_old', distance: 0.1 }];
        },
    };

    const recommender = new RecommendationService(prisma);
    const postsService = new PostsService(
        prisma,
        {},
        {},
        {},
        {},
        {},
        recommender,
    );

    const feed = await postsService.getFeed('viewer_1', { page: 1, limit: 10 });
    assert.equal(feed.meta.total, 3);
    assert.equal(feed.data[0].type, 'POST');
    assert.equal(feed.data[0].id, 'post_own_new');
    assert.equal(feed.data[1].id, 'post_preferred_old');
    assert.equal(feed.data[2].id, 'post_disliked_old');
}

(async () => {
    await testMultiSignalVectorInterestFollowing();
    await testColdStartFallbackWhenNoVectorOrQueryError();
    await testNegativeInterestPenalty();
    await testDiversityAndExploreSlots();
    await testHardFilteringAndSeenPenalty();
    await testHomeFeedFreshnessFirstAndPersonalization();
    console.log('ALL PHASE 4 TESTS PASSED');
})();
