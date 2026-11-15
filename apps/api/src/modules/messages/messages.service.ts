import {
    BadRequestException,
    ForbiddenException,
    HttpException,
    HttpStatus,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { v4 as uuidv4 } from 'uuid';

import { PrismaService } from '../../prisma/prisma.service';
import { ImageModerationService } from '../moderation/image-moderation.service';
import { findBlockedContact, hasScamWarning } from '../moderation/text-safety';
import { NotificationsGateway } from '../notifications/notifications.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import { authorSelect, blockedUserIds } from '../posts/post-view';
import { StorageService } from '../storage/storage.service';

const MAX_MESSAGE_LENGTH = 2000;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

// Tin nhắn chờ (người lạ, ẩn danh): người mở gửi tối đa chừng này tin cho tới khi được trả lời.
const PENDING_MESSAGE_LIMIT = 3;
// Gửi ẩn danh (docs/moderation/MODERATION_PLAN.md, mục 5).
const ANONYMOUS_DAILY_LIMIT = 10;
const ANONYMOUS_MIN_ACCOUNT_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
// Tin nhắn chờ mới (hội thoại thường với người lạ) một người mở được trong 24 giờ; tài khoản dưới 7 ngày ít hơn.
const REQUEST_DAILY_LIMIT = 20;
const NEW_ACCOUNT_REQUEST_DAILY_LIMIT = 5;
const NEW_ACCOUNT_MS = 7 * DAY_MS;

// Thay cho người gửi ẩn danh trong mọi dữ liệu trả về cho người nhận (API, socket, push).
export const ANONYMOUS_USER_ID = 'anonymous';
const ANONYMOUS_PEER = {
    id: ANONYMOUS_USER_ID,
    username: 'nguoi_an_danh',
    displayName: 'Người ẩn danh',
    avatarUrl: null,
};

const messageSelect = {
    id: true,
    conversationId: true,
    senderId: true,
    content: true,
    imageUrl: true,
    sensitive: true,
    storyId: true,
    createdAt: true,
    recalledAt: true,
} as const;

const conversationSelect = {
    id: true,
    userAId: true,
    userBId: true,
    kind: true,
    status: true,
    requesterId: true,
    revealedAt: true,
    closedAt: true,
    lastMessageAt: true,
    userAReadAt: true,
    userBReadAt: true,
    userAClearedAt: true,
    userBClearedAt: true,
    userAMuted: true,
    userBMuted: true,
    userA: { select: authorSelect },
    userB: { select: authorSelect },
} as const;

type Author = { id: string; username: string; displayName: string | null; avatarUrl: string | null };

type ConversationRow = {
    id: string;
    userAId: string;
    userBId: string;
    kind: string;
    status: string;
    requesterId: string | null;
    revealedAt: Date | null;
    closedAt: Date | null;
    lastMessageAt: Date;
    userAReadAt: Date | null;
    userBReadAt: Date | null;
    userAClearedAt: Date | null;
    userBClearedAt: Date | null;
    userAMuted: boolean;
    userBMuted: boolean;
    userA: Author;
    userB: Author;
};

type MessageRow = {
    id: string;
    conversationId: string;
    senderId: string;
    content: string | null;
    imageUrl: string | null;
    sensitive: boolean;
    storyId: string | null;
    createdAt: Date;
    recalledAt: Date | null;
};

type ReactionRow = { messageId: string; userId: string; type: string };

// Chỉ số lượng theo loại, không kèm ai thả: hội thoại ẩn danh không được lộ danh tính.
function countReactions(reactions: ReactionRow[]) {
    const counts = new Map<string, number>();

    for (const { type } of reactions) {
        counts.set(type, (counts.get(type) ?? 0) + 1);
    }

    return [...counts].map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count);
}

// `code` (và `extra`) để app hiện thông báo tiếng Việt mà không phải so chuỗi.
function messageError(
    status: HttpStatus,
    code: string,
    message: string,
    extra: Record<string, unknown> = {},
): HttpException {
    return new HttpException({ statusCode: status, code, message, ...extra }, status);
}

// Bên ẩn danh của hội thoại (kể cả khi đã tiết lộ); null với hội thoại thường.
function anonymousSideOf(conversation: Pick<ConversationRow, 'kind' | 'userAId' | 'userBId'>): string | null {
    if (conversation.kind === 'ANON_A') {
        return conversation.userAId;
    }

    return conversation.kind === 'ANON_B' ? conversation.userBId : null;
}

// Người cần che danh tính lúc này: bên ẩn danh, cho tới khi họ tự tiết lộ.
function hiddenUserOf(conversation: ConversationRow): string | null {
    return conversation.revealedAt ? null : anonymousSideOf(conversation);
}

