import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../database/database.module';
import { ActivityFeedModule } from '../activity-feed/activity-feed.module';
import { BehaviorModule } from '../behavior/behavior.module';
import { BookingsModule } from '../bookings/bookings.module';
import { HomeworkModule } from '../homework/homework.module';
import { MediaModule } from '../media/media.module';

import { ParentPortalController } from './parent-portal.controller';
import { ParentPortalService } from './parent-portal.service';

@Module({
  imports: [
    DatabaseModule,
    ActivityFeedModule,
    MediaModule,
    BehaviorModule,
    HomeworkModule,
    BookingsModule,
  ],
  controllers: [ParentPortalController],
  providers: [ParentPortalService],
  exports: [ParentPortalService],
})
export class ParentPortalModule {}
