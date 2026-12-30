'use strict';

const assert = require('node:assert/strict');

const {
    CORE_CATEGORIES,
    CORE_CATEGORY_DESCRIPTIONS,
    isCoreCategory,
    normalizeCoreCategory,
} = require('../dist/src/modules/moderation/core-categories');
const {
    ContentIntelligenceService,
    extractManualHashtags,
    normalizeTagSlug,
} = require('../dist/src/modules/moderation/content-intelligence.service');
const { ReportsService } = require('../dist/src/modules/reports/reports.service');
const { AdminService } = require('../dist/src/modules/admin/admin.service');
const { visiblePostWhere } = require('../dist/src/modules/posts/post-view');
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
                let count = 0;
                for (const tag of tagStore.values()) {
                    if (ids.includes(tag.id)) {
                        tag.postCount += data.postCount.increment;
                        count += 1;
                    }
                }
                return { count };
            },
        },
        postTag: {
            async findMany({ where }) {
                const res = [];
                for (const tagId of where.tagId.in) {
                    if (postTagPairs.has(`${where.postId}:${tagId}`)) {
                        res.push({ tagId });
                    }
                }
                return res;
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
                                                        nsfwScore: 0.91,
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
        assert.deepEqual(mock.postUpdates[0].data, { category: 'AM_THUC' });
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
        data: { moderationStatus: 'APPROVED' },
    });

    await adminService.resolveReport('admin_1', 'rep_1', 'REMOVE_CONTENT', 'Policy violation');
    assert.equal(adminPostUpdates[1].where.id, 'p1');
    assert.equal(adminPostUpdates[1].data.moderationStatus, 'REJECTED');
    assert.ok(adminPostUpdates[1].data.deletedAt instanceof Date);

    // 3. visiblePostWhere: non-author branches filter moderationStatus !== REJECTED, author branch intact
    const where = visiblePostWhere('viewer_1', ['blocked_1']);
    assert.equal(where.OR[0].privacy, 'PUBLIC');
    assert.deepEqual(where.OR[0].moderationStatus, { not: 'REJECTED' });
    assert.deepEqual(where.OR[1], { authorId: 'viewer_1' });
    assert.equal(where.OR[2].privacy, 'FRIENDS');
    assert.deepEqual(where.OR[2].moderationStatus, { not: 'REJECTED' });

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
    console.log('ALL PHASE 2 TESTS PASSED');
})();
