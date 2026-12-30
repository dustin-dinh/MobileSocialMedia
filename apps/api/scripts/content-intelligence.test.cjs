'use strict';

const assert = require('node:assert/strict');

const {
    CORE_CATEGORIES,
    CORE_CATEGORY_DESCRIPTIONS,
    isCoreCategory,
    normalizeCoreCategory,
} = require('../dist/src/modules/moderation/core-categories');
const {
    buildModerationPolicyPromptSection,
    enforceModerationPolicy,
} = require('../dist/src/modules/moderation/moderation-policy');
const {
    ContentIntelligenceService,
    extractManualHashtags,
    normalizeTagSlug,
} = require('../dist/src/modules/moderation/content-intelligence.service');
const { ReportsService } = require('../dist/src/modules/reports/reports.service');
const { AdminService } = require('../dist/src/modules/admin/admin.service');
const {
    visiblePostWhere,
    toPostDto,
} = require('../dist/src/modules/posts/post-view');
const { PostsService } = require('../dist/src/modules/posts/posts.service');
const { ReelsService } = require('../dist/src/modules/reels/reels.service');

function createMockConfig(values = {}) {
    return {
        get(key) {
            return values[key];
        },
    };
}

function createPrismaMock(postFixture) {
    const tagStore = new Map();
    const postTagPairs = new Set();
    const postUpdates = [];
    const mediaUpdates = [];
    const executeRawCalls = [];
    let tagSeq = 0;

    const prisma = {
        post: {
            async findUnique() {
                return postFixture;
            },
            async update(args) {
                postUpdates.push(args);
                return { ...postFixture, ...args.data };
            },
        },
        postMedia: {
            async updateMany(args) {
                mediaUpdates.push(args);
                return { count: args.where?.id?.in?.length ?? 1 };
            },
        },
        tag: {
            async upsert({ where, create, update }) {
                let existing = tagStore.get(where.slug);
                if (!existing) {
                    tagSeq += 1;
                    existing = {
                        id: `tag_${tagSeq}`,
                        slug: create.slug,
                        category: create.category ?? null,
                        postCount: create.postCount ?? 0,
                    };
                    tagStore.set(where.slug, existing);
                } else if (update.category !== undefined) {
                    existing.category = update.category;
                }
                return { id: existing.id };
            },
            async updateMany({ where, data }) {
                const ids = where.id.in;
                const minPostCount = where.postCount?.gt;
                let count = 0;
                for (const tag of tagStore.values()) {
                    if (!ids.includes(tag.id)) {
                        continue;
                    }
                    if (minPostCount !== undefined && !(tag.postCount > minPostCount)) {
                        continue;
                    }
                    if (data.postCount.increment !== undefined) {
                        tag.postCount += data.postCount.increment;
                    }
                    if (data.postCount.decrement !== undefined) {
                        tag.postCount -= data.postCount.decrement;
                    }
                    count += 1;
                }
                return { count };
            },
        },
        postTag: {
            async findMany({ where }) {
                const res = [];
                if (where.tagId?.in) {
                    for (const tagId of where.tagId.in) {
                        if (postTagPairs.has(`${where.postId}:${tagId}`)) {
                            res.push({ tagId });
                        }
                    }
                } else {
                    const prefix = `${where.postId}:`;
                    for (const pair of postTagPairs) {
                        if (pair.startsWith(prefix)) {
                            res.push({ tagId: pair.slice(prefix.length) });
                        }
                    }
                }
                return res;
            },
            async deleteMany({ where }) {
                let count = 0;
                for (const tagId of where.tagId.in) {
                    if (postTagPairs.delete(`${where.postId}:${tagId}`)) {
                        count += 1;
                    }
                }
                return { count };
            },
            async createMany({ data }) {
                let count = 0;
                for (const row of data) {
                    const key = `${row.postId}:${row.tagId}`;
                    if (!postTagPairs.has(key)) {
                        postTagPairs.add(key);
                        count += 1;
                    }
                }
                return { count };
            },
        },
        async $executeRaw(strings, ...values) {
            executeRawCalls.push({ sql: strings.join('?'), values });
            return 1;
        },
    };

    return {
        prisma,
        tagStore,
        postTagPairs,
        postUpdates,
        mediaUpdates,
        executeRawCalls,
    };
}

async function testCoreCategoriesAndHashtags() {
    assert.equal(CORE_CATEGORIES.length, 15);
    for (const cat of CORE_CATEGORIES) {
        assert.equal(typeof CORE_CATEGORY_DESCRIPTIONS[cat], 'string');
        assert.ok(CORE_CATEGORY_DESCRIPTIONS[cat].length > 10);
    }

    assert.equal(isCoreCategory('AM_THUC'), true);
    assert.equal(isCoreCategory('UNKNOWN'), false);
    assert.equal(normalizeCoreCategory(' am_thuc '), 'AM_THUC');
    assert.equal(normalizeCoreCategory('Ẩm thực'), 'AM_THUC');
    assert.equal(normalizeCoreCategory('Hài hước'), 'HAI_HUOC');
    assert.equal(normalizeCoreCategory('hai-huoc'), 'HAI_HUOC');
    assert.equal(normalizeCoreCategory('  du - lich  '), 'DU_LICH');
    assert.equal(normalizeCoreCategory('Nghệ thuật nhiếp ảnh'), 'NGHE_THUAT_NHIEP_ANH');
    assert.equal(normalizeCoreCategory('AM_NHAC'), 'AM_NHAC_VU_DAO');
    assert.equal(normalizeCoreCategory('THOI_TRANG'), 'THOI_TRANG_LAM_DEP');
    assert.equal(normalizeCoreCategory('LAM_DEP'), 'THOI_TRANG_LAM_DEP');
    assert.equal(normalizeCoreCategory('thời-trang'), 'THOI_TRANG_LAM_DEP');
    assert.equal(normalizeCoreCategory('PHIM_ANH'), 'PHIM_ANH_ANIME');
    assert.equal(normalizeCoreCategory('ANIME'), 'PHIM_ANH_ANIME');
    assert.equal(normalizeCoreCategory('NGHE_THUAT'), 'NGHE_THUAT_NHIEP_ANH');
    assert.equal(normalizeCoreCategory('NHIEP_ANH'), 'NGHE_THUAT_NHIEP_ANH');
    assert.equal(normalizeCoreCategory('KINH_DOANH'), 'KINH_DOANH_TAI_CHINH');
    assert.equal(normalizeCoreCategory('TAI_CHINH'), 'KINH_DOANH_TAI_CHINH');
    assert.equal(normalizeCoreCategory('TIN_TUC'), 'TIN_TUC_XA_HOI');
    assert.equal(normalizeCoreCategory('tin tức'), 'TIN_TUC_XA_HOI');
    assert.equal(normalizeCoreCategory('invalid'), null);

    assert.equal(normalizeTagSlug('#Phở_Bò!'), 'pho-bo');
    assert.deepEqual(
        extractManualHashtags('Hôm nay ăn #Phở_Bò với #Đồ_Ăn và #pho-bo #CàPhê #Cà_Phê'),
        ['pho-bo', 'do-an', 'caphe', 'ca-phe'],
    );
}

