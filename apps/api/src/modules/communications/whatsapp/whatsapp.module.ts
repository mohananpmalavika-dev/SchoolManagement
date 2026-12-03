import { BullModule } from '@nestjs/bull';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { EncryptionUtil } from '../../../common/utils/encryption.util';
import { DatabaseModule } from '../../../database/database.module';

import { AttendanceAlertController } from './notifications/attendance-alert.controller';
import { AttendanceAlertService } from './notifications/attendance-alert.service';
import { FeeReminderController } from './notifications/fee-reminder.controller';
import { FeeReminderService } from './notifications/fee-reminder.service';
import { ReportCardController } from './notifications/report-card.controller';
import { ReportCardService } from './notifications/report-card.service';
import { WhatsAppQueueProcessor, WHATSAPP_QUEUE } from './scheduler/whatsapp-queue.processor';
import { WhatsAppSchedulerController } from './scheduler/whatsapp-scheduler.controller';
import { WhatsAppSchedulerService } from './scheduler/whatsapp-scheduler.service';
import { WhatsAppSettingsController } from './settings/whatsapp-settings.controller';
import { WhatsAppSettingsService } from './settings/whatsapp-settings.service';
import { WhatsAppController } from './whatsapp.controller';
import { WhatsAppService } from './whatsapp.service';

@Module({
  imports: [
    ConfigModule,
    DatabaseModule,
    BullModule.registerQueue({
      name: WHATSAPP_QUEUE,
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 2000,
        },
        removeOnComplete: 100,
        removeOnFail: 500,
      },
    }),
  ],
  controllers: [
    WhatsAppController,
    FeeReminderController,
    AttendanceAlertController,
    ReportCardController,
    WhatsAppSchedulerController,
    WhatsAppSettingsController,
  ],
  providers: [
    WhatsAppService,
    FeeReminderService,
    AttendanceAlertService,
    ReportCardService,
    WhatsAppSchedulerService,
    WhatsAppSettingsService,
    WhatsAppQueueProcessor,
    EncryptionUtil,
  ],
  exports: [
    WhatsAppService,
    FeeReminderService,
    AttendanceAlertService,
    ReportCardService,
    WhatsAppSchedulerService,
    WhatsAppSettingsService,
  ],
})
export class WhatsAppModule { }
