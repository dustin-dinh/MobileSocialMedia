import { Module } from '@nestjs/common';

import { PrismaModule } from '../../prisma/prisma.module';
import { RecommendationService } from './recommendation.service';
import { UserProfileTrackerService } from './user-profile-tracker.service';

@Module({
    imports: [PrismaModule],
    providers: [UserProfileTrackerService, RecommendationService],
    exports: [UserProfileTrackerService, RecommendationService],
})
export class PersonalizationModule { }