async function testGeminiSuccessAndIdempotentTagCount() {
    const postFixture = {
        id: 'post_1',
        content: 'Bữa trưa ngon miệng #Ẩm_Thực #Phở_Bò',
        deletedAt: null,
        moderationStatus: 'APPROVED',
        category: null,
        media: [
            {
                id: 'media_1',
                type: 'image',
                url: 's3p:posts/u1/pho.jpg',
                thumbnailUrl: null,
                sensitive: false,
            },
        ],
    };

    const mock = createPrismaMock(postFixture);
    const storageMock = {
        async getObjectBuffer(url) {
            assert.equal(url, 's3p:posts/u1/pho.jpg');
            return { buffer: Buffer.from('fake-image-bytes'), contentType: 'image/jpeg' };
        },
    };
    const onnxMock = {
        status: () => 'ready',
        async classify() {
            throw new Error('ONNX should not be called when Gemini succeeds');
        },
    };

    const fetchCalls = [];
    const originalFetch = global.fetch;
    global.fetch = async (url, init) => {
        const body = JSON.parse(init.body);
        fetchCalls.push({ url, headers: init.headers, body });

        if (url.includes(':generateContent')) {
            assert.ok(url.includes('gemini-3.5-flash-lite:generateContent'));
            assert.equal(body.generationConfig.responseMimeType, 'application/json');
            assert.deepEqual(
                body.generationConfig.responseSchema.properties.classification.properties.primaryCategory.enum,
                [...CORE_CATEGORIES],
            );
            const promptText = body.contents[0].parts[0].text;
            assert.ok(promptText.includes('Quy tắc phân loại:'));
            assert.ok(promptText.includes(CORE_CATEGORY_DESCRIPTIONS.HAI_HUOC));
            assert.ok(body.contents[0].parts.some((p) => p.inlineData && p.inlineData.mimeType === 'image/jpeg'));
            return {
                ok: true,
                status: 200,
                async json() {
                    return {
                        candidates: [
                            {
                                content: {
                                    parts: [
                                        {
                                            text: JSON.stringify({
                                                moderation: {
                                                    status: 'APPROVED',
                                                    nsfwScore: 0.02,
                                                    violenceScore: 0.01,
                                                    sensitive: false,
                                                    reason: null,
                                                },
                                                classification: {
                                                    primaryCategory: 'AM_THUC',
                                                    autoTags: ['pho-bo', 'mon-viet', 'bua-trua'],
                                                    visualSummary: 'Tô phở bò nóng hổi với hành lá.',
                                                },
                                            }),
                                        },
                                    ],
                                },
                            },
                        ],
                    };
                },
            };
        }

        if (url.includes(':embedContent')) {
            assert.equal(body.outputDimensionality, 768);
            const vector = Array.from({ length: 768 }, (_, idx) => Number((idx * 0.001).toFixed(4)));
            return {
                ok: true,
                status: 200,
                async json() {
                    return { embedding: { values: vector } };
                },
            };
        }

        throw new Error(`Unexpected fetch URL: ${url}`);
    };

    try {
        const service = new ContentIntelligenceService(
            mock.prisma,
            createMockConfig({ GEMINI_API_KEY: 'test-key-never-logged' }),
            storageMock,
            onnxMock,
        );

        await service.analyzePost('post_1');

        assert.equal(fetchCalls.length, 2);
        assert.equal(mock.postUpdates.length, 1);
        assert.deepEqual(mock.postUpdates[0].data, { category: 'AM_THUC' });
        assert.equal(mock.mediaUpdates.length, 0);

        assert.equal(mock.tagStore.get('am-thuc').postCount, 1);
        assert.equal(mock.tagStore.get('pho-bo').postCount, 1);
        assert.equal(mock.tagStore.get('mon-viet').postCount, 1);
        assert.equal(mock.tagStore.get('bua-trua').postCount, 1);
        assert.equal(mock.postTagPairs.size, 4);

        assert.equal(mock.executeRawCalls.length, 1);
        assert.ok(mock.executeRawCalls[0].sql.includes('INSERT INTO "PostEmbedding"'));
        assert.equal(mock.executeRawCalls[0].values[0], 'post_1');

        // Run a second time: Tag.postCount must NOT double-increment.
        await service.analyzePost('post_1');
        assert.equal(mock.tagStore.get('pho-bo').postCount, 1);
        assert.equal(mock.postTagPairs.size, 4);
    } finally {
        global.fetch = originalFetch;
    }
}

async function testGeminiViolationDowngradesStatusAndFlagsSensitive() {
    for (const targetStatus of ['PENDING', 'REJECTED']) {
        const postFixture = {
            id: `post_${targetStatus}`,
            content: 'Nội dung test vi phạm',
            deletedAt: null,
            moderationStatus: 'APPROVED',
            category: null,
            media: [
                {
                    id: `media_${targetStatus}`,
                    type: 'image',
                    url: 's3p:posts/u1/img.jpg',
                    thumbnailUrl: null,
                    sensitive: false,
                },
            ],
        };

        const mock = createPrismaMock(postFixture);
        const storageMock = {
            async getObjectBuffer() {
                return { buffer: Buffer.from('img'), contentType: 'image/jpeg' };
            },
        };
        const onnxMock = { status: () => 'unavailable', async classify() { return { sensitive: false }; } };

        const originalFetch = global.fetch;
        global.fetch = async (url) => {
            if (url.includes(':generateContent')) {
                return {
                    ok: true,
                    status: 200,
                    async json() {
                        return {
                            candidates: [
                                {
                                    content: {
                                        parts: [
                                            {
                                                text: JSON.stringify({
                                                    moderation: {
                                                        status: targetStatus,
                                                        nsfwScore: targetStatus === 'PENDING' ? 0.65 : 0.91,
                                                        violenceScore: 0.1,
                                                        sensitive: true,
                                                        reason: 'Detected sensitive content',
                                                    },
                                                    classification: {
                                                        primaryCategory: 'DOI_SONG_VLOG',
                                                        autoTags: ['doi-song'],
                                                        visualSummary: 'Hình ảnh nhạy cảm.',
                                                    },
                                                }),
                                            },
                                        ],
                                    },
                                },
                            ],
                        };
                    },
                };
            }
            return {
                ok: true,
                status: 200,
                async json() {
                    return { embedding: { values: new Array(768).fill(0.01) } };
                },
            };
        };

        try {
            const service = new ContentIntelligenceService(
                mock.prisma,
                createMockConfig({ GEMINI_API_KEY: 'test-key' }),
                storageMock,
                onnxMock,
            );
            await service.analyzePost(postFixture.id);

            assert.equal(mock.postUpdates.length, 1);
            assert.equal(mock.postUpdates[0].data.moderationStatus, targetStatus);
            assert.equal(mock.postUpdates[0].data.category, 'DOI_SONG_VLOG');
            assert.equal(mock.mediaUpdates.length, 1);
            assert.deepEqual(mock.mediaUpdates[0], {
                where: { id: { in: [`media_${targetStatus}`] } },
                data: { sensitive: true },
            });
        } finally {
            global.fetch = originalFetch;
        }
    }
}

async function testFallbacksMissingKeyAndBadEmbedding() {
    const postFixture = {
        id: 'post_fallback',
        content: 'Video du lịch #Đà_Lạt #DuLich',
        deletedAt: null,
        moderationStatus: 'APPROVED',
        category: null,
        media: [
            {
                id: 'video_media_1',
                type: 'video',
                url: 's3p:posts/u1/clip.mp4',
                thumbnailUrl: 's3p:posts/u1/thumb.jpg',
                sensitive: false,
            },
        ],
    };

    const mock = createPrismaMock(postFixture);
    let onnxCalled = 0;
    const storageMock = {
        async getObjectBuffer(url) {
            assert.equal(url, 's3p:posts/u1/thumb.jpg');
            return { buffer: Buffer.from('thumb-bytes'), contentType: 'image/jpeg' };
        },
    };
    const onnxMock = {
        status: () => 'ready',
        async classify() {
            onnxCalled += 1;
            return { sensitive: true };
        },
    };

    const originalFetch = global.fetch;
    global.fetch = async () => {
        throw new Error('fetch must not be called when GEMINI_API_KEY is missing');
    };

    try {
        const service = new ContentIntelligenceService(
            mock.prisma,
            createMockConfig({}),
            storageMock,
            onnxMock,
        );
        await service.analyzePost('post_fallback');

        assert.equal(onnxCalled, 1);
        assert.equal(mock.postUpdates.length, 0);
        assert.equal(mock.mediaUpdates.length, 1);
        assert.deepEqual(mock.mediaUpdates[0], {
            where: { id: { in: ['video_media_1'] } },
            data: { sensitive: true },
        });
        assert.equal(mock.tagStore.get('da-lat').postCount, 1);
        assert.equal(mock.tagStore.get('dulich').postCount, 1);
        assert.equal(mock.executeRawCalls.length, 0);
    } finally {
        global.fetch = originalFetch;
    }

    // Invalid embedding dimensions (512 != 768) and HTTP 429 on Flash -> graceful skip without throw
    const mock2 = createPrismaMock({ ...postFixture, id: 'post_bad_embed' });
    let onnxCalled2 = 0;
    const onnxMock2 = {
        status: () => 'ready',
        async classify() {
            onnxCalled2 += 1;
            return { sensitive: false };
        },
    };

    let flash429Attempts = 0;
    global.fetch = async (url) => {
        if (url.includes(':generateContent')) {
            flash429Attempts += 1;
            return { ok: false, status: 429, async json() { return {}; } };
        }
        return {
            ok: true,
            status: 200,
            async json() {
                return { embedding: { values: new Array(512).fill(0.5) } };
            },
        };
    };

    try {
        const service2 = new ContentIntelligenceService(
            mock2.prisma,
            createMockConfig({ GEMINI_API_KEY: 'test-key' }),
            storageMock,
            onnxMock2,
        );
        const delays = [];
        service2.delay = async (ms) => { delays.push(ms); };
        await service2.analyzePost('post_bad_embed');
        assert.equal(flash429Attempts, 3);
        assert.deepEqual(delays, [1500, 3000]);
        assert.equal(onnxCalled2, 1);
        assert.equal(mock2.postUpdates.length, 0);
        assert.equal(mock2.executeRawCalls.length, 0);
        assert.equal(mock2.tagStore.get('da-lat').postCount, 1);
    } finally {
        global.fetch = originalFetch;
    }
}

