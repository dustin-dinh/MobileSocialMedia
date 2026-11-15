import {
    Body,
    Controller,
    Delete,
    Get,
    Param,
    Post,
    Put,
    Query,
    Request,
    UploadedFile,
    UseGuards,
    UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Transform, Type } from 'class-transformer';
import {
    IsBoolean,
    IsIn,
    IsInt,
    IsISO8601,
    IsOptional,
    IsString,
    Max,
    MaxLength,
    Min,
    MinLength,
} from 'class-validator';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { REACTION_TYPES, ReactionType } from '../likes/likes.service';
import { MessagesService } from './messages.service';

class OpenConversationDto {
    @IsString()
    @MaxLength(100)
    userId!: string;
}

class SendMessageDto {
    @IsOptional()
    @IsString()
    @MaxLength(2000)
    content?: string;

    // Do thiết bị sinh ra; gửi lại cùng clientId không tạo tin trùng.
    @IsOptional()
    @IsString()
    @MaxLength(100)
    clientId?: string;
}

class MessagesQueryDto {
    @IsOptional()
    @IsISO8601()
    before?: string;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(50)
    limit = 30;

    // Tìm trong nội dung tin nhắn.
    @IsOptional()
    @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
    @IsString()
    @MinLength(1)
    @MaxLength(100)
    q?: string;
}

class MessageReactionDto {
    @IsIn(REACTION_TYPES)
    type!: ReactionType;
}

class MuteConversationDto {
    @IsBoolean()
    muted!: boolean;
}

type AuthedRequest = { user: { userId: string } };

@Controller('conversations')
@UseGuards(JwtAuthGuard)
export class MessagesController {
    constructor(private readonly messagesService: MessagesService) { }

    @Get()
    list(@Request() request: AuthedRequest) {
        return this.messagesService.list(request.user.userId);
    }

    @Post()
    open(@Request() request: AuthedRequest, @Body() dto: OpenConversationDto) {
        return this.messagesService.open(request.user.userId, dto.userId);
    }

    // Hội thoại ẩn danh với người đã bật nhận tin ẩn danh (nút trên trang cá nhân).
    @Post('anonymous')
    openAnonymous(@Request() request: AuthedRequest, @Body() dto: OpenConversationDto) {
        return this.messagesService.openAnonymous(request.user.userId, dto.userId);
    }

    // Route tĩnh phải đứng trước `:id`.
    @Get('unread-count')
    unreadCount(@Request() request: AuthedRequest) {
        return this.messagesService.unreadCount(request.user.userId);
    }

    @Get(':id/messages')
    findMessages(
        @Request() request: AuthedRequest,
        @Param('id') id: string,
        @Query() query: MessagesQueryDto,
    ) {
        return this.messagesService.findMessages(
            request.user.userId,
            id,
            query.before,
            query.limit,
            query.q,
        );
    }

    // Một cảm xúc mỗi người mỗi tin; PUT lại để đổi.
    @Put(':id/messages/:messageId/reaction')
    react(
        @Request() request: AuthedRequest,
        @Param('id') id: string,
        @Param('messageId') messageId: string,
        @Body() dto: MessageReactionDto,
    ) {
        return this.messagesService.react(request.user.userId, id, messageId, dto.type);
    }

    @Delete(':id/messages/:messageId/reaction')
    unreact(
        @Request() request: AuthedRequest,
        @Param('id') id: string,
        @Param('messageId') messageId: string,
    ) {
        return this.messagesService.react(request.user.userId, id, messageId, null);
    }

    // Thu hồi với mọi người (chỉ người gửi).
    @Post(':id/messages/:messageId/recall')
    recall(
        @Request() request: AuthedRequest,
        @Param('id') id: string,
        @Param('messageId') messageId: string,
    ) {
        return this.messagesService.recall(request.user.userId, id, messageId);
    }

    // Xóa ở phía tôi.
    @Delete(':id/messages/:messageId')
    hideMessage(
        @Request() request: AuthedRequest,
        @Param('id') id: string,
        @Param('messageId') messageId: string,
    ) {
        return this.messagesService.hideMessage(request.user.userId, id, messageId);
    }

    // Xóa hội thoại ở phía tôi.
    @Delete(':id')
    clear(@Request() request: AuthedRequest, @Param('id') id: string) {
        return this.messagesService.clear(request.user.userId, id);
    }

    @Put(':id/mute')
    mute(
        @Request() request: AuthedRequest,
        @Param('id') id: string,
        @Body() dto: MuteConversationDto,
    ) {
        return this.messagesService.setMuted(request.user.userId, id, dto.muted);
    }

    // JSON cho tin chữ, multipart (trường `image`) khi kèm ảnh.
    @Post(':id/messages')
    @UseInterceptors(FileInterceptor('image'))
    send(
        @Request() request: AuthedRequest,
        @Param('id') id: string,
        @Body() dto: SendMessageDto,
        @UploadedFile() image?: Express.Multer.File,
    ) {
        return this.messagesService.send(request.user.userId, id, dto, image);
    }

    @Post(':id/read')
    markRead(@Request() request: AuthedRequest, @Param('id') id: string) {
        return this.messagesService.markRead(request.user.userId, id);
    }

    // Tin nhắn chờ: chấp nhận / xóa (người mở không được báo).
    @Post(':id/accept')
    accept(@Request() request: AuthedRequest, @Param('id') id: string) {
        return this.messagesService.accept(request.user.userId, id);
    }

    @Post(':id/decline')
    decline(@Request() request: AuthedRequest, @Param('id') id: string) {
        return this.messagesService.decline(request.user.userId, id);
    }

    // Người nhận chặn người ẩn danh của hội thoại này.
    @Post(':id/close')
    close(@Request() request: AuthedRequest, @Param('id') id: string) {
        return this.messagesService.closeAnonymous(request.user.userId, id);
    }

    // Người ẩn danh tự tiết lộ danh tính.
    @Post(':id/reveal')
    reveal(@Request() request: AuthedRequest, @Param('id') id: string) {
        return this.messagesService.reveal(request.user.userId, id);
    }
}
