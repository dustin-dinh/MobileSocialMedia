import { BadRequestException, Injectable } from '@nestjs/common';
import { v4 as uuidv4 } from 'uuid';

import { PrismaService } from '../../prisma/prisma.service';
import {
    blockedUserIds,
    mutedUserIds,
    postSelect,
    toPostDto,
    visiblePostWhere,
} from '../posts/post-view';
import { StorageService } from '../storage/storage.service';
import {
    InteractionAction,
    UserProfileTrackerService,
} from '../personalization/user-profile-tracker.service';
import { InteractionEventDto } from './dto/interactions.dto';
import { UploadUrlDto } from './dto/upload-url.dto';

const TRACKABLE_REEL_EVENTS = new Set<InteractionAction>([
    'COMPLETE',
    'REPLAY',
    'SKIP',
    'NOT_INTERESTED',
    'LIKE',
    'SAVE',
]);

// Giới hạn tệp tải lên; phía mobile kiểm tra cùng con số trước khi tải.
export const UPLOAD_LIMITS = {
    video: {
        maxBytes: 30 * 1024 * 1024,
        types: { 'video/mp4': 'mp4', 'video/quicktime': 'mov' } as Record<string, string>,
    },
    // Ảnh của tin 24 giờ.
    image: {
        maxBytes: 10 * 1024 * 1024,
        types: {
            'image/jpeg': 'jpg',
            'image/png': 'png',
            'image/webp': 'webp',
        } as Record<string, string>,
    },
    thumbnail: {
        maxBytes: 2 * 1024 * 1024,
        types: {
            'image/jpeg': 'jpg',
            'image/png': 'png',
            'image/webp': 'webp',
        } as Record<string, string>,
    },
};

const CANDIDATE_POOL = 200;
const SEEN_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const SEEN_EVENTS = ['VIEW', 'COMPLETE', 'SKIP'];

