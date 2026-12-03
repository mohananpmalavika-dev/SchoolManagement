import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../database/database.module';
import { ParentEngagementNotificationsModule } from '../parent-engagement-notifications/parent-engagement-notifications.module';

import { ActivityFeedController } from './activity-feed.controller';
import { ActivityFeedService } from './activity-feed.service';


@Module({
  imports: [ParentEngagementNotificationsModule, DatabaseModule],
  controllers: [ActivityFeedController],
  providers: [ActivityFeedService],
  exports: [ActivityFeedService],
})
export class ActivityFeedModule {}
