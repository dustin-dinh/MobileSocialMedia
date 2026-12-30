'use strict';

const assert = require('node:assert/strict');

const {
    INTERACTION_WEIGHTS,
    MAX_INTEREST_SCORE,
    MIN_INTEREST_SCORE,
    UserProfileTrackerService,
    VECTOR_DIMENSIONS,
    blendUserVector,
    clampInterestScore,
    computeDecayedScore,
    normalizeL2,
    parsePgVector,
} = require('../dist/src/modules/personalization/user-profile-tracker.service');
const { ReelsService } = require('../dist/src/modules/reels/reels.service');
const { LikesService } = require('../dist/src/modules/likes/likes.service');
const { CommentsService } = require('../dist/src/modules/comments/comments.service');
const { PostsService } = require('../dist/src/modules/posts/posts.service');

function makeVector(fn) {
    return Array.from({ length: VECTOR_DIMENSIONS }, (_, idx) => fn(idx));
}

function l2Norm(vec) {
    return Math.sqrt(vec.reduce((acc, v) => acc + v * v, 0));
}

async function testWeightsDecayAndClamp() {
    assert.deepEqual(INTERACTION_WEIGHTS, {
        COMPLETE: 3,
        LIKE: 4,
        REPLAY: 5,
        COMMENT: 5,
        SAVE: 6,
        REPOST: 7,
        SKIP: -2,
        HIDE: -10,
        NOT_INTERESTED: -10,
    });

    const t0 = new Date('2026-12-01T00:00:00.000Z');
    const t14 = new Date('2026-12-15T00:00:00.000Z');
    const t28 = new Date('2026-12-29T00:00:00.000Z');

    assert.equal(computeDecayedScore(20, t0, 4, t0), 24);
    assert.ok(Math.abs(computeDecayedScore(20, t0, 4, t14) - 14) < 1e-9);
    assert.ok(Math.abs(computeDecayedScore(20, t0, 5, t28) - 10) < 1e-9);

    assert.equal(clampInterestScore(999), MAX_INTEREST_SCORE);
    assert.equal(clampInterestScore(-999), MIN_INTEREST_SCORE);
    assert.equal(computeDecayedScore(198, t0, 10, t0), 200);
    assert.equal(computeDecayedScore(-45, t0, -10, t0), -50);
}

async function testVectorMathAndHelpers() {
    const rawVec = makeVector((i) => (i === 0 ? 3 : i === 1 ? 4 : 0));
    const parsed = parsePgVector(`[${rawVec.join(',')}]`);
    assert.equal(parsed.length, 768);
    assert.equal(parsePgVector('[1,2,3]'), null);
    assert.equal(parsePgVector(null), null);

    const normed = normalizeL2(rawVec);
    assert.ok(Math.abs(normed[0] - 0.6) < 1e-9);
    assert.ok(Math.abs(normed[1] - 0.8) < 1e-9);
    assert.ok(Math.abs(l2Norm(normed) - 1) < 1e-9);
    assert.equal(normalizeL2(makeVector(() => 0)), null);

    const postUnit = normalizeL2(makeVector((i) => (i === 1 ? 1 : 0)));
    const initVec = blendUserVector(null, makeVector((i) => (i === 1 ? 5 : 0)));
    assert.ok(Math.abs(initVec[1] - 1) < 1e-9);
    assert.ok(Math.abs(l2Norm(initVec) - 1) < 1e-9);

    const oldUnit = normalizeL2(makeVector((i) => (i === 0 ? 1 : 0)));
    const blended = blendUserVector(oldUnit, postUnit);
    // 0.8 * e0 + 0.2 * e1 -> norm = sqrt(0.64 + 0.04) = sqrt(0.68)
    const expectedNorm = Math.sqrt(0.68);
    assert.ok(Math.abs(blended[0] - 0.8 / expectedNorm) < 1e-9);
    assert.ok(Math.abs(blended[1] - 0.2 / expectedNorm) < 1e-9);
    assert.ok(Math.abs(l2Norm(blended) - 1) < 1e-9);
}

