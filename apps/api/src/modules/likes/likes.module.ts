import { Module } from '@nestjs/common';
import { LikesController } from './likes.controller';
import { LikesService } from './likes.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { PersonalizationModule } from '../personalization/personalization.module';

@Module({
  controllers: [LikesController],
  providers: [LikesService],
  imports: [NotificationsModule, PersonalizationModule],
})
export class LikesModule { }