async function testHttp400WithImageRetriesTextOnlyAndRunsOnnxFallback() {
    const postFixture = {
        id: 'post_http400_retry',
        content: 'Review quán bún bò Huế siêu ngon #BunBoHue',
        deletedAt: null,
        moderationStatus: 'APPROVED',
        category: null,
        media: [
            {
                id: 'media_corrupt_img',
                type: 'image',
                url: 's3p:posts/u1/corrupt.jpg',
                thumbnailUrl: null,
                sensitive: false,
            },
        ],
    };

    const mock = createPrismaMock(postFixture);
    const storageMock = {
        async getObjectBuffer() {
            return { buffer: Buffer.from('corrupt-image-bytes'), contentType: 'image/jpeg' };
        },
    };
    let onnxCalls = 0;
    const onnxMock = {
        status: () => 'ready',
        async classify() {
            onnxCalls += 1;
            return { sensitive: true };
        },
    };

    const flashRequests = [];
    const originalFetch = global.fetch;
    global.fetch = async (url, init) => {
        const body = JSON.parse(init.body);
        if (url.includes(':generateContent')) {
            flashRequests.push(body.contents[0].parts);
            if (flashRequests.length === 1) {
                assert.equal(body.contents[0].parts.length, 2);
                assert.ok(body.contents[0].parts[1].inlineData);
                return {
                    ok: false,
                    status: 400,
                    async text() {
                        return 'Unable to process input image.';
                    },
                };
            }

            assert.equal(body.contents[0].parts.length, 1);
            assert.equal(typeof body.contents[0].parts[0].text, 'string');
            return {
                ok: true,
                status: 200,
                async json() {
                    return {
                        candidates: [
                            {
                                content: {
                                    parts: [
                                        {
                                            text: JSON.stringify({
                                                moderation: {
                                                    status: 'APPROVED',
                                                    nsfwScore: 0.01,
                                                    violenceScore: 0.0,
                                                    sensitive: false,
                                                    reason: null,
                                                },
                                                classification: {
                                                    primaryCategory: 'AM_THUC',
                                                    autoTags: ['bun-bo-hue', 'am-thuc-viet'],
                                                    visualSummary: 'Bài viết đánh giá món bún bò Huế.',
                                                },
                                            }),
                                        },
                                    ],
                                },
                            },
                        ],
                    };
                },
            };
        }

        return {
            ok: true,
            status: 200,
            async json() {
                return { embedding: { values: new Array(768).fill(0.02) } };
            },
        };
    };

    try {
        const service = new ContentIntelligenceService(
            mock.prisma,
            createMockConfig({ GEMINI_API_KEY: 'test-key' }),
            storageMock,
            onnxMock,
        );
        await service.analyzePost('post_http400_retry');

        assert.equal(flashRequests.length, 2);
        assert.equal(mock.postUpdates.length, 1);
        assert.deepEqual(mock.postUpdates[0].data, {
            category: 'AM_THUC',
            moderationStatus: 'PENDING',
            moderationReason: 'Hình ảnh có dấu hiệu nhạy cảm, chờ quản trị viên duyệt.',
        });
        assert.equal(onnxCalls, 1);
        assert.equal(mock.mediaUpdates.length, 1);
        assert.deepEqual(mock.mediaUpdates[0], {
            where: { id: { in: ['media_corrupt_img'] } },
            data: { sensitive: true },
        });
        assert.equal(mock.tagStore.get('bunbohue').postCount, 1);
        assert.equal(mock.tagStore.get('bun-bo-hue').postCount, 1);
        assert.equal(mock.executeRawCalls.length, 1);
    } finally {
        global.fetch = originalFetch;
    }
}

async function testAutoTagsUpgradeFromVlogAndInvalidCategory() {
    const cases = [
        {
            id: 'post_upgrade_vlog',
            rawCategory: 'DOI_SONG_VLOG',
            autoTags: ['meme', 'hai-huoc'],
            expectedCategory: 'HAI_HUOC',
        },
        {
            id: 'post_upgrade_invalid',
            rawCategory: 'KHONG_HOP_LE',
            autoTags: ['thoi-trang', 'outfit'],
            expectedCategory: 'THOI_TRANG_LAM_DEP',
        },
    ];

    const originalFetch = global.fetch;
    try {
        for (const testCase of cases) {
            const mock = createPrismaMock({
                id: testCase.id,
                content: 'Yeah',
                deletedAt: null,
                moderationStatus: 'APPROVED',
                category: null,
                media: [],
            });
            global.fetch = async (url) => {
                if (url.includes(':generateContent')) {
                    return {
                        ok: true,
                        status: 200,
                        async json() {
                            return {
                                candidates: [
                                    {
                                        content: {
                                            parts: [
                                                {
                                                    text: JSON.stringify({
                                                        moderation: {
                                                            status: 'APPROVED',
                                                            nsfwScore: 0,
                                                            violenceScore: 0,
                                                            sensitive: false,
                                                            reason: null,
                                                        },
                                                        classification: {
                                                            primaryCategory: testCase.rawCategory,
                                                            autoTags: testCase.autoTags,
                                                            visualSummary: 'Nội dung test.',
                                                        },
                                                    }),
                                                },
                                            ],
                                        },
                                    },
                                ],
                            };
                        },
                    };
                }
                return {
                    ok: true,
                    status: 200,
                    async json() {
                        return { embedding: { values: new Array(768).fill(0.01) } };
                    },
                };
            };

            const service = new ContentIntelligenceService(
                mock.prisma,
                createMockConfig({ GEMINI_API_KEY: 'test-key' }),
                { async getObjectBuffer() { return null; } },
                { status: () => 'unavailable', async classify() { return { sensitive: false }; } },
            );
            await service.analyzePost(testCase.id);

            assert.equal(mock.postUpdates.length, 1);
            assert.deepEqual(mock.postUpdates[0].data, { category: testCase.expectedCategory });
        }
    } finally {
        global.fetch = originalFetch;
    }
}

