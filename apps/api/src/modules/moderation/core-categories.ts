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

const CORE_CATEGORY_SET = new Set<string>(CORE_CATEGORIES);

export function isCoreCategory(value: unknown): value is CoreCategory {
    return typeof value === 'string' && CORE_CATEGORY_SET.has(value);
}

export function normalizeCoreCategory(value: unknown): CoreCategory | null {
    if (typeof value !== 'string') {
        return null;
    }

    const normalized = value.trim().toUpperCase();
    return CORE_CATEGORY_SET.has(normalized) ? (normalized as CoreCategory) : null;
}
