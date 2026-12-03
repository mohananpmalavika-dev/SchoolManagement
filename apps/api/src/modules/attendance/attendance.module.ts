import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';

import { RedisService } from '../../common/services/redis.service';
import { DatabaseModule } from '../../database/database.module';
import { ParentEngagementNotificationsModule } from '../parent-engagement-notifications/parent-engagement-notifications.module';

import { AttendanceController } from './attendance.controller';
import { AttendanceService } from './attendance.service';
import { QRAttendanceService } from './services/qr-attendance.service';


@Module({
  imports: [ParentEngagementNotificationsModule,
    DatabaseModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => ({
        secret: configService.get<string>('JWT_SECRET'),
      }),
      inject: [ConfigService],
    }),
  ],
  controllers: [AttendanceController],
  providers: [AttendanceService, QRAttendanceService, RedisService],
  exports: [AttendanceService, QRAttendanceService],
})
export class AttendanceModule {}