async function testVideoThumbnailAttachedToGemini() {
    const thumbBytes = Buffer.from('video-thumb-jpeg-bytes');
    const mock = createPrismaMock({
        id: 'post_video_thumb',
        content: 'Yeah',
        deletedAt: null,
        moderationStatus: 'APPROVED',
        category: null,
        media: [
            {
                id: 'video_1',
                type: 'video',
                url: 's3p:posts/u1/v.mp4',
                thumbnailUrl: 's3p:posts/u1/thumb.jpg',
                sensitive: false,
            },
        ],
    });
    const loadedUrls = [];
    const storageMock = {
        async getObjectBuffer(url) {
            loadedUrls.push(url);
            return { buffer: thumbBytes, contentType: 'application/octet-stream' };
        },
    };
    const originalFetch = global.fetch;
    global.fetch = async (url, init) => {
        const body = JSON.parse(init.body);
        if (url.includes(':generateContent')) {
            const mediaPart = body.contents[0].parts.find((p) => p.inlineData);
            assert.ok(mediaPart, 'Video thumbnail must be attached as inlineData');
            assert.equal(mediaPart.inlineData.mimeType, 'image/jpeg');
            assert.equal(mediaPart.inlineData.data, thumbBytes.toString('base64'));
            return {
                ok: true,
                status: 200,
                async json() {
                    return {
                        candidates: [
                            {
                                content: {
                                    parts: [
                                        {
                                            text: JSON.stringify({
                                                moderation: {
                                                    status: 'APPROVED',
                                                    nsfwScore: 0.01,
                                                    violenceScore: 0,
                                                    sensitive: false,
                                                    reason: null,
                                                },
                                                classification: {
                                                    primaryCategory: 'HAI_HUOC',
                                                    autoTags: ['meme', 'hai-huoc'],
                                                    visualSummary: 'Video meme hài hước.',
                                                },
                                            }),
                                        },
                                    ],
                                },
                            },
                        ],
                    };
                },
            };
        }
        return {
            ok: true,
            status: 200,
            async json() {
                return { embedding: { values: new Array(768).fill(0.01) } };
            },
        };
    };

    try {
        const service = new ContentIntelligenceService(
            mock.prisma,
            createMockConfig({ GEMINI_API_KEY: 'test-key' }),
            storageMock,
            { status: () => 'unavailable', async classify() { return { sensitive: false }; } },
        );
        await service.analyzePost('post_video_thumb');
        assert.deepEqual(loadedUrls, ['s3p:posts/u1/thumb.jpg']);
        assert.deepEqual(mock.postUpdates[0].data, { category: 'HAI_HUOC' });
    } finally {
        global.fetch = originalFetch;
    }
}

async function testRetryHttp503AndFallbackModel() {
    const okJson = (category) => ({
        ok: true,
        status: 200,
        async json() {
            return {
                candidates: [
                    {
                        content: {
                            parts: [
                                {
                                    text: JSON.stringify({
                                        moderation: {
                                            status: 'APPROVED',
                                            nsfwScore: 0.01,
                                            violenceScore: 0,
                                            sensitive: false,
                                            reason: null,
                                        },
                                        classification: {
                                            primaryCategory: category,
                                            autoTags: ['test-tag'],
                                            visualSummary: 'Tóm tắt.',
                                        },
                                    }),
                                },
                            ],
                        },
                    },
                ],
            };
        },
    });

    const originalFetch = global.fetch;
    try {
        // Subcase A: HTTP 503 then HTTP 200 on retry 1 (delay 1500ms)
        const mockA = createPrismaMock({
            id: 'post_retry_503',
            content: 'Bàn phím cơ mới mua',
            deletedAt: null,
            moderationStatus: 'APPROVED',
            category: null,
            media: [],
        });
        let flashCallsA = 0;
        global.fetch = async (url) => {
            if (url.includes(':generateContent')) {
                flashCallsA += 1;
                if (flashCallsA === 1) {
                    return { ok: false, status: 503, async text() { return 'Model overloaded'; } };
                }
                return okJson('CONG_NGHE');
            }
            return {
                ok: true,
                status: 200,
                async json() { return { embedding: { values: new Array(768).fill(0.01) } }; },
            };
        };

        const delaysA = [];
        const serviceA = new ContentIntelligenceService(
            mockA.prisma,
            createMockConfig({ GEMINI_API_KEY: 'test-key' }),
            { async getObjectBuffer() { return null; } },
            { status: () => 'unavailable', async classify() { return { sensitive: false }; } },
        );
        serviceA.delay = async (ms) => { delaysA.push(ms); };
        await serviceA.analyzePost('post_retry_503');
        assert.equal(flashCallsA, 2);
        assert.deepEqual(delaysA, [1500]);
        assert.deepEqual(mockA.postUpdates[0].data, { category: 'CONG_NGHE' });

        // Subcase B: Primary model 503 x3 -> tries GEMINI_FALLBACK_MODEL once and succeeds
        const mockB = createPrismaMock({
            id: 'post_fallback_model',
            content: 'Highlight bóng đá cuối tuần',
            deletedAt: null,
            moderationStatus: 'APPROVED',
            category: null,
            media: [],
        });
        const flashUrlsB = [];
        global.fetch = async (url) => {
            if (url.includes(':generateContent')) {
                flashUrlsB.push(url);
                if (url.includes('gemini-3.5-flash-lite:generateContent')) {
                    return { ok: false, status: 503, async text() { return 'High demand'; } };
                }
                assert.ok(url.includes('gemini-2.5-flash-lite:generateContent'));
                return okJson('THE_THAO');
            }
            return {
                ok: true,
                status: 200,
                async json() { return { embedding: { values: new Array(768).fill(0.01) } }; },
            };
        };

        const delaysB = [];
        const serviceB = new ContentIntelligenceService(
            mockB.prisma,
            createMockConfig({
                GEMINI_API_KEY: 'test-key',
                GEMINI_FALLBACK_MODEL: 'gemini-2.5-flash-lite',
            }),
            { async getObjectBuffer() { return null; } },
            { status: () => 'unavailable', async classify() { return { sensitive: false }; } },
        );
        serviceB.delay = async (ms) => { delaysB.push(ms); };
        await serviceB.analyzePost('post_fallback_model');
        assert.equal(flashUrlsB.length, 4);
        assert.deepEqual(delaysB, [1500, 3000]);
        assert.deepEqual(mockB.postUpdates[0].data, { category: 'THE_THAO' });
    } finally {
        global.fetch = originalFetch;
    }
}

async function testReportThresholdAdminVisibilityAndReels() {
    // 1. ReportsService: 3 distinct reporters auto-set Post.moderationStatus = PENDING
    const openReports = new Map();
    const postUpdateManyCalls = [];
    const reportsPrisma = {
        report: {
            async upsert({ where, create }) {
                const key = `${where.reporterId_targetType_targetId.reporterId}:${create.targetId}`;
                openReports.set(key, { reporterId: create.reporterId, targetId: create.targetId, status: 'OPEN' });
                return create;
            },
            async findMany({ where }) {
                return [...openReports.values()].filter(
                    (r) => r.targetId === where.targetId && r.status === where.status,
                );
            },
        },
        post: {
            async updateMany(args) {
                postUpdateManyCalls.push(args);
                return { count: 1 };
            },
        },
    };

    const reportsService = new ReportsService(reportsPrisma);
    await reportsService.create('u1', { targetType: 'POST', targetId: 'p1', reason: 'SPAM' });
    await reportsService.create('u2', { targetType: 'POST', targetId: 'p1', reason: 'SPAM' });
    assert.equal(postUpdateManyCalls.length, 0);

    await reportsService.create('u3', { targetType: 'POST', targetId: 'p1', reason: 'HARASSMENT' });
    assert.equal(postUpdateManyCalls.length, 1);
    assert.deepEqual(postUpdateManyCalls[0], {
        where: { id: 'p1', deletedAt: null, moderationStatus: 'APPROVED' },
        data: { moderationStatus: 'PENDING' },
    });

    // 2. AdminService: DISMISS restores PENDING -> APPROVED; REMOVE_CONTENT sets deletedAt + REJECTED
    const adminPostUpdates = [];
    const adminPrisma = {
        report: {
            async findUnique() {
                return { id: 'rep_1', targetType: 'POST', targetId: 'p1', reason: 'SPAM', snapshot: null };
            },
            async updateMany() {
                return { count: 3 };
            },
        },
        post: {
            async updateMany(args) {
                adminPostUpdates.push(args);
                return { count: 1 };
            },
        },
        auditLog: {
            async create() {
                return { id: 'audit_1' };
            },
        },
    };

    const adminService = new AdminService(adminPrisma);
    await adminService.resolveReport('admin_1', 'rep_1', 'DISMISS', 'False alarm');
    assert.deepEqual(adminPostUpdates[0], {
        where: { id: 'p1', deletedAt: null, moderationStatus: 'PENDING' },
        data: { moderationStatus: 'APPROVED', moderationReason: null },
    });

    await adminService.resolveReport('admin_1', 'rep_1', 'REMOVE_CONTENT', 'Policy violation');
    assert.equal(adminPostUpdates[1].where.id, 'p1');
    assert.equal(adminPostUpdates[1].data.moderationStatus, 'REJECTED');
    assert.equal(adminPostUpdates[1].data.moderationReason, 'Policy violation');
    assert.ok(adminPostUpdates[1].data.deletedAt instanceof Date);

    // 3. visiblePostWhere: non-author branches require moderationStatus === APPROVED; author branch intact
    const where = visiblePostWhere('viewer_1', ['blocked_1']);
    assert.equal(where.OR[0].privacy, 'PUBLIC');
    assert.equal(where.OR[0].moderationStatus, 'APPROVED');
    assert.deepEqual(where.OR[1], { authorId: 'viewer_1' });
    assert.equal(where.OR[2].privacy, 'FRIENDS');
    assert.equal(where.OR[2].moderationStatus, 'APPROVED');

    // 4. ReelsService.getFeed: enforces moderationStatus: 'APPROVED'
    let capturedReelWhere = null;
    const reelsPrisma = {
        block: { async findMany() { return []; } },
        mute: { async findMany() { return []; } },
        post: {
            async findMany({ where: w }) {
                capturedReelWhere = w;
                return [];
            },
        },
        contentInteraction: { async findMany() { return []; } },
        follow: { async findMany() { return []; } },
    };
    const reelsService = new ReelsService(reelsPrisma, {});
    await reelsService.getFeed('viewer_1', 5, []);
    assert.equal(capturedReelWhere.reelEligible, true);
    assert.equal(capturedReelWhere.moderationStatus, 'APPROVED');
}

