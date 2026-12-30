import { BadRequestException, Injectable } from '@nestjs/common';
import { v4 as uuidv4 } from 'uuid';

import { PrismaService } from '../../prisma/prisma.service';
import { blockedUserIds, visiblePostWhere } from '../posts/post-view';
import { StorageService } from '../storage/storage.service';
import { RecommendationService } from '../personalization/recommendation.service';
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

@Injectable()
export class ReelsService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly storageService: StorageService,
        private readonly userProfileTracker: UserProfileTrackerService,
        private readonly recommendationService?: RecommendationService,
    ) { }

    private get recommender(): RecommendationService {
        return (
            this.recommendationService ?? new RecommendationService(this.prisma)
        );
    }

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

    // Phễu 4 tầng: truy xuất ngữ nghĩa pgvector + sở thích/theo dõi + khám phá -> lọc cứng -> chấm điểm đa tín hiệu -> đa dạng hóa.
    async getFeed(
        userId: string,
        limit: number,
        exclude: string[],
        isAdmin = false,
    ) {
        return this.recommender.getReelsFeed(
            userId,
            limit,
            exclude,
            undefined,
            isAdmin,
        );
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
                // Video lỗi hoặc chưa kịp tải trên thiết bị người dùng: bỏ qua trừ điểm UserInterest.
                if (
                    event.eventType === 'SKIP' &&
                    event.watchMs === 0 &&
                    event.durationMs === 0
                ) {
                    continue;
                }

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