async function testSkipMissingDeletedAndSelfAuthored() {
    let interestQueries = 0;
    let rawQueries = 0;

    const makeService = (postRow) =>
        new UserProfileTrackerService({
            post: {
                async findUnique() {
                    return postRow;
                },
            },
            userInterest: {
                async findMany() {
                    interestQueries += 1;
                    return [];
                },
            },
            async $queryRaw() {
                rawQueries += 1;
                return [];
            },
        });

    await makeService(null).trackInteraction('u1', 'p1', 'LIKE');
    await makeService({
        id: 'p1',
        authorId: 'u2',
        deletedAt: new Date(),
        category: 'GAME',
        tags: [],
    }).trackInteraction('u1', 'p1', 'LIKE');
    await makeService({
        id: 'p1',
        authorId: 'u1',
        deletedAt: null,
        category: 'GAME',
        tags: [{ tag: { slug: 'rpg' } }],
    }).trackInteraction('u1', 'p1', 'LIKE');

    assert.equal(interestQueries, 0);
    assert.equal(rawQueries, 0);
}

async function testTrackerUpdatesInterestsAndVectors() {
    const now = new Date('2026-12-18T00:00:00.000Z');
    const fourteenDaysAgo = new Date('2026-12-04T00:00:00.000Z');

    const interestStore = new Map([
        [
            'u1:CATEGORY:CONG_NGHE',
            {
                targetType: 'CATEGORY',
                targetValue: 'CONG_NGHE',
                score: 20,
                updatedAt: fourteenDaysAgo,
            },
        ],
    ]);
    let storedUserVector = null;
    const postEmbedding = makeVector((i) => (i === 0 ? 3 : i === 1 ? 4 : 0));

    const prisma = {
        post: {
            async findUnique() {
                return {
                    id: 'post_1',
                    authorId: 'author_9',
                    deletedAt: null,
                    category: 'CONG_NGHE',
                    tags: [
                        { tag: { slug: 'ai' } },
                        { tag: { slug: 'typescript' } },
                        { tag: { slug: 'ai' } },
                    ],
                };
            },
        },
        userInterest: {
            async findMany({ where }) {
                return where.OR.map(({ targetType, targetValue }) =>
                    interestStore.get(`u1:${targetType}:${targetValue}`),
                ).filter(Boolean);
            },
            async upsert({ where, create, update }) {
                const { userId, targetType, targetValue } =
                    where.userId_targetType_targetValue;
                const key = `${userId}:${targetType}:${targetValue}`;
                const existing = interestStore.get(key);
                const next = existing
                    ? { ...existing, score: update.score, updatedAt: now }
                    : {
                        targetType: create.targetType,
                        targetValue: create.targetValue,
                        score: create.score,
                        updatedAt: now,
                    };
                interestStore.set(key, next);
                return next;
            },
        },
        async $queryRaw(strings) {
            const sql = strings.join('?');
            if (sql.includes('FROM "PostEmbedding"')) {
                return [{ embedding: `[${postEmbedding.join(',')}]` }];
            }
            if (sql.includes('FROM "UserVector"')) {
                return storedUserVector
                    ? [{ embedding: `[${storedUserVector.join(',')}]` }]
                    : [];
            }
            return [];
        },
        async $executeRaw(strings, userId, vectorLiteral) {
            const sql = strings.join('?');
            assert.ok(sql.includes('INSERT INTO "UserVector"'));
            assert.equal(userId, 'u1');
            storedUserVector = parsePgVector(vectorLiteral);
            assert.equal(storedUserVector.length, 768);
            return 1;
        },
    };

    const tracker = new UserProfileTrackerService(prisma);

    // 1. First positive interaction (LIKE = +4): initializes UserVector + updates 4 interests
    await tracker.trackInteraction('u1', 'post_1', 'LIKE', now);
    // Old score 20 decayed 14 days = 10; +4 = 14
    assert.ok(Math.abs(interestStore.get('u1:CATEGORY:CONG_NGHE').score - 14) < 1e-9);
    assert.equal(interestStore.get('u1:TAG:ai').score, 4);
    assert.equal(interestStore.get('u1:TAG:typescript').score, 4);
    assert.equal(interestStore.get('u1:AUTHOR:author_9').score, 4);
    assert.ok(Math.abs(storedUserVector[0] - 0.6) < 1e-9);
    assert.ok(Math.abs(storedUserVector[1] - 0.8) < 1e-9);
    assert.ok(Math.abs(l2Norm(storedUserVector) - 1) < 1e-9);

    // 2. Negative interaction (SKIP = -2): updates interests, does NOT touch UserVector
    const vectorBeforeSkip = [...storedUserVector];
    await tracker.trackInteraction('u1', 'post_1', 'SKIP', now);
    assert.ok(Math.abs(interestStore.get('u1:CATEGORY:CONG_NGHE').score - 12) < 1e-9);
    assert.equal(interestStore.get('u1:TAG:ai').score, 2);
    assert.deepEqual(storedUserVector, vectorBeforeSkip);

    // 3. Second positive interaction (SAVE = +6) against a perpendicular post vector -> 0.8/0.2 blend
    const oldVecSnapshot = [...storedUserVector];
    const postVec2 = makeVector((i) => (i === 2 ? 1 : 0));
    prisma.$queryRaw = async (strings) => {
        const sql = strings.join('?');
        if (sql.includes('FROM "PostEmbedding"')) {
            return [{ embedding: `[${postVec2.join(',')}]` }];
        }
        return [{ embedding: `[${oldVecSnapshot.join(',')}]` }];
    };

    await tracker.trackInteraction('u1', 'post_1', 'SAVE', now);
    const norm2 = Math.sqrt(0.64 + 0.04);
    assert.ok(Math.abs(storedUserVector[0] - (0.8 * 0.6) / norm2) < 1e-9);
    assert.ok(Math.abs(storedUserVector[1] - (0.8 * 0.8) / norm2) < 1e-9);
    assert.ok(Math.abs(storedUserVector[2] - 0.2 / norm2) < 1e-9);
    assert.ok(Math.abs(l2Norm(storedUserVector) - 1) < 1e-9);

    // 4. Missing PostEmbedding or DB error: never throws
    prisma.$queryRaw = async () => {
        throw new Error('pgvector extension simulated failure');
    };
    prisma.userInterest.upsert = async () => {
        throw new Error('db timeout');
    };
    await tracker.trackInteraction('u1', 'post_1', 'REPOST', now);
}