async function testBatch1APreModerationPendingAndReasonVisibility() {
    const dummyPrisma = {};
    const dummyStorage = {};
    const dummyOnnx = { status: () => 'unavailable', async classify() { return { sensitive: false }; } };

    // 1. Env config defaults & explicit overrides
    const withKey = new ContentIntelligenceService(
        dummyPrisma,
        createMockConfig({ GEMINI_API_KEY: 'key-123' }),
        dummyStorage,
        dummyOnnx,
    );
    assert.equal(withKey.isPreModerationPendingEnabled(), true);
    assert.equal(withKey.getInitialModerationStatus(), 'PENDING');

    const withoutKey = new ContentIntelligenceService(
        dummyPrisma,
        createMockConfig({}),
        dummyStorage,
        dummyOnnx,
    );
    assert.equal(withoutKey.isPreModerationPendingEnabled(), false);
    assert.equal(withoutKey.getInitialModerationStatus(), 'APPROVED');

    const forcedOff = new ContentIntelligenceService(
        dummyPrisma,
        createMockConfig({ GEMINI_API_KEY: 'key-123', POST_PRE_MODERATION_PENDING: 'false' }),
        dummyStorage,
        dummyOnnx,
    );
    assert.equal(forcedOff.getInitialModerationStatus(), 'APPROVED');

    const forcedOn = new ContentIntelligenceService(
        dummyPrisma,
        createMockConfig({ POST_PRE_MODERATION_PENDING: 'true' }),
        dummyStorage,
        dummyOnnx,
    );
    assert.equal(forcedOn.getInitialModerationStatus(), 'PENDING');

    // 2. PostsService.create & createWithMedia store PENDING when pre-moderation is enabled
    const createdPosts = [];
    const scheduledIds = [];
    const postsPrisma = {
        post: {
            async create({ data }) {
                createdPosts.push(data);
                return {
                    id: `post_created_${createdPosts.length}`,
                    content: data.content,
                    privacy: data.privacy,
                    category: null,
                    moderationStatus: data.moderationStatus,
                    moderationReason: null,
                    createdAt: new Date(),
                    updatedAt: new Date(),
                    author: {
                        id: data.authorId,
                        username: 'author_1',
                        displayName: 'Author One',
                        avatarUrl: null,
                        mutedBy: [],
                    },
                    media: [],
                    _count: { likes: 0, comments: 0, reposts: 0 },
                    likes: [],
                    saves: [],
                    reposts: [],
                };
            },
        },
    };
    const postsService = new PostsService(
        postsPrisma,
        {
            async head() {
                return { contentType: 'video/mp4', size: 1024 };
            },
            async removeByUrls() { },
        },
        { async notifyMentions() { } },
        { async classify() { return { sensitive: false }; } },
        {
            getInitialModerationStatus: () => 'PENDING',
            schedulePostAnalysis: (id) => { scheduledIds.push(id); },
        },
        {},
    );

    const textRes = await postsService.create('author_1', { content: 'Xin chào', privacy: 'PUBLIC' }, []);
    assert.equal(createdPosts[0].moderationStatus, 'PENDING');
    assert.equal(textRes.data.moderationStatus, 'PENDING');

    const videoRes = await postsService.createWithMedia('author_1', {
        content: 'Reel mới',
        privacy: 'PUBLIC',
        media: [{ type: 'VIDEO', storageKey: 'posts/author_1/clip.mp4', durationMs: 5000, width: 720, height: 1280 }],
    });
    assert.equal(createdPosts[1].moderationStatus, 'PENDING');
    assert.equal(videoRes.data.moderationStatus, 'PENDING');
    assert.deepEqual(scheduledIds, ['post_created_1', 'post_created_2']);

    // 3. toPostDto exposes moderationReason ONLY to author or ADMIN
    const sampleRow = {
        id: 'p_reason',
        content: 'Test',
        privacy: 'PUBLIC',
        category: null,
        moderationStatus: 'REJECTED',
        moderationReason: 'Vi phạm tiêu chuẩn nội dung',
        createdAt: new Date(),
        updatedAt: new Date(),
        author: { id: 'author_1', username: 'author_1', displayName: 'Author', avatarUrl: null, mutedBy: [] },
        media: [],
        _count: { likes: 0, comments: 0, reposts: 0 },
        likes: [],
        saves: [],
        reposts: [],
    };
    assert.equal(toPostDto(sampleRow, { viewerId: 'other_user' }).moderationReason, null);
    assert.equal(toPostDto(sampleRow, { viewerId: 'author_1' }).moderationReason, 'Vi phạm tiêu chuẩn nội dung');
    assert.equal(toPostDto(sampleRow, { viewerId: 'admin_1', isAdmin: true }).moderationReason, 'Vi phạm tiêu chuẩn nội dung');
}

async function testBatch1AGeminiApprovedFromPending() {
    const postFixture = {
        id: 'post_pending_ok',
        authorId: 'author_1',
        content: 'Món ngon cuối tuần #amthuc',
        deletedAt: null,
        moderationStatus: 'PENDING',
        moderationReason: 'Old note',
        category: null,
        media: [],
    };
    const mock = createPrismaMock(postFixture);
    const moderatedEvents = [];
    const notificationsMock = {
        async notifyPostRejected() {
            throw new Error('notifyPostRejected must not be called for APPROVED');
        },
        async emitPostModerated(authorId, payload) {
            moderatedEvents.push({ authorId, payload });
        },
    };

    const originalFetch = global.fetch;
    global.fetch = async (url) => {
        if (url.includes(':generateContent')) {
            return {
                ok: true,
                status: 200,
                async json() {
                    return {
                        candidates: [{
                            content: {
                                parts: [{
                                    text: JSON.stringify({
                                        moderation: { status: 'APPROVED', nsfwScore: 0.01, violenceScore: 0, sensitive: false, reason: null },
                                        classification: { primaryCategory: 'AM_THUC', autoTags: ['mon-ngon'], visualSummary: 'Đồ ăn.' },
                                    }),
                                }],
                            },
                        }],
                    };
                },
            };
        }
        return { ok: true, status: 200, async json() { return { embedding: { values: new Array(768).fill(0.01) } }; } };
    };

    try {
        const service = new ContentIntelligenceService(
            mock.prisma,
            createMockConfig({ GEMINI_API_KEY: 'test-key' }),
            { async getObjectBuffer() { return null; } },
            { status: () => 'unavailable', async classify() { return { sensitive: false }; } },
            notificationsMock,
        );
        await service.analyzePost('post_pending_ok');

        assert.deepEqual(mock.postUpdates[0].data, {
            category: 'AM_THUC',
            moderationStatus: 'APPROVED',
            moderationReason: null,
        });
        assert.deepEqual(moderatedEvents, [{
            authorId: 'author_1',
            payload: { postId: 'post_pending_ok', moderationStatus: 'APPROVED', moderationReason: null },
        }]);
    } finally {
        global.fetch = originalFetch;
    }
}