// Nhắn tin 1:1. Mỗi cặp: một hội thoại thường, và tối đa một hội thoại ẩn danh mỗi chiều.
@Injectable()
export class MessagesService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly storageService: StorageService,
        private readonly gateway: NotificationsGateway,
        private readonly notificationsService: NotificationsService,
        private readonly imageModeration: ImageModerationService,
    ) { }

    private async requireMember(conversationId: string, userId: string) {
        const conversation = await this.prisma.conversation.findUnique({
            where: { id: conversationId },
            select: conversationSelect,
        });

        if (
            !conversation ||
            (conversation.userAId !== userId && conversation.userBId !== userId)
        ) {
            throw new NotFoundException('Conversation not found');
        }

        const isA = conversation.userAId === userId;

        return {
            conversation,
            peerId: isA ? conversation.userBId : conversation.userAId,
            // Cột lưu thời điểm đọc của mình và của người kia.
            myReadField: (isA ? 'userAReadAt' : 'userBReadAt') as
                | 'userAReadAt'
                | 'userBReadAt',
            peerReadAt: isA ? conversation.userBReadAt : conversation.userAReadAt,
            myClearedField: (isA ? 'userAClearedAt' : 'userBClearedAt') as
                | 'userAClearedAt'
                | 'userBClearedAt',
            myMutedField: (isA ? 'userAMuted' : 'userBMuted') as 'userAMuted' | 'userBMuted',
            visible: this.visibleWhere(conversation, userId),
        };
    }

    // Tin nhắn người xem còn thấy: chưa "xóa ở phía tôi", và mới hơn lần họ xóa hội thoại.
    private visibleWhere(conversation: ConversationRow, userId: string) {
        const clearedAt = conversation.userAId === userId
            ? conversation.userAClearedAt
            : conversation.userBClearedAt;

        return {
            conversationId: conversation.id,
            hides: { none: { userId } },
            ...(clearedAt ? { createdAt: { gt: clearedAt } } : {}),
        };
    }

    // Tin nhắn thuộc hội thoại mà người gọi còn thấy; không thì 404.
    private async requireMessage(messageId: string, visible: ReturnType<MessagesService['visibleWhere']>) {
        const message = await this.prisma.message.findFirst({
            where: { ...visible, id: messageId },
            select: messageSelect,
        });

        if (!message) {
            throw new NotFoundException('Message not found');
        }

        return message;
    }

    // Cảm xúc của nhiều tin nhắn trong một truy vấn.
    private async reactionsOf(messageIds: string[]): Promise<ReactionRow[]> {
        return messageIds.length
            ? this.prisma.messageReaction.findMany({
                where: { messageId: { in: messageIds } },
                select: { messageId: true, userId: true, type: true },
            })
            : [];
    }

    // Báo cho cả hai bên; người nhận đã xóa tin nhắn chờ thì không bị làm phiền (như khi gửi tin).
    private emitToMembers(conversation: ConversationRow, userId: string, payload: unknown, event: string) {
        const peerId = conversation.userAId === userId ? conversation.userBId : conversation.userAId;
        const peerDeclined = conversation.status === 'DECLINED' && conversation.requesterId === userId;

        for (const target of peerDeclined ? [userId] : [peerId, userId]) {
            void this.gateway.emitToUser(target, payload, event).catch(() => undefined);
        }
    }

    // ── Cách một người nhìn thấy hội thoại và tin nhắn ─────────────────────────

    // `reactions`: cảm xúc đã tải sẵn (của nhiều tin cũng được, hàm tự lọc theo tin này).
    private viewMessage(
        { recalledAt, ...message }: MessageRow,
        conversation: ConversationRow,
        viewerId: string,
        reactions: ReactionRow[] = [],
    ) {
        const hidden = hiddenUserOf(conversation);
        const fromOther = message.senderId !== viewerId;
        const recalled = recalledAt !== null;
        // Không chữ, không ảnh mà không phải thu hồi: người gửi đã xóa tài khoản (users.service, deleteAccount).
        const deleted = !recalled && message.content === null && message.imageUrl === null;
        const mine = reactions.filter((reaction) => reaction.messageId === message.id);

        return {
            ...message,
            content: deleted ? 'Tin nhắn đã bị xóa' : message.content,
            deleted,
            recalled,
            reactions: countReactions(mine),
            myReaction: mine.find((reaction) => reaction.userId === viewerId)?.type ?? null,
            senderId: hidden && message.senderId === hidden && viewerId !== hidden
                ? ANONYMOUS_USER_ID
                : message.senderId,
            // Cụm từ hay gặp trong lừa đảo, ở tin từ người lạ hoặc ẩn danh: người nhận thấy cảnh báo.
            warning:
                fromOther &&
                (conversation.kind !== 'DIRECT' || conversation.status !== 'ACCEPTED') &&
                hasScamWarning(message.content),
        };
    }

    private viewConversation(
        conversation: ConversationRow,
        viewerId: string,
        lastMessage: MessageRow | null,
        unreadCount: number,
        reactions: ReactionRow[] = [],
    ) {
        const isA = conversation.userAId === viewerId;
        const peerId = isA ? conversation.userBId : conversation.userAId;
        const hidden = hiddenUserOf(conversation);
        const anonymousSide = anonymousSideOf(conversation);
        const isRequester = conversation.requesterId === viewerId;
        // Người mở không biết mình bị từ chối: với họ DECLINED vẫn là PENDING.
        const status = conversation.status === 'DECLINED' ? 'PENDING' : conversation.status;

        return {
            id: conversation.id,
            peer: hidden === peerId ? ANONYMOUS_PEER : isA ? conversation.userB : conversation.userA,
            lastMessage: lastMessage ? this.viewMessage(lastMessage, conversation, viewerId, reactions) : null,
            lastMessageAt: conversation.lastMessageAt,
            unreadCount,
            status,
            // Nằm trong "Tin nhắn chờ" của người xem.
            isRequest: status === 'PENDING' && !isRequester,
            anonymous: anonymousSide
                ? {
                    role: anonymousSide === viewerId ? 'SENDER' : 'RECIPIENT',
                    revealed: conversation.revealedAt !== null,
                }
                : null,
            closed: conversation.closedAt !== null,
            // Người xem đã tắt thông báo đẩy của hội thoại này.
            muted: isA ? conversation.userAMuted : conversation.userBMuted,
            // Ẩn danh: chỉ chữ. Tin nhắn chờ: người mở chỉ gửi chữ cho tới khi được trả lời.
            canSendImages:
                conversation.kind === 'DIRECT' && (status === 'ACCEPTED' || !isRequester),
        };
    }

    // ── Mở hội thoại ───────────────────────────────────────────────────────────

    // Hội thoại thường với một người (tạo nếu chưa có). Người kia chưa theo dõi mình: tin nhắn chờ.
    async open(userId: string, peerId: string) {
        if (userId === peerId) {
            throw new BadRequestException('Cannot message yourself');
        }

        const blocked = await blockedUserIds(this.prisma, userId);
        const peer = blocked.includes(peerId)
            ? null
            : await this.prisma.user.findUnique({
                where: { id: peerId },
                select: { ...authorSelect, messagePermission: true },
            });

        if (!peer) {
            throw new NotFoundException('User not found');
        }

        const conversation = await this.findOrCreate(userId, peerId, 'DIRECT', async () => {
            const peerFollowsMe = await this.prisma.follow.findUnique({
                where: { followerId_followingId: { followerId: peerId, followingId: userId } },
                select: { followerId: true },
            });

            if (peerFollowsMe) {
                return 'ACCEPTED';
            }

            if (peer.messagePermission === 'FOLLOWING') {
                throw messageError(HttpStatus.FORBIDDEN, 'MESSAGE_NOT_ALLOWED', 'Người này chỉ nhận tin nhắn từ những người họ theo dõi.');
            }

            await this.checkRequestDailyLimit(userId);

            return 'PENDING';
        });

        return { data: this.viewConversation(conversation, userId, null, 0) };
    }

    // Chống spam tin nhắn chờ: đếm hội thoại thường người này mở với người lạ trong 24 giờ qua.
    private async checkRequestDailyLimit(userId: string) {
        const [sender, openedToday] = await Promise.all([
            this.prisma.user.findUnique({ where: { id: userId }, select: { createdAt: true } }),
            this.prisma.conversation.count({
                where: {
                    requesterId: userId,
                    kind: 'DIRECT',
                    createdAt: { gte: new Date(Date.now() - DAY_MS) },
                },
            }),
        ]);
        const isNewAccount = !sender || Date.now() - sender.createdAt.getTime() < NEW_ACCOUNT_MS;
        const limit = isNewAccount ? NEW_ACCOUNT_REQUEST_DAILY_LIMIT : REQUEST_DAILY_LIMIT;

        if (openedToday >= limit) {
            throw messageError(
                HttpStatus.TOO_MANY_REQUESTS,
                'REQUEST_DAILY_LIMIT',
                `Hôm nay bạn đã nhắn cho ${limit} người chưa theo dõi bạn. Hãy thử lại vào ngày mai.`,
                { limit },
            );
        }
    }

    // Hội thoại ẩn danh từ nút "Nhắn ẩn danh" trên trang cá nhân.
    async openAnonymous(userId: string, recipientId: string) {
        const recipient = await this.prisma.user.findUnique({
            where: { id: recipientId },
            select: { allowAnonymousMessages: true },
        });

        if (!recipient) {
            throw new NotFoundException('User not found');
        }

        if (!recipient.allowAnonymousMessages) {
            throw messageError(HttpStatus.FORBIDDEN, 'ANONYMOUS_NOT_ACCEPTED', 'This user does not accept anonymous messages');
        }

        const follows = await this.prisma.follow.findUnique({
            where: { followerId_followingId: { followerId: userId, followingId: recipientId } },
            select: { followerId: true },
        });

        if (!follows) {
            throw messageError(HttpStatus.FORBIDDEN, 'ANONYMOUS_FOLLOW_REQUIRED', 'Follow this user to message them anonymously');
        }

        const conversation = await this.openAnonymousConversation(userId, recipientId);

        return { data: this.viewConversation(conversation, userId, null, 0) };
    }

    // Kiểm tra quyền gửi ẩn danh rồi lấy (hoặc tạo) hội thoại ẩn danh userId -> recipientId.
    // Dùng chung cho trang cá nhân và trả lời story; điều kiện riêng của từng nơi kiểm tra trước khi gọi.
    async openAnonymousConversation(userId: string, recipientId: string) {
        if (userId === recipientId) {
            throw new BadRequestException('Cannot message yourself');
        }

        if ((await blockedUserIds(this.prisma, userId)).includes(recipientId)) {
            throw new NotFoundException('User not found');
        }

        const sender = await this.prisma.user.findUnique({
            where: { id: userId },
            select: {
                createdAt: true,
                emailVerifiedAt: true,
                googleId: true,
                anonymousSuspendedAt: true,
            },
        });

        if (!sender) {
            throw new NotFoundException('User not found');
        }

        if (sender.anonymousSuspendedAt) {
            throw messageError(HttpStatus.FORBIDDEN, 'ANONYMOUS_SUSPENDED', 'You can no longer send anonymous messages');
        }

        if (!sender.emailVerifiedAt && !sender.googleId) {
            throw messageError(HttpStatus.FORBIDDEN, 'ANONYMOUS_NOT_ELIGIBLE', 'Verify your email to send anonymous messages');
        }

        if (Date.now() - sender.createdAt.getTime() < ANONYMOUS_MIN_ACCOUNT_AGE_MS) {
            throw messageError(HttpStatus.FORBIDDEN, 'ANONYMOUS_NOT_ELIGIBLE', 'Your account must be at least 7 days old to send anonymous messages');
        }

        const kind = userId < recipientId ? 'ANON_A' : 'ANON_B';
        const [userAId, userBId] = userId < recipientId ? [userId, recipientId] : [recipientId, userId];
        const existing = await this.prisma.conversation.findUnique({
            where: { userAId_userBId_kind: { userAId, userBId, kind } },
            select: conversationSelect,
        });

        if (existing?.closedAt) {
            throw messageError(HttpStatus.FORBIDDEN, 'CONVERSATION_CLOSED', 'This person no longer accepts your anonymous messages');
        }

        if (!existing) {
            const startedToday = await this.prisma.conversation.count({
                where: {
                    requesterId: userId,
                    kind: { in: ['ANON_A', 'ANON_B'] },
                    createdAt: { gte: new Date(Date.now() - DAY_MS) },
                },
            });

            if (startedToday >= ANONYMOUS_DAILY_LIMIT) {
                throw messageError(HttpStatus.TOO_MANY_REQUESTS, 'ANONYMOUS_DAILY_LIMIT', 'You have started too many anonymous conversations today');
            }
        }

        return existing ?? this.findOrCreate(userId, recipientId, kind, async () => 'PENDING');
    }

    private async findOrCreate(
        userId: string,
        peerId: string,
        kind: string,
        statusOnCreate: () => Promise<string>,
    ): Promise<ConversationRow> {
        const [userAId, userBId] = userId < peerId ? [userId, peerId] : [peerId, userId];
        const where = { userAId_userBId_kind: { userAId, userBId, kind } };
        const existing = await this.prisma.conversation.findUnique({ where, select: conversationSelect });

        if (existing) {
            return existing;
        }

        const status = await statusOnCreate();

        // Hai người mở cùng lúc: upsert để không vỡ ràng buộc duy nhất.
        return this.prisma.conversation.upsert({
            where,
            create: {
                userAId,
                userBId,
                kind,
                status,
                requesterId: status === 'PENDING' ? userId : null,
            },
            update: {},
            select: conversationSelect,
        });
    }

    // ── Danh sách ──────────────────────────────────────────────────────────────

    // Số tin chưa đọc theo từng hội thoại của một người dùng (chỉ các hội thoại có tin chưa đọc).
    private async unreadByConversation(userId: string) {
        const rows = await this.prisma.$queryRaw<{ id: string; unread: number }[]>`
            SELECT m."conversationId" AS id, COUNT(*)::int AS unread
            FROM "Message" m
            JOIN "Conversation" c ON c.id = m."conversationId"
            WHERE (c."userAId" = ${userId} OR c."userBId" = ${userId})
              AND m."senderId" <> ${userId}
              AND m."createdAt" > COALESCE(
                    CASE WHEN c."userAId" = ${userId} THEN c."userAReadAt" ELSE c."userBReadAt" END,
                    'epoch'::timestamp)
              AND NOT EXISTS (
                    SELECT 1 FROM "MessageHide" h
                    WHERE h."messageId" = m.id AND h."userId" = ${userId})
            GROUP BY m."conversationId"`;

        return new Map(rows.map((row) => [row.id, row.unread]));
    }

    // Hội thoại người xem thấy trong hộp thư: có tin nhắn, không bị đóng, không phải tin chờ mình đã xóa,
    // và có tin mới hơn lần mình xóa hội thoại.
    private inboxWhere(userId: string, blocked: string[]) {
        const { fields } = this.prisma.conversation;

        return {
            OR: [
                {
                    userAId: userId,
                    OR: [{ userAClearedAt: null }, { lastMessageAt: { gt: fields.userAClearedAt } }],
                },
                {
                    userBId: userId,
                    OR: [{ userBClearedAt: null }, { lastMessageAt: { gt: fields.userBClearedAt } }],
                },
            ],
            messages: { some: { hides: { none: { userId } } } },
            closedAt: null,
            NOT: { status: 'DECLINED', requesterId: { not: userId } },
            ...(blocked.length
                ? { userAId: { notIn: blocked }, userBId: { notIn: blocked } }
                : {}),
        };
    }

    // Hộp thư và tin nhắn chờ, mới nhất trước; client tách theo `isRequest`.
    async list(userId: string) {
        const blocked = await blockedUserIds(this.prisma, userId);

        const [conversations, unread] = await Promise.all([
            this.prisma.conversation.findMany({
                where: this.inboxWhere(userId, blocked),
                orderBy: { lastMessageAt: 'desc' },
                take: 100,
                select: {
                    ...conversationSelect,
                    messages: {
                        where: { hides: { none: { userId } } },
                        orderBy: { createdAt: 'desc' },
                        take: 1,
                        select: messageSelect,
                    },
                },
            }),
            this.unreadByConversation(userId),
        ]);
        // Tin mới nhất chưa ẩn mà vẫn cũ hơn lần xóa hội thoại: người xem không còn tin nào, bỏ hội thoại.
        const shown = conversations.filter(({ messages, ...conversation }) => {
            const clearedAt = conversation.userAId === userId
                ? conversation.userAClearedAt
                : conversation.userBClearedAt;

            return messages[0] && (!clearedAt || messages[0].createdAt > clearedAt);
        });
        const reactions = await this.reactionsOf(shown.map(({ messages }) => messages[0].id));

        return {
            data: shown.map(({ messages, ...conversation }) =>
                this.viewConversation(
                    conversation,
                    userId,
                    messages[0],
                    unread.get(conversation.id) ?? 0,
                    reactions,
                ),
            ),
        };
    }

    // `count`: hội thoại có tin chưa đọc trong hộp thư chính (huy hiệu tab).
    // `requests`: tin nhắn chờ đang có, hiện riêng trong hộp thư.
    async unreadCount(userId: string) {
        const blocked = await blockedUserIds(this.prisma, userId);
        const [unread, conversations] = await Promise.all([
            this.unreadByConversation(userId),
            this.prisma.conversation.findMany({
                where: this.inboxWhere(userId, blocked),
                select: { id: true, status: true, requesterId: true },
            }),
        ]);
        const isRequest = (conversation: { status: string; requesterId: string | null }) =>
            conversation.status === 'PENDING' && conversation.requesterId !== userId;

        return {
            data: {
                count: conversations.filter(
                    (conversation) => !isRequest(conversation) && unread.has(conversation.id),
                ).length,
                requests: conversations.filter(isRequest).length,
            },
        };
    }

    // Phân trang ngược thời gian: `before` là createdAt của tin cũ nhất đang có ở client.
    // `q`: tìm trong nội dung, không phân biệt hoa thường (tin thu hồi không còn nội dung nên tự loại).
    async findMessages(
        userId: string,
        conversationId: string,
        before: string | undefined,
        limit: number,
        q?: string,
    ) {
        const { conversation, peerReadAt, visible } = await this.requireMember(conversationId, userId);

        const rows = await this.prisma.message.findMany({
            where: {
                ...visible,
                // AND: `visible` có thể đã có điều kiện createdAt (mốc xóa hội thoại).
                AND: [
                    before ? { createdAt: { lt: new Date(before) } } : {},
                    // % và _ là ký tự đại diện của LIKE: người dùng gõ thì phải khớp đúng ký tự đó.
                    q ? { content: { contains: q.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' as const } } : {},
                ],
            },
            orderBy: { createdAt: 'desc' },
            take: limit + 1,
            select: messageSelect,
        });
        const page = rows.slice(0, limit);
        const reactions = await this.reactionsOf(page.map((row) => row.id));

        return {
            data: page.map((row) => this.viewMessage(row, conversation, userId, reactions)),
            meta: {
                hasMore: rows.length > limit,
                // Tin nhắn chờ: người mở không biết người kia đã đọc hay chưa.
                peerReadAt:
                    conversation.status !== 'ACCEPTED' && conversation.requesterId === userId
                        ? null
                        : peerReadAt,
                conversation: this.viewConversation(conversation, userId, null, 0),
            },
        };
    }

    // ── Gửi ────────────────────────────────────────────────────────────────────

    async send(
        userId: string,
        conversationId: string,
        dto: { clientId?: string; content?: string },
        file?: Express.Multer.File,
        storyId?: string,
    ) {
        const { conversation, peerId, myReadField } = await this.requireMember(
            conversationId,
            userId,
        );
        const anonymousSide = anonymousSideOf(conversation);
        const isRequester = conversation.requesterId === userId;
        const isPendingRequester = conversation.status !== 'ACCEPTED' && isRequester;

        if (conversation.closedAt) {
            throw messageError(HttpStatus.FORBIDDEN, 'CONVERSATION_CLOSED', 'This conversation has been closed');
        }

        if ((await blockedUserIds(this.prisma, userId)).includes(peerId)) {
            throw new ForbiddenException('You cannot message this user');
        }

        if (anonymousSide === userId) {
            const me = await this.prisma.user.findUnique({
                where: { id: userId },
                select: { anonymousSuspendedAt: true },
            });

            if (me?.anonymousSuspendedAt) {
                throw messageError(HttpStatus.FORBIDDEN, 'ANONYMOUS_SUSPENDED', 'You can no longer send anonymous messages');
            }
        }

        const content = dto.content?.trim() || null;

        if (!content && !file) {
            throw new BadRequestException('Message must contain text or an image');
        }

        if (content && content.length > MAX_MESSAGE_LENGTH) {
            throw new BadRequestException('Message is too long');
        }

        const id = dto.clientId || uuidv4();

        // Thiết bị gửi lại sau khi mất mạng: cùng clientId thì trả về tin đã lưu.
        const existing = await this.prisma.message.findUnique({
            where: { id },
            select: messageSelect,
        });

        if (existing) {
            if (existing.senderId !== userId || existing.conversationId !== conversationId) {
                throw new BadRequestException('Invalid clientId');
            }

            return { data: this.viewMessage(existing, conversation, userId) };
        }

        // Ẩn danh: chỉ chữ. Tin nhắn chờ: người mở chỉ gửi chữ cho tới khi được trả lời.
        if (file && (anonymousSide || isPendingRequester)) {
            throw messageError(HttpStatus.BAD_REQUEST, 'IMAGES_NOT_ALLOWED', 'Images are not allowed in this conversation');
        }

        // Người nhận đổi cài đặt sau khi hội thoại đã mở: tắt tin ẩn danh, hoặc chỉ nhận tin từ người mình theo dõi.
        // Trả lời story ẩn danh chỉ theo cài đặt của story (DEC-025), nên không xét ở đây.
        const isHiddenSender = anonymousSide === userId && !conversation.revealedAt && !storyId;
        const isStrangerRequest = isPendingRequester && conversation.kind === 'DIRECT';

        if (isHiddenSender || isStrangerRequest) {
            const peerSettings = await this.prisma.user.findUnique({
                where: { id: peerId },
                select: {
                    allowAnonymousMessages: true,
                    messagePermission: true,
                    following: { where: { followingId: userId }, select: { followingId: true } },
                },
            });

            // Hội thoại mở từ trả lời story (tin đầu có storyId) vẫn tiếp tục; mở từ trang cá nhân thì dừng.
            const startedFromStory = isHiddenSender && !peerSettings?.allowAnonymousMessages
                ? Boolean((await this.prisma.message.findFirst({
                    where: { conversationId },
                    orderBy: { createdAt: 'asc' },
                    select: { storyId: true },
                }))?.storyId)
                : false;

            if (isHiddenSender && !peerSettings?.allowAnonymousMessages && !startedFromStory) {
                throw messageError(HttpStatus.FORBIDDEN, 'ANONYMOUS_NOT_ACCEPTED', 'Người này không nhận tin nhắn ẩn danh nữa.');
            }

            if (isStrangerRequest && peerSettings?.messagePermission === 'FOLLOWING' && !peerSettings.following.length) {
                throw messageError(HttpStatus.FORBIDDEN, 'MESSAGE_NOT_ALLOWED', 'Người này chỉ nhận tin nhắn từ những người họ theo dõi.');
            }
        }

        // Người ẩn danh (chưa tiết lộ) và người lạ không được gửi link, số điện thoại, số tài khoản.
        const restricted = (anonymousSide === userId && !conversation.revealedAt) || isPendingRequester;
        const blockedContact = restricted && content ? findBlockedContact(content) : null;

        if (blockedContact) {
            throw messageError(
                HttpStatus.BAD_REQUEST,
                'CONTACT_INFO_BLOCKED',
                'Links, phone numbers and bank account numbers are not allowed in this conversation',
                { contact: blockedContact },
            );
        }

        if (isPendingRequester) {
            const sentSoFar = await this.prisma.message.count({
                where: { conversationId, senderId: userId },
            });

            if (sentSoFar >= PENDING_MESSAGE_LIMIT) {
                throw messageError(HttpStatus.TOO_MANY_REQUESTS, 'REQUEST_LIMIT', 'Wait for a reply before sending more messages');
            }
        }

        let imageUrl: string | null = null;
        let sensitive = false;

        if (file) {
            if (!IMAGE_TYPES.includes(file.mimetype)) {
                throw new BadRequestException(`Unsupported image type: ${file.mimetype}`);
            }

            if (file.size > MAX_IMAGE_BYTES) {
                throw new BadRequestException('Image must be <= 5MB');
            }

            sensitive = (await this.imageModeration.classify(file.buffer)).sensitive;

            const extension = file.originalname.split('.').pop()?.toLowerCase() || 'jpg';

            imageUrl = await this.storageService.upload(
                file,
                `messages/${conversationId}/${uuidv4()}.${extension}`,
                { private: true },
            );
        }

        const message = await this.prisma.message.create({
            data: { id, conversationId, senderId: userId, content, imageUrl, sensitive, storyId },
            select: messageSelect,
        });

        // Người nhận trả lời tin nhắn chờ: coi như chấp nhận.
        const accepts = conversation.status !== 'ACCEPTED' && !isRequester;
        const updated = await this.prisma.conversation.update({
            where: { id: conversationId },
            data: {
                lastMessageAt: message.createdAt,
                // Người gửi coi như đã đọc tới tin của chính mình.
                [myReadField]: message.createdAt,
                ...(accepts ? { status: 'ACCEPTED' } : {}),
            },
            select: conversationSelect,
        });

        // Người nhận đã xóa tin nhắn chờ: tin vẫn lưu (người mở không biết bị từ chối) nhưng không làm phiền người nhận.
        const peerDeclined = updated.status === 'DECLINED' && isRequester;

        // Người nhận, và các thiết bị khác của người gửi; mỗi bên thấy theo góc nhìn của mình.
        for (const target of peerDeclined ? [userId] : [peerId, userId]) {
            void this.gateway
                .emitToUser(
                    target,
                    {
                        conversationId,
                        message: this.viewMessage(message, updated, target),
                        conversation: this.viewConversation(updated, target, null, 0),
                    },
                    'message:new',
                )
                .catch(() => undefined);
        }

        // Người nhận đã tắt thông báo hội thoại này: không push (socket ở trên vẫn gửi).
        const peerMuted = updated.userAId === peerId ? updated.userAMuted : updated.userBMuted;

        if (!peerDeclined && !peerMuted) {
            const fromHidden = hiddenUserOf(updated) === userId;
            const sender = fromHidden
                ? ANONYMOUS_PEER
                : updated.userAId === userId ? updated.userA : updated.userB;

            void this.notificationsService.pushToUser(
                peerId,
                sender.displayName ?? sender.username,
                // Màn hình khóa không hiện nội dung tin ẩn danh, tin chờ, hay ảnh: người nhận mở app mới đọc,
                // ở đó có cảnh báo lừa đảo.
                fromHidden
                    ? 'Bạn có tin nhắn ẩn danh mới'
                    : updated.status !== 'ACCEPTED'
                        ? 'Bạn có tin nhắn chờ mới'
                        : content ?? 'Đã gửi một ảnh',
                { type: 'MESSAGE', conversationId },
            );
        }

        return { data: this.viewMessage(message, updated, userId) };
    }

    // ── Thao tác trên tin nhắn ─────────────────────────────────────────────────

    // Thả, đổi (type) hoặc gỡ (null) cảm xúc của mình trên một tin nhắn.
    async react(userId: string, conversationId: string, messageId: string, type: string | null) {
        const { conversation, peerId, visible } = await this.requireMember(conversationId, userId);
        const message = await this.requireMessage(messageId, visible);

        if (conversation.closedAt) {
            throw messageError(HttpStatus.FORBIDDEN, 'CONVERSATION_CLOSED', 'This conversation has been closed');
        }

        // Như khi gửi tin: đã chặn nhau thì không tác động được lên người kia.
        if ((await blockedUserIds(this.prisma, userId)).includes(peerId)) {
            throw new ForbiddenException('You cannot message this user');
        }

        if (message.recalledAt) {
            throw new BadRequestException('Message has been recalled');
        }

        if (type) {
            await this.prisma.messageReaction.upsert({
                where: { messageId_userId: { messageId, userId } },
                create: { messageId, userId, type },
                update: { type },
            });
        } else {
            await this.prisma.messageReaction.deleteMany({ where: { messageId, userId } });
        }

        const reactions = await this.reactionsOf([messageId]);

        this.emitToMembers(
            conversation,
            userId,
            { conversationId, messageId, reactions: countReactions(reactions) },
            'message:reaction',
        );

        return { data: this.viewMessage(message, conversation, userId, reactions) };
    }

    // Người gửi thu hồi tin: mất nội dung, ảnh và cảm xúc ở cả hai bên. Gọi lại không sao.
    async recall(userId: string, conversationId: string, messageId: string) {
        const { conversation, visible } = await this.requireMember(conversationId, userId);
        const message = await this.requireMessage(messageId, visible);

        if (message.senderId !== userId) {
            throw new ForbiddenException('Only the sender can recall a message');
        }

        if (message.recalledAt) {
            return { data: this.viewMessage(message, conversation, userId) };
        }

        const [recalled] = await this.prisma.$transaction([
            this.prisma.message.update({
                where: { id: messageId },
                data: { recalledAt: new Date(), content: null, imageUrl: null, sensitive: false },
                select: messageSelect,
            }),
            this.prisma.messageReaction.deleteMany({ where: { messageId } }),
        ]);

        if (message.imageUrl) {
            // Ảnh nằm trong bản chụp của một báo cáo đang mở là bằng chứng: giữ lại (như deleteAccount).
            const openReports = await this.prisma.report.findMany({
                where: { status: 'OPEN', targetType: 'CONVERSATION', targetId: conversationId },
                select: { snapshot: true },
            });

            if (!JSON.stringify(openReports).includes(JSON.stringify(message.imageUrl))) {
                await this.storageService.removeByUrls([message.imageUrl]);
            }
        }

        this.emitToMembers(conversation, userId, { conversationId, messageId }, 'message:recalled');

        return { data: this.viewMessage(recalled, conversation, userId) };
    }

    // "Xóa ở phía tôi": chỉ ẩn với người gọi, người kia vẫn thấy.
    async hideMessage(userId: string, conversationId: string, messageId: string) {
        const { visible } = await this.requireMember(conversationId, userId);

        await this.requireMessage(messageId, visible);
        await this.prisma.messageHide.upsert({
            where: { messageId_userId: { messageId, userId } },
            create: { messageId, userId },
            update: {},
        });

        return { data: { id: messageId } };
    }

    // ── Trạng thái hội thoại ───────────────────────────────────────────────────

    // "Xóa hội thoại" phía người gọi: tin tới lúc này biến mất với họ, hội thoại hiện lại khi có tin mới.
    // Người kia không bị ảnh hưởng và không được báo (không phát message:read).
    async clear(userId: string, conversationId: string) {
        const { conversation, myClearedField, myReadField } = await this.requireMember(
            conversationId,
            userId,
        );
        // Không sớm hơn tin cuối, phòng đồng hồ lệch giữa các máy chủ.
        const clearedAt = new Date(Math.max(Date.now(), conversation.lastMessageAt.getTime()));

        await this.prisma.conversation.update({
            where: { id: conversationId },
            data: { [myClearedField]: clearedAt, [myReadField]: clearedAt },
        });

        return { data: { cleared: true } };
    }

    // Tắt / bật thông báo đẩy của hội thoại cho người gọi.
    async setMuted(userId: string, conversationId: string, muted: boolean) {
        const { myMutedField } = await this.requireMember(conversationId, userId);
        const updated = await this.prisma.conversation.update({
            where: { id: conversationId },
            data: { [myMutedField]: muted },
            select: conversationSelect,
        });

        return { data: this.viewConversation(updated, userId, null, 0) };
    }

    async markRead(userId: string, conversationId: string) {
        const { conversation, peerId, myReadField } = await this.requireMember(
            conversationId,
            userId,
        );
        const readAt = new Date();

        await this.prisma.conversation.update({
            where: { id: conversationId },
            data: { [myReadField]: readAt },
        });

        // Tin nhắn chờ: người mở không được biết tin đã được đọc.
        if (conversation.status === 'ACCEPTED' || conversation.requesterId !== peerId) {
            void this.gateway
                .emitToUser(peerId, { conversationId, readAt }, 'message:read')
                .catch(() => undefined);
        }

        return { data: { readAt } };
    }

    // Người nhận chấp nhận tin nhắn chờ (không cần trả lời).
    async accept(userId: string, conversationId: string) {
        const { conversation } = await this.requireMember(conversationId, userId);

        if (conversation.status === 'ACCEPTED' || conversation.requesterId === userId) {
            throw new BadRequestException('Nothing to accept');
        }

        const updated = await this.prisma.conversation.update({
            where: { id: conversationId },
            data: { status: 'ACCEPTED' },
            select: conversationSelect,
        });

        return { data: this.viewConversation(updated, userId, null, 0) };
    }

    // Người nhận xóa tin nhắn chờ. Người mở không được báo: với họ hội thoại vẫn đang chờ.
    async decline(userId: string, conversationId: string) {
        const { conversation } = await this.requireMember(conversationId, userId);

        if (conversation.status === 'ACCEPTED' || conversation.requesterId === userId) {
            throw new BadRequestException('Nothing to decline');
        }

        await this.prisma.conversation.update({
            where: { id: conversationId },
            data: { status: 'DECLINED' },
        });

        return { data: { declined: true } };
    }

    // Người nhận chặn người ẩn danh mà không biết họ là ai: hội thoại đóng vĩnh viễn, người đó
    // không mở lại hội thoại ẩn danh với mình được nữa. Hội thoại thường thì dùng chặn người dùng.
    async closeAnonymous(userId: string, conversationId: string) {
        const { conversation } = await this.requireMember(conversationId, userId);
        const anonymousSide = anonymousSideOf(conversation);

        if (!anonymousSide || anonymousSide === userId) {
            throw new BadRequestException('Only the recipient of an anonymous conversation can close it');
        }

        await this.prisma.conversation.update({
            where: { id: conversationId },
            data: { closedAt: conversation.closedAt ?? new Date() },
        });

        return { data: { closed: true } };
    }

    // Người ẩn danh tự tiết lộ danh tính. Không thu hồi được.
    async reveal(userId: string, conversationId: string) {
        const { conversation, peerId } = await this.requireMember(conversationId, userId);

        if (anonymousSideOf(conversation) !== userId) {
            throw new BadRequestException('Only the anonymous sender can reveal their identity');
        }

        const updated = conversation.revealedAt
            ? conversation
            : await this.prisma.conversation.update({
                where: { id: conversationId },
                data: { revealedAt: new Date() },
                select: conversationSelect,
            });

        for (const target of [peerId, userId]) {
            void this.gateway
                .emitToUser(
                    target,
                    { conversationId, conversation: this.viewConversation(updated, target, null, 0) },
                    'conversation:updated',
                )
                .catch(() => undefined);
        }

        return { data: this.viewConversation(updated, userId, null, 0) };
    }
}
