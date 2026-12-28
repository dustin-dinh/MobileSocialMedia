import { normalizeVietnamese } from './text-safety';

export const CORE_CATEGORIES = [
    'AM_THUC',
    'DU_LICH',
    'THE_THAO',
    'AM_NHAC_VU_DAO',
    'HAI_HUOC',
    'CONG_NGHE',
    'GAME',
    'THOI_TRANG_LAM_DEP',
    'DOI_SONG_VLOG',
    'THU_CUNG',
    'PHIM_ANH_ANIME',
    'XE_CO',
    'NGHE_THUAT_NHIEP_ANH',
    'KINH_DOANH_TAI_CHINH',
    'TIN_TUC_XA_HOI',
] as const;

export type CoreCategory = (typeof CORE_CATEGORIES)[number];

export const CORE_CATEGORY_DESCRIPTIONS: Record<CoreCategory, string> = {
    AM_THUC: 'Món ăn, nấu nướng, review quán ăn, đồ uống, cà phê, trà sữa, bánh ngọt, ăn vặt',
    DU_LICH: 'Du lịch, địa điểm tham quan, phượt, cảnh đẹp, khách sạn, homestay, check-in, khám phá vùng đất mới',
    THE_THAO: 'Bóng đá, bóng rổ, cầu lông, chạy bộ, gym, fitness, võ thuật, bơi lội, thể dục thể thao',
    AM_NHAC_VU_DAO: 'Ca hát, nhạc cụ, hòa nhạc, MV, cover nhạc, rap, DJ, nhảy múa, vũ đạo, dance challenge',
    HAI_HUOC: 'Meme, ảnh chế, hài hước, troll, tiểu phẩm vui, truyện cười, tình huống lầy lội, giải trí gây cười',
    CONG_NGHE: 'Điện thoại, máy tính, laptop, AI, phần mềm, lập trình, gadget, review thiết bị công nghệ, khoa học kỹ thuật',
    GAME: 'Chơi game, esports, stream game, hướng dẫn/mẹo chơi game, PC/console/mobile gaming, highlights trận đấu',
    THOI_TRANG_LAM_DEP: 'Phối đồ, outfit, streetwear, trang điểm, skincare, làm tóc, nước hoa, chăm sóc da, phụ kiện thời trang',
    DOI_SONG_VLOG: 'Nhật ký sinh hoạt đời thường chung chung không khớp 14 danh mục cụ thể còn lại (chỉ dùng làm phương án cuối cùng)',
    THU_CUNG: 'Chó, mèo, chim, cá cảnh, động vật đáng yêu, chăm sóc và huấn luyện thú cưng',
    PHIM_ANH_ANIME: 'Phim điện ảnh, phim bộ, review phim, trailer, anime, manga, truyện tranh, hoạt hình, cosplay nhân vật',
    XE_CO: 'Ô tô, xe máy, mô tô, xe điện, độ xe, review xe, lái xe, kỹ thuật sửa chữa và bảo dưỡng phương tiện',
    NGHE_THUAT_NHIEP_ANH: 'Vẽ tranh, hội họa, thiết kế đồ họa, điêu khắc, thủ công mỹ nghệ, chụp ảnh, nhiếp ảnh, chỉnh màu ảnh',
    KINH_DOANH_TAI_CHINH: 'Kinh doanh, khởi nghiệp, bán hàng, đầu tư, chứng khoán, bất động sản, tiết kiệm, tài chính cá nhân, marketing',
    TIN_TUC_XA_HOI: 'Thời sự, tin nóng, sự kiện xã hội, giao thông, thời tiết, cộng đồng, đời sống xã hội đáng chú ý',
};

const CORE_CATEGORY_SET = new Set<string>(CORE_CATEGORIES);

const CORE_CATEGORY_ALIASES: Record<string, CoreCategory> = {
    AM_NHAC: 'AM_NHAC_VU_DAO',
    VU_DAO: 'AM_NHAC_VU_DAO',
    THOI_TRANG: 'THOI_TRANG_LAM_DEP',
    LAM_DEP: 'THOI_TRANG_LAM_DEP',
    PHIM_ANH: 'PHIM_ANH_ANIME',
    ANIME: 'PHIM_ANH_ANIME',
    NGHE_THUAT: 'NGHE_THUAT_NHIEP_ANH',
    NHIEP_ANH: 'NGHE_THUAT_NHIEP_ANH',
    KINH_DOANH: 'KINH_DOANH_TAI_CHINH',
    TAI_CHINH: 'KINH_DOANH_TAI_CHINH',
    TIN_TUC: 'TIN_TUC_XA_HOI',
    XA_HOI: 'TIN_TUC_XA_HOI',
    DOI_SONG: 'DOI_SONG_VLOG',
    VLOG: 'DOI_SONG_VLOG',
};

export function isCoreCategory(value: unknown): value is CoreCategory {
    return typeof value === 'string' && CORE_CATEGORY_SET.has(value);
}

export function normalizeCoreCategory(value: unknown): CoreCategory | null {
    if (typeof value !== 'string') {
        return null;
    }

    const normalized = normalizeVietnamese(value)
        .trim()
        .replace(/[\s-]+/g, '_')
        .replace(/[^a-z0-9_]+/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_+|_+$/g, '')
        .toUpperCase();

    if (!normalized) {
        return null;
    }

    if (CORE_CATEGORY_SET.has(normalized)) {
        return normalized as CoreCategory;
    }

    return CORE_CATEGORY_ALIASES[normalized] ?? null;
}