async function testIntegrationHooks() {
    // 1. ReelsService: deduplicates stored & intra-batch eventIds; ignores VIEW
    const trackedCalls = [];
    const mockTracker = {
        scheduleTrack(userId, postId, action) {
            trackedCalls.push({ userId, postId, action });
        },
    };

    const storedEventIds = new Set(['evt_already_stored']);
    const reelsPrisma = {
        post: {
            async findMany() {
                return [{ id: 'p1' }, { id: 'p2' }];
            },
        },
        block: { async findMany() { return []; } },
        contentInteraction: {
            async findMany({ where }) {
                return where.id.in
                    .filter((id) => storedEventIds.has(id))
                    .map((id) => ({ id }));
            },
            async createMany({ data }) {
                for (const row of data) {
                    storedEventIds.add(row.id);
                }
                return { count: data.length };
            },
        },
    };
    const reelsService = new ReelsService(reelsPrisma, {}, mockTracker);

    await reelsService.recordInteractions('u1', [
        { eventId: 'evt_already_stored', eventType: 'COMPLETE', postId: 'p1', surface: 'REELS' },
        { eventId: 'evt_view', eventType: 'VIEW', postId: 'p1', surface: 'REELS' },
        { eventId: 'evt_complete', eventType: 'COMPLETE', postId: 'p1', surface: 'REELS' },
        { eventId: 'evt_complete', eventType: 'COMPLETE', postId: 'p1', surface: 'REELS' },
        { eventId: 'evt_skip_zero', eventType: 'SKIP', postId: 'p2', watchMs: 0, durationMs: 0, surface: 'REELS' },
        { eventId: 'evt_skip', eventType: 'SKIP', postId: 'p2', watchMs: 800, durationMs: 15000, surface: 'REELS' },
        { eventId: 'evt_unknown_post', eventType: 'REPLAY', postId: 'p_missing', surface: 'REELS' },
    ]);

    assert.deepEqual(trackedCalls, [
        { userId: 'u1', postId: 'p1', action: 'COMPLETE' },
        { userId: 'u1', postId: 'p2', action: 'SKIP' },
    ]);

    // Resending the same batch does not trigger tracker again
    await reelsService.recordInteractions('u1', [
        { eventId: 'evt_complete', eventType: 'COMPLETE', postId: 'p1', surface: 'REELS' },
    ]);
    assert.equal(trackedCalls.length, 2);

    // 2. LikesService: tracks on first like, does not track when changing reaction
    trackedCalls.length = 0;
    let likeExists = false;
    const likesService = new LikesService(
        {
            block: { async findMany() { return []; } },
            post: { async findFirst() { return { id: 'p1', authorId: 'author_2' }; } },
            like: {
                async createMany() {
                    if (likeExists) return { count: 0 };
                    likeExists = true;
                    return { count: 1 };
                },
                async updateMany() { return { count: 1 }; },
            },
        },
        { async notify() { } },
        mockTracker,
    );
    await likesService.like('u1', 'p1', 'LIKE');
    await likesService.like('u1', 'p1', 'LOVE');
    assert.deepEqual(trackedCalls, [{ userId: 'u1', postId: 'p1', action: 'LIKE' }]);

    // 3. CommentsService: create & reply track COMMENT once each
    trackedCalls.length = 0;
    const commentsService = new CommentsService(
        {
            block: { async findMany() { return []; } },
            post: { async findFirst() { return { id: 'p1', authorId: 'author_2' }; } },
            comment: {
                async findUnique() {
                    return { id: 'c_parent', postId: 'p1', userId: 'author_2', parentId: null };
                },
                async create() {
                    return {
                        id: 'c_new',
                        content: 'Hay quá',
                        createdAt: new Date(),
                        updatedAt: new Date(),
                        editedAt: null,
                        parentId: null,
                        user: { id: 'u1', username: 'u1', displayName: null, avatarUrl: null },
                        _count: { replies: 0, likes: 0 },
                        likes: [],
                    };
                },
            },
        },
        { async notify() { }, async notifyMentions() { } },
        mockTracker,
    );
    await commentsService.create('u1', 'p1', { content: 'Hay quá' });
    await commentsService.create('u1', 'p1', { content: 'Trả lời', parentId: 'c_parent' });
    assert.deepEqual(trackedCalls, [
        { userId: 'u1', postId: 'p1', action: 'COMMENT' },
        { userId: 'u1', postId: 'p1', action: 'COMMENT' },
    ]);

    // 4. PostsService: repost, save, hide, not-interested only track on creation
    trackedCalls.length = 0;
    let reposted = false;
    let saved = false;
    let hidden = false;
    const postsService = new PostsService(
        {
            block: { async findMany() { return []; } },
            post: { async findFirst() { return { id: 'p1', authorId: 'author_2' }; } },
            repost: {
                async createMany() {
                    if (reposted) return { count: 0 };
                    reposted = true;
                    return { count: 1 };
                },
                async findUnique() { return { id: 'r1', userId: 'u1', postId: 'p1' }; },
            },
            save: {
                async createMany() {
                    if (saved) return { count: 0 };
                    saved = true;
                    return { count: 1 };
                },
                async deleteMany() { saved = false; return { count: 1 }; },
            },
            hiddenPost: {
                async createMany() {
                    if (hidden) return { count: 0 };
                    hidden = true;
                    return { count: 1 };
                },
                async deleteMany() { hidden = false; return { count: 1 }; },
            },
        },
        {},
        { async notify() { } },
        {},
        {},
        mockTracker,
    );

    await postsService.repost('p1', 'u1');
    await postsService.repost('p1', 'u1');
    await postsService.setSaved('p1', 'u1', true);
    await postsService.setSaved('p1', 'u1', true);
    await postsService.setSaved('p1', 'u1', false);
    await postsService.setHidden('p1', 'u1', true, 'HIDE');
    await postsService.setHidden('p1', 'u1', true, 'HIDE');
    await postsService.setHidden('p1', 'u1', false);
    await postsService.setHidden('p1', 'u1', true, 'NOT_INTERESTED');

    assert.deepEqual(trackedCalls, [
        { userId: 'u1', postId: 'p1', action: 'REPOST' },
        { userId: 'u1', postId: 'p1', action: 'SAVE' },
        { userId: 'u1', postId: 'p1', action: 'HIDE' },
        { userId: 'u1', postId: 'p1', action: 'NOT_INTERESTED' },
    ]);
}

(async () => {
    await testWeightsDecayAndClamp();
    await testVectorMathAndHelpers();
    await testSkipMissingDeletedAndSelfAuthored();
    await testTrackerUpdatesInterestsAndVectors();
    await testIntegrationHooks();
    console.log('ALL PHASE 3 TESTS PASSED');
})();
