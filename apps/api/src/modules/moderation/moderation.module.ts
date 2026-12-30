import { Global, Module } from '@nestjs/common';

import { NotificationsModule } from '../notifications/notifications.module';
import { StorageModule } from '../storage/storage.module';
import { ContentIntelligenceService } from './content-intelligence.service';
import { ImageModerationService } from './image-moderation.service';

// Global: một phiên ONNX dùng chung cho mọi module (nạp mô hình một lần).
@Global()
@Module({
    imports: [StorageModule, NotificationsModule],
    providers: [ImageModerationService, ContentIntelligenceService],
    exports: [ImageModerationService, ContentIntelligenceService],
})
export class ModerationModule { }
