import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../database/database.module';
import { ParentEngagementNotificationsModule } from '../parent-engagement-notifications/parent-engagement-notifications.module';

import { BehaviorController } from './behavior.controller';
import { BehaviorService } from './behavior.service';


@Module({
  imports: [ParentEngagementNotificationsModule, DatabaseModule],
  controllers: [BehaviorController],
  providers: [BehaviorService],
  exports: [BehaviorService],
})
export class BehaviorModule {}