@Injectable()
export class ReelsService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly storageService: StorageService,
        private readonly userProfileTracker: UserProfileTrackerService,
    ) { }

    async createUploadUrl(userId: string, dto: UploadUrlDto, requestHost: string) {
        const limit = UPLOAD_LIMITS[dto.kind];
        const extension = limit.types[dto.mimeType];

        if (!extension) {
            throw new BadRequestException(
                `Unsupported ${dto.kind} type: ${dto.mimeType}`,
            );
        }

        if (dto.sizeBytes > limit.maxBytes) {
            throw new BadRequestException(
                `File is too large: maximum ${limit.maxBytes / (1024 * 1024)} MB`,
            );
        }

        // Thư mục theo người dùng: khi tạo bài chỉ nhận khóa nằm trong thư mục của chính họ.
        const storageKey = `posts/${userId}/${uuidv4()}.${extension}`;

        return {
            data: {
                storageKey,
                uploadUrl: await this.storageService.createUploadUrl(
                    storageKey,
                    dto.mimeType,
                    requestHost,
                ),
                method: 'PUT',
                headers: { 'Content-Type': dto.mimeType },
            },
        };
    }

    // Xếp hạng bản đầu: mới + nhiều tương tác + người mình theo dõi; video đã xem chìm xuống cuối.
    // shortcut: chấm điểm trong bộ nhớ trên 200 video mới nhất, thay bằng bộ gợi ý theo sở thích khi có đủ dữ liệu xem.
    async getFeed(userId: string, limit: number, exclude: string[]) {
        const [blocked, muted] = await Promise.all([
            blockedUserIds(this.prisma, userId),
            mutedUserIds(this.prisma, userId),
        ]);

        const [candidates, seenRows] = await Promise.all([
            this.prisma.post.findMany({
                where: {
                    // Chặn và tắt tiếng gộp chung: bài của cả hai nhóm đều không vào Reels.
                    ...visiblePostWhere(userId, [...blocked, ...muted]),
                    reelEligible: true,
                    moderationStatus: 'APPROVED',
                    hiddenBy: { none: { userId } },
                    ...(exclude.length ? { id: { notIn: exclude } } : {}),
                },
                orderBy: { createdAt: 'desc' },
                take: CANDIDATE_POOL,
                select: postSelect(userId),
            }),
            this.prisma.contentInteraction.findMany({
                where: {
                    userId,
                    eventType: { in: SEEN_EVENTS },
                    createdAt: { gte: new Date(Date.now() - SEEN_WINDOW_MS) },
                },
                distinct: ['postId'],
                select: { postId: true },
            }),
        ]);

        const followed = await this.prisma.follow.findMany({
            where: {
                followerId: userId,
                followingId: { in: candidates.map((post) => post.author.id) },
            },
            select: { followingId: true },
        });

        const seen = new Set(seenRows.map((row) => row.postId));
        const following = new Set(followed.map((row) => row.followingId));
        const now = Date.now();

        const ranked = candidates
            .map((post) => {
                const ageHours = (now - post.createdAt.getTime()) / 3_600_000;
                const engagement = Math.log1p(
                    post._count.likes +
                    2 * post._count.comments +
                    3 * post._count.reposts,
                );
                const isFollowing = following.has(post.author.id);

                return {
                    post,
                    engagement,
                    isFollowing,
                    score:
                        2 / (1 + ageHours / 24) +
                        engagement +
                        (isFollowing ? 1.5 : 0) -
                        (seen.has(post.id) ? 100 : 0),
                };
            })
            .sort((a, b) => b.score - a.score)
            .slice(0, limit);

        return {
            data: ranked.map(({ post, engagement, isFollowing }) => ({
                ...toPostDto(post),
                reason: isFollowing
                    ? { code: 'FOLLOWING', text: 'Bạn đang theo dõi người đăng' }
                    : engagement >= 1.5
                        ? { code: 'TRENDING', text: 'Đang được nhiều người quan tâm' }
                        : { code: 'FRESH', text: 'Video mới đăng' },
            })),
            meta: { requestId: uuidv4() },
        };
    }

    async recordInteractions(userId: string, events: InteractionEventDto[]) {
        if (events.length === 0) {
            return;
        }

        // Bỏ qua sự kiện của bài không còn tồn tại hoặc người gửi không được xem, thay vì làm hỏng cả lô.
        const existing = await this.prisma.post.findMany({
            where: {
                id: { in: [...new Set(events.map((event) => event.postId))] },
                ...visiblePostWhere(userId, await blockedUserIds(this.prisma, userId)),
            },
            select: { id: true },
        });
        const existingIds = new Set(existing.map((post) => post.id));

        const seenEventIds = new Set<string>();
        const validEvents: InteractionEventDto[] = [];
        for (const event of events) {
            if (!existingIds.has(event.postId) || seenEventIds.has(event.eventId)) {
                continue;
            }
            seenEventIds.add(event.eventId);
            validEvents.push(event);
        }

        if (validEvents.length === 0) {
            return;
        }

        // Chỉ kích hoạt tracker cho các eventId thực sự mới chèn, tránh cộng điểm lặp khi client gửi lại.
        const existingInteractions = await this.prisma.contentInteraction.findMany({
            where: { id: { in: validEvents.map((event) => event.eventId) } },
            select: { id: true },
        });
        const alreadyStoredIds = new Set(existingInteractions.map((row) => row.id));
        const freshEvents = validEvents.filter(
            (event) => !alreadyStoredIds.has(event.eventId),
        );

        if (freshEvents.length === 0) {
            return;
        }

        const created = await this.prisma.contentInteraction.createMany({
            data: freshEvents.map((event) => ({
                id: event.eventId,
                userId,
                postId: event.postId,
                mediaId: event.mediaId ?? null,
                eventType: event.eventType,
                watchMs: event.watchMs ?? null,
                durationMs: event.durationMs ?? null,
                surface: event.surface,
                requestId: event.requestId ?? null,
                position: event.position ?? null,
                ...(event.createdAt
                    ? { createdAt: new Date(event.createdAt) }
                    : {}),
            })),
            // Thiết bị gửi lại lô cũ khi mất mạng: cùng eventId thì không ghi lần hai.
            skipDuplicates: true,
        });

        if (created.count > 0) {
            for (const event of freshEvents) {
                if (TRACKABLE_REEL_EVENTS.has(event.eventType as InteractionAction)) {
                    this.userProfileTracker.scheduleTrack(
                        userId,
                        event.postId,
                        event.eventType as InteractionAction,
                    );
                }
            }
        }
    }
}
