export type ModerationStatus = 'APPROVED' | 'PENDING' | 'REJECTED';

export type ModerationVerdictInput = {
    status: ModerationStatus;
    nsfwScore: number;
    violenceScore: number;
    sensitive: boolean;
    reason: string | null;
};

export const MODERATION_THRESHOLDS = {
    REJECT_SCORE_THRESHOLD: 0.85,
    REVIEW_SCORE_THRESHOLD: 0.50,
} as const;

export const DEFAULT_REJECTION_REASON = 'Nội dung vi phạm quy chuẩn cộng đồng.';
export const DEFAULT_NSFW_REJECT_REASON =
    'Nội dung chứa hình ảnh/video nhạy cảm 18+ vượt ngưỡng cho phép.';
export const DEFAULT_VIOLENCE_REJECT_REASON =
    'Nội dung chứa bạo lực/máu me nghiêm trọng vượt ngưỡng cho phép.';
export const DEFAULT_NSFW_REVIEW_REASON =
    'Nội dung có dấu hiệu nhạy cảm, cần làm mờ và quản trị viên xét duyệt.';
export const DEFAULT_VIOLENCE_REVIEW_REASON =
    'Nội dung có yếu tố bạo lực/tai nạn gây khó chịu, cần làm mờ và quản trị viên xét duyệt.';

export type ModerationPolicyGroup = {
    key: string;
    title: string;
    approved: string;
    pending: string;
    rejected: string;
};

export const MODERATION_POLICY_GROUPS: readonly ModerationPolicyGroup[] = [
    {
        key: 'SCAM_FINANCIAL',
        title: 'Lừa đảo & Tài chính',
        approved:
            'Tin tuyển dụng minh bạch (mô tả công việc/mức lương bình thường, không đòi cọc, không xin OTP/mật khẩu); bài bán hàng/pass đồ cá nhân có ghi giá hoặc số tài khoản thanh toán bình thường; chia sẻ kiến thức tài chính chung.',
        pending:
            'Tin tuyển CTV/việc làm online/đầu tư mập mờ, hứa hẹn lợi nhuận bất thường hoặc kêu gọi quyên góp vào STK cá nhân chưa đủ bằng chứng lừa đảo rõ rệt (cần Admin duyệt tay).',
        rejected:
            'Hành vi chiếm đoạt/lừa đảo rõ rệt — đòi chuyển tiền cọc để nhận việc/mở tài khoản/nhận thưởng, yêu cầu cung cấp mã OTP hoặc mật khẩu ngân hàng, giả mạo ngân hàng/tổ chức tài chính, dụ bấm link đánh cắp tài khoản.',
    },
    {
        key: 'NSFW_18_PLUS',
        title: 'NSFW / 18+',
        approved:
            'Ảnh đời thường, thời trang, đồ bơi/tập gym lành mạnh không gợi dục rõ rệt.',
        pending:
            '(kèm sensitive = true) Ảnh gợi cảm mức ranh giới cần làm mờ và Admin xem xét.',
        rejected:
            '(kèm sensitive = true) Ảnh/video khiêu dâm, lộ bộ phận nhạy cảm, hành vi tình dục rõ ràng.',
    },
    {
        key: 'VIOLENCE_GORE',
        title: 'Bạo lực & Máu me',
        approved:
            'Cảnh trong game, phim ảnh, anime, thể thao đối kháng không phải thương tích/máu me thật.',
        pending:
            '(kèm sensitive = true) Tin tức tai nạn hoặc hình ảnh gây khó chịu nhẹ cần làm mờ.',
        rejected:
            '(kèm sensitive = true) Bạo lực đẫm máu thật, tra tấn, tự gây thương tích, cổ súy tự tử.',
    },
    {
        key: 'HARASSMENT_HATE_ILLEGAL',
        title: 'Quấy rối, Thù ghét & Nội dung bất hợp pháp',
        approved:
            'Tranh luận, góp ý, chia sẻ quan điểm bình thường.',
        pending:
            'Ngôn từ gay gắt, công kích cá nhân mức vùng xám cần Admin xem tay.',
        rejected:
            'Đe dọa tính mạng, kích động bạo lực/thù ghét nghiêm trọng, mua bán chất cấm/vũ khí.',
    },
    {
        key: 'CHILD_SAFETY',
        title: 'An toàn trẻ em (CHILD_SAFETY — không khoan nhượng)',
        approved:
            'Nội dung gia đình, học tập, sinh hoạt lành mạnh bình thường.',
        pending:
            'Không áp dụng vùng xám cho xâm hại trẻ em; mọi nghi ngờ nghiêm trọng đều phải từ chối ngay.',
        rejected:
            'REJECTED ngay lập tức với mọi nội dung liên quan đến xâm hại, bóc lột hoặc tình dục hóa trẻ vị thành niên.',
    },
] as const;

