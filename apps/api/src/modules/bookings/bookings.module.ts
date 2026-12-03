import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../database/database.module';
import { ParentEngagementNotificationsModule } from '../parent-engagement-notifications/parent-engagement-notifications.module';

import { BookingsController } from './bookings.controller';
import { BookingsService } from './bookings.service';


@Module({
  imports: [ParentEngagementNotificationsModule, DatabaseModule],
  controllers: [BookingsController],
  providers: [BookingsService],
  exports: [BookingsService],
})
export class BookingsModule {}