async function testBatch1AGeminiRejectedNotifiesAuthor() {
    const postFixture = {
        id: 'post_pending_rej',
        authorId: 'author_9',
        content: 'Nội dung vi phạm',
        deletedAt: null,
        moderationStatus: 'PENDING',
        moderationReason: null,
        category: null,
        media: [
            { id: 'm_1', type: 'image', url: 's3p:posts/author_9/1.jpg', thumbnailUrl: null, sensitive: false },
            { id: 'm_2', type: 'image', url: 's3p:posts/author_9/2.jpg', thumbnailUrl: null, sensitive: false },
            { id: 'm_3', type: 'image', url: 's3p:posts/author_9/3.jpg', thumbnailUrl: null, sensitive: false },
        ],
    };
    const mock = createPrismaMock(postFixture);
    const rejectedCalls = [];
    const moderatedEvents = [];
    const notificationsMock = {
        async notifyPostRejected(authorId, postId, reason) {
            rejectedCalls.push({ authorId, postId, reason });
        },
        async emitPostModerated(authorId, payload) {
            moderatedEvents.push({ authorId, payload });
        },
    };

    const originalFetch = global.fetch;
    global.fetch = async (url) => {
        if (url.includes(':generateContent')) {
            return {
                ok: true,
                status: 200,
                async json() {
                    return {
                        candidates: [{
                            content: {
                                parts: [{
                                    text: JSON.stringify({
                                        moderation: {
                                            status: 'REJECTED',
                                            nsfwScore: 0.96,
                                            violenceScore: 0.1,
                                            sensitive: true,
                                            reason: 'Chứa hình ảnh khiêu dâm vi phạm nghiêm trọng',
                                        },
                                        classification: { primaryCategory: 'DOI_SONG_VLOG', autoTags: [], visualSummary: 'Vi phạm.' },
                                    }),
                                }],
                            },
                        }],
                    };
                },
            };
        }
        return { ok: true, status: 200, async json() { return { embedding: { values: new Array(768).fill(0.01) } }; } };
    };

    try {
        const service = new ContentIntelligenceService(
            mock.prisma,
            createMockConfig({ GEMINI_API_KEY: 'test-key' }),
            { async getObjectBuffer() { return { buffer: Buffer.from('img'), contentType: 'image/jpeg' }; } },
            { status: () => 'unavailable', async classify() { return { sensitive: false }; } },
            notificationsMock,
        );
        await service.analyzePost('post_pending_rej');

        assert.deepEqual(mock.postUpdates[0].data, {
            category: 'DOI_SONG_VLOG',
            moderationStatus: 'REJECTED',
            moderationReason: 'Chứa hình ảnh khiêu dâm vi phạm nghiêm trọng',
        });
        // ALL attached media (including the 3rd beyond MAX_VISUAL_ASSETS) must be marked sensitive.
        assert.deepEqual(mock.mediaUpdates[0], {
            where: { id: { in: ['m_1', 'm_2', 'm_3'] } },
            data: { sensitive: true },
        });
        assert.deepEqual(rejectedCalls, [{
            authorId: 'author_9',
            postId: 'post_pending_rej',
            reason: 'Chứa hình ảnh khiêu dâm vi phạm nghiêm trọng',
        }]);
        assert.deepEqual(moderatedEvents, [{
            authorId: 'author_9',
            payload: {
                postId: 'post_pending_rej',
                moderationStatus: 'REJECTED',
                moderationReason: 'Chứa hình ảnh khiêu dâm vi phạm nghiêm trọng',
            },
        }]);
    } finally {
        global.fetch = originalFetch;
    }
}

async function testBatch1AGemini503FallbackAntiStuck() {
    const originalFetch = global.fetch;
    global.fetch = async (url) => {
        if (url.includes(':generateContent')) {
            return { ok: false, status: 503, async text() { return 'Unavailable'; } };
        }
        return { ok: false, status: 503, async text() { return 'Unavailable'; } };
    };

    try {
        // Case A: Gemini 503 across primary + fallback, ONNX clean & text clean -> auto APPROVED
        const cleanPost = {
            id: 'post_503_clean',
            authorId: 'author_1',
            content: 'Chào buổi sáng cả nhà',
            deletedAt: null,
            moderationStatus: 'PENDING',
            moderationReason: null,
            category: null,
            media: [{ id: 'mc_1', type: 'image', url: 's3p:posts/author_1/ok.jpg', thumbnailUrl: null, sensitive: false }],
        };
        const mockClean = createPrismaMock(cleanPost);
        const eventsClean = [];
        const serviceClean = new ContentIntelligenceService(
            mockClean.prisma,
            createMockConfig({ GEMINI_API_KEY: 'test-key', GEMINI_FALLBACK_MODEL: 'gemini-2.5-flash-lite' }),
            { async getObjectBuffer() { return { buffer: Buffer.from('ok'), contentType: 'image/jpeg' }; } },
            { status: () => 'ready', async classify() { return { sensitive: false }; } },
            {
                async notifyPostRejected() { },
                async emitPostModerated(authorId, payload) { eventsClean.push({ authorId, payload }); },
            },
        );
        serviceClean.delay = async () => { };
        await serviceClean.analyzePost('post_503_clean');

        assert.deepEqual(mockClean.postUpdates[0].data, {
            moderationStatus: 'APPROVED',
            moderationReason: null,
        });
        assert.deepEqual(eventsClean, [{
            authorId: 'author_1',
            payload: { postId: 'post_503_clean', moderationStatus: 'APPROVED', moderationReason: null },
        }]);

        // Case B: Gemini 503 across primary + fallback, ONNX sensitive -> stays PENDING with reason
        const riskyPost = {
            id: 'post_503_risky',
            authorId: 'author_2',
            content: 'Ảnh kiểm tra',
            deletedAt: null,
            moderationStatus: 'PENDING',
            moderationReason: null,
            category: null,
            media: [{ id: 'mr_1', type: 'image', url: 's3p:posts/author_2/risky.jpg', thumbnailUrl: null, sensitive: false }],
        };
        const mockRisky = createPrismaMock(riskyPost);
        const eventsRisky = [];
        const serviceRisky = new ContentIntelligenceService(
            mockRisky.prisma,
            createMockConfig({ GEMINI_API_KEY: 'test-key', GEMINI_FALLBACK_MODEL: 'gemini-2.5-flash-lite' }),
            { async getObjectBuffer() { return { buffer: Buffer.from('risky'), contentType: 'image/jpeg' }; } },
            { status: () => 'ready', async classify() { return { sensitive: true }; } },
            {
                async notifyPostRejected() { },
                async emitPostModerated(authorId, payload) { eventsRisky.push({ authorId, payload }); },
            },
        );
        serviceRisky.delay = async () => { };
        await serviceRisky.analyzePost('post_503_risky');

        assert.equal(mockRisky.postUpdates[0].data.moderationStatus, 'PENDING');
        assert.ok(mockRisky.postUpdates[0].data.moderationReason.length > 0);
        assert.equal(mockRisky.mediaUpdates.length, 1);
        assert.equal(eventsRisky[0].payload.moderationStatus, 'PENDING');
    } finally {
        global.fetch = originalFetch;
    }
}