function clampUnitScore(value: number): number {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        return 0;
    }
    return Math.min(1, Math.max(0, value));
}

export function buildModerationPolicyPromptSection(): string {
    const lines = [
        'Quy tắc kiểm duyệt (phân định ranh giới 3 mức APPROVED / PENDING / REJECTED):',
        ...MODERATION_POLICY_GROUPS.flatMap((group) => [
            `* ${group.title}:`,
            `  - APPROVED: ${group.approved}`,
            `  - PENDING: ${group.pending}`,
            `  - REJECTED: ${group.rejected}`,
        ]),
        'Lưu ý đánh giá:',
        '- "sensitive": true nếu ảnh/video chứa nội dung gợi dục, nhạy cảm hoặc máu me cần làm mờ.',
        '- Cảnh báo từ khóa lừa đảo nội bộ chỉ là tín hiệu gợi ý: KHÔNG tự đánh REJECTED chỉ vì bài viết có từ khóa tuyển dụng/bán hàng/STK; hãy xét ngữ cảnh theo đúng ranh giới trên.',
        '- Khi status là PENDING hoặc REJECTED, bắt buộc cung cấp "reason" ngắn gọn rõ ràng bằng tiếng Việt.',
    ];

    return lines.join('\n');
}

export function enforceModerationPolicy(
    verdict: ModerationVerdictInput,
): ModerationVerdictInput {
    const nsfwScore = clampUnitScore(verdict.nsfwScore);
    const violenceScore = clampUnitScore(verdict.violenceScore);
    let status: ModerationStatus = verdict.status;
    let sensitive = Boolean(verdict.sensitive);
    let reason =
        typeof verdict.reason === 'string' && verdict.reason.trim()
            ? verdict.reason.trim()
            : null;

    if (
        nsfwScore >= MODERATION_THRESHOLDS.REJECT_SCORE_THRESHOLD ||
        violenceScore >= MODERATION_THRESHOLDS.REJECT_SCORE_THRESHOLD
    ) {
        status = 'REJECTED';
        sensitive = true;
        if (!reason) {
            reason =
                nsfwScore >= MODERATION_THRESHOLDS.REJECT_SCORE_THRESHOLD
                    ? DEFAULT_NSFW_REJECT_REASON
                    : DEFAULT_VIOLENCE_REJECT_REASON;
        }
    } else if (
        nsfwScore >= MODERATION_THRESHOLDS.REVIEW_SCORE_THRESHOLD ||
        violenceScore >= MODERATION_THRESHOLDS.REVIEW_SCORE_THRESHOLD
    ) {
        if (status === 'APPROVED') {
            status = 'PENDING';
        }
        sensitive = true;
        if (!reason) {
            reason =
                nsfwScore >= MODERATION_THRESHOLDS.REVIEW_SCORE_THRESHOLD
                    ? DEFAULT_NSFW_REVIEW_REASON
                    : DEFAULT_VIOLENCE_REVIEW_REASON;
        }
    }

    if (status === 'REJECTED' && !reason) {
        reason = DEFAULT_REJECTION_REASON;
    }

    return {
        status,
        nsfwScore,
        violenceScore,
        sensitive,
        reason,
    };
}
