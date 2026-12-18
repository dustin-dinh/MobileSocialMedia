import { Module } from '@nestjs/common';

import { PrismaModule } from '../../prisma/prisma.module';
import { UserProfileTrackerService } from './user-profile-tracker.service';

@Module({
    imports: [PrismaModule],
    providers: [UserProfileTrackerService],
    exports: [UserProfileTrackerService],
})
export class PersonalizationModule { }