async function testModerationPolicyThresholdsAndPrompt() {
    // 1. nsfwScore >= 0.85 forces APPROVED -> REJECTED + sensitive + default reason
    const forcedReject = enforceModerationPolicy({
        status: 'APPROVED',
        nsfwScore: 0.88,
        violenceScore: 0.05,
        sensitive: false,
        reason: null,
    });
    assert.equal(forcedReject.status, 'REJECTED');
    assert.equal(forcedReject.sensitive, true);
    assert.ok(forcedReject.reason && forcedReject.reason.length > 0);

    // 2. violenceScore = 0.65 upgrades APPROVED -> PENDING + sensitive + default reason
    const forcedPending = enforceModerationPolicy({
        status: 'APPROVED',
        nsfwScore: 0.05,
        violenceScore: 0.65,
        sensitive: false,
        reason: null,
    });
    assert.equal(forcedPending.status, 'PENDING');
    assert.equal(forcedPending.sensitive, true);
    assert.ok(forcedPending.reason && forcedPending.reason.length > 0);

    // 3. Clean scores stay APPROVED + sensitive = false
    const clean = enforceModerationPolicy({
        status: 'APPROVED',
        nsfwScore: 0.05,
        violenceScore: 0.02,
        sensitive: false,
        reason: null,
    });
    assert.equal(clean.status, 'APPROVED');
    assert.equal(clean.sensitive, false);
    assert.equal(clean.reason, null);

    // 4. Gemini prompt includes boundary section distinguishing legitimate job/sale vs OTP/deposit scams
    const promptSection = buildModerationPolicyPromptSection();
    assert.ok(promptSection.includes('Tin tuyển dụng minh bạch'));
    assert.ok(promptSection.includes('pass đồ cá nhân'));
    assert.ok(promptSection.includes('đòi chuyển tiền cọc'));
    assert.ok(promptSection.includes('mã OTP'));
    assert.ok(promptSection.includes('CHILD_SAFETY'));

    const postFixture = {
        id: 'post_policy_prompt',
        authorId: 'author_1',
        content: 'Tuyển nhân viên phục vụ quán cà phê, lương 30k/h, không yêu cầu đặt cọc',
        deletedAt: null,
        moderationStatus: 'PENDING',
        moderationReason: null,
        category: null,
        media: [],
    };
    const mock = createPrismaMock(postFixture);
    let capturedPrompt = '';
    const originalFetch = global.fetch;
    global.fetch = async (url, init) => {
        if (url.includes(':generateContent')) {
            const body = JSON.parse(init.body);
            capturedPrompt = body.contents[0].parts[0].text;
            return {
                ok: true,
                status: 200,
                async json() {
                    return {
                        candidates: [{
                            content: {
                                parts: [{
                                    text: JSON.stringify({
                                        moderation: { status: 'APPROVED', nsfwScore: 0.01, violenceScore: 0, sensitive: false, reason: null },
                                        classification: { primaryCategory: 'KINH_DOANH_TAI_CHINH', autoTags: ['tuyen-dung'], visualSummary: 'Tin tuyển dụng minh bạch.' },
                                    }),
                                }],
                            },
                        }],
                    };
                },
            };
        }
        return { ok: true, status: 200, async json() { return { embedding: { values: new Array(768).fill(0.01) } }; } };
    };

    try {
        const service = new ContentIntelligenceService(
            mock.prisma,
            createMockConfig({ GEMINI_API_KEY: 'test-key' }),
            { async getObjectBuffer() { return null; } },
            { status: () => 'unavailable', async classify() { return { sensitive: false }; } },
        );
        await service.analyzePost('post_policy_prompt');
        assert.ok(capturedPrompt.includes('Tin tuyển dụng minh bạch'));
        assert.ok(capturedPrompt.includes('đòi chuyển tiền cọc'));
        assert.ok(capturedPrompt.includes('mã OTP'));
        assert.deepEqual(mock.postUpdates[0].data, {
            category: 'KINH_DOANH_TAI_CHINH',
            moderationStatus: 'APPROVED',
        });
    } finally {
        global.fetch = originalFetch;
    }
}

function createEditablePostHarness(initialPost) {
    let state = { ...initialPost, media: [...(initialPost.media ?? [])] };
    const txUpdates = [];
    const scheduled = [];

    const prisma = {
        block: { async findMany() { return []; } },
        post: {
            async findUnique() {
                return { ...state, media: [...state.media] };
            },
            async findFirst() {
                return {
                    ...state,
                    author: {
                        id: state.authorId,
                        username: 'author_1',
                        displayName: 'Author One',
                        avatarUrl: null,
                        mutedBy: [],
                    },
                    media: [...state.media],
                    _count: { likes: 0, comments: 0, reposts: 0 },
                    likes: [],
                    saves: [],
                    reposts: [],
                };
            },
            async updateMany({ data }) {
                txUpdates.push(data);
                state = { ...state, ...data };
                return { count: 1 };
            },
        },
        postMedia: {
            async deleteMany() { return { count: 0 }; },
            async createMany() { return { count: 0 }; },
        },
        async $transaction(fn) {
            return fn(prisma);
        },
    };

    const postsService = new PostsService(
        prisma,
        { async removeByUrls() { } },
        {},
        { async classify() { return { sensitive: false }; } },
        {
            isPreModerationPendingEnabled: () => true,
            schedulePostAnalysis: (postId, options) => {
                scheduled.push({ postId, options });
            },
        },
        {},
    );

    return {
        getState: () => state,
        txUpdates,
        scheduled,
        postsService,
    };
}

async function testEditReModerationScenarios() {
    const originalFetch = global.fetch;

    try {
        // 3. REJECTED post edited to clean text -> reset PENDING/null -> AI re-approves to APPROVED
        const rejectedHarness = createEditablePostHarness({
            id: 'post_rej_edit',
            authorId: 'author_1',
            content: 'Nội dung cũ vi phạm',
            privacy: 'PUBLIC',
            category: 'TIN_TUC_XA_HOI',
            moderationStatus: 'REJECTED',
            moderationReason: 'Lừa đảo tiền cọc',
            deletedAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
            media: [],
        });

        const editCleanRes = await rejectedHarness.postsService.update(
            'post_rej_edit',
            'author_1',
            { content: 'Nội dung mới lành mạnh' },
            [],
        );
        assert.equal(editCleanRes.data.moderationStatus, 'PENDING');
        assert.equal(editCleanRes.data.moderationReason, null);
        assert.deepEqual(rejectedHarness.scheduled, [
            { postId: 'post_rej_edit', options: { isReanalysis: true } },
        ]);

        const mockClean = createPrismaMock(rejectedHarness.getState());
        const cleanEvents = [];
        global.fetch = async (url) => {
            if (url.includes(':generateContent')) {
                return {
                    ok: true,
                    status: 200,
                    async json() {
                        return {
                            candidates: [{
                                content: {
                                    parts: [{
                                        text: JSON.stringify({
                                            moderation: { status: 'APPROVED', nsfwScore: 0.01, violenceScore: 0, sensitive: false, reason: null },
                                            classification: { primaryCategory: 'DOI_SONG_VLOG', autoTags: ['doi-song'], visualSummary: 'Sạch.' },
                                        }),
                                    }],
                                },
                            }],
                        };
                    },
                };
            }
            return { ok: true, status: 200, async json() { return { embedding: { values: new Array(768).fill(0.02) } }; } };
        };
        const ciClean = new ContentIntelligenceService(
            mockClean.prisma,
            createMockConfig({ GEMINI_API_KEY: 'test-key' }),
            { async getObjectBuffer() { return null; } },
            { status: () => 'unavailable', async classify() { return { sensitive: false }; } },
            {
                async notifyPostRejected() { throw new Error('must not notify reject'); },
                async emitPostModerated(authorId, payload) { cleanEvents.push({ authorId, payload }); },
            },
        );
        await ciClean.analyzePost('post_rej_edit', { isReanalysis: true });
        assert.equal(mockClean.postUpdates[0].data.moderationStatus, 'APPROVED');
        assert.equal(cleanEvents[0].payload.moderationStatus, 'APPROVED');

        // 4. APPROVED post edited to violating text -> reset PENDING -> AI rejects (anti-edit-bypass)
        const approvedHarness = createEditablePostHarness({
            id: 'post_bypass_edit',
            authorId: 'author_1',
            content: 'Bài viết ban đầu sạch',
            privacy: 'PUBLIC',
            category: 'DOI_SONG_VLOG',
            moderationStatus: 'APPROVED',
            moderationReason: null,
            deletedAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
            media: [],
        });

        const editBadRes = await approvedHarness.postsService.update(
            'post_bypass_edit',
            'author_1',
            { content: 'Chuyển khoản cọc 500k gửi mã OTP ngay' },
            [],
        );
        assert.equal(editBadRes.data.moderationStatus, 'PENDING');
        assert.equal(editBadRes.data.moderationReason, null);
        assert.equal(approvedHarness.scheduled.length, 1);

        const mockBad = createPrismaMock(approvedHarness.getState());
        const rejectNotifications = [];
        global.fetch = async (url) => {
            if (url.includes(':generateContent')) {
                return {
                    ok: true,
                    status: 200,
                    async json() {
                        return {
                            candidates: [{
                                content: {
                                    parts: [{
                                        text: JSON.stringify({
                                            moderation: { status: 'REJECTED', nsfwScore: 0.01, violenceScore: 0, sensitive: false, reason: 'Lừa đảo đòi cọc và mã OTP' },
                                            classification: { primaryCategory: 'TIN_TUC_XA_HOI', autoTags: ['canh-bao'], visualSummary: 'Lừa đảo.' },
                                        }),
                                    }],
                                },
                            }],
                        };
                    },
                };
            }
            return { ok: true, status: 200, async json() { return { embedding: { values: new Array(768).fill(0.03) } }; } };
        };
        const ciBad = new ContentIntelligenceService(
            mockBad.prisma,
            createMockConfig({ GEMINI_API_KEY: 'test-key' }),
            { async getObjectBuffer() { return null; } },
            { status: () => 'unavailable', async classify() { return { sensitive: false }; } },
            {
                async notifyPostRejected(authorId, postId, reason) {
                    rejectNotifications.push({ authorId, postId, reason });
                },
                async emitPostModerated() { },
            },
        );
        await ciBad.analyzePost('post_bypass_edit', { isReanalysis: true });
        assert.equal(mockBad.postUpdates[0].data.moderationStatus, 'REJECTED');
        assert.equal(mockBad.postUpdates[0].data.moderationReason, 'Lừa đảo đòi cọc và mã OTP');
        assert.equal(rejectNotifications.length, 1);

        // 5. Privacy-only edit -> keep moderationStatus & moderationReason, do NOT re-run AI
        const privacyHarness = createEditablePostHarness({
            id: 'post_privacy_only',
            authorId: 'author_1',
            content: 'Không đổi nội dung',
            privacy: 'PUBLIC',
            category: 'AM_THUC',
            moderationStatus: 'REJECTED',
            moderationReason: 'Giữ nguyên lý do cũ',
            deletedAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
            media: [],
        });

        const privacyRes = await privacyHarness.postsService.update(
            'post_privacy_only',
            'author_1',
            { content: '  Không đổi nội dung  ', privacy: 'PRIVATE' },
            [],
        );
        assert.equal(privacyRes.data.moderationStatus, 'REJECTED');
        assert.equal(privacyRes.data.moderationReason, 'Giữ nguyên lý do cũ');
        assert.equal(privacyHarness.scheduled.length, 0);
        assert.equal(privacyHarness.txUpdates[0].moderationStatus, undefined);
    } finally {
        global.fetch = originalFetch;
    }
}

async function testReanalysisResyncsPostTagsAndUpsertsEmbedding() {
    let fixture = {
        id: 'post_resync',
        authorId: 'author_1',
        content: 'Bữa sáng #pho-bo #ha-noi',
        deletedAt: null,
        moderationStatus: 'PENDING',
        moderationReason: null,
        category: null,
        media: [],
    };
    const mock = createPrismaMock(fixture);
    const originalFetch = global.fetch;

    let round = 1;
    global.fetch = async (url) => {
        if (url.includes(':generateContent')) {
            return {
                ok: true,
                status: 200,
                async json() {
                    return {
                        candidates: [{
                            content: {
                                parts: [{
                                    text: JSON.stringify({
                                        moderation: { status: 'APPROVED', nsfwScore: 0.01, violenceScore: 0, sensitive: false, reason: null },
                                        classification: {
                                            primaryCategory: round === 1 ? 'AM_THUC' : 'CONG_NGHE',
                                            autoTags: round === 1 ? ['mon-viet'] : ['laptop', 'ban-phim'],
                                            visualSummary: round === 1 ? 'Phở bò.' : 'Góc làm việc.',
                                        },
                                    }),
                                }],
                            },
                        }],
                    };
                },
            };
        }
        return {
            ok: true,
            status: 200,
            async json() {
                return { embedding: { values: new Array(768).fill(round === 1 ? 0.01 : 0.05) } };
            },
        };
    };

    try {
        const service = new ContentIntelligenceService(
            mock.prisma,
            createMockConfig({ GEMINI_API_KEY: 'test-key' }),
            { async getObjectBuffer() { return null; } },
            { status: () => 'unavailable', async classify() { return { sensitive: false }; } },
        );

        await service.analyzePost('post_resync');
        assert.equal(mock.tagStore.get('pho-bo').postCount, 1);
        assert.equal(mock.tagStore.get('ha-noi').postCount, 1);
        assert.equal(mock.tagStore.get('mon-viet').postCount, 1);
        assert.equal(mock.postTagPairs.size, 3);
        assert.equal(mock.executeRawCalls.length, 1);

        // Edit caption to completely different topic and re-analyze
        round = 2;
        fixture.content = 'Góc máy mới #setup';
        await service.analyzePost('post_resync', { isReanalysis: true });

        // Stale tags removed from PostTag and decremented on Tag.postCount
        assert.equal(mock.tagStore.get('pho-bo').postCount, 0);
        assert.equal(mock.tagStore.get('ha-noi').postCount, 0);
        assert.equal(mock.tagStore.get('mon-viet').postCount, 0);
        assert.equal(mock.tagStore.get('setup').postCount, 1);
        assert.equal(mock.tagStore.get('laptop').postCount, 1);
        assert.equal(mock.tagStore.get('ban-phim').postCount, 1);
        assert.equal(mock.postTagPairs.size, 3);

        // Embedding overwritten via ON CONFLICT ("postId") DO UPDATE
        assert.equal(mock.executeRawCalls.length, 2);
        assert.ok(mock.executeRawCalls[1].sql.includes('ON CONFLICT ("postId")'));
        assert.ok(mock.executeRawCalls[1].sql.includes('DO UPDATE'));
    } finally {
        global.fetch = originalFetch;
    }
}

(async () => {
    await testCoreCategoriesAndHashtags();
    await testGeminiSuccessAndIdempotentTagCount();
    await testGeminiViolationDowngradesStatusAndFlagsSensitive();
    await testFallbacksMissingKeyAndBadEmbedding();
    await testHttp400WithImageRetriesTextOnlyAndRunsOnnxFallback();
    await testAutoTagsUpgradeFromVlogAndInvalidCategory();
    await testVideoThumbnailAttachedToGemini();
    await testRetryHttp503AndFallbackModel();
    await testReportThresholdAdminVisibilityAndReels();
    await testBatch1APreModerationPendingAndReasonVisibility();
    await testBatch1AGeminiApprovedFromPending();
    await testBatch1AGeminiRejectedNotifiesAuthor();
    await testBatch1AGemini503FallbackAntiStuck();
    await testModerationPolicyThresholdsAndPrompt();
    await testEditReModerationScenarios();
    await testReanalysisResyncsPostTagsAndUpsertsEmbedding();
    console.log('ALL PHASE 2 TESTS PASSED');
})();
