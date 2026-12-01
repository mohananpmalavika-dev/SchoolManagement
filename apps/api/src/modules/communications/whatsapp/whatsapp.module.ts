import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { BullModule } from '@nestjs/bull';
import { DatabaseModule } from '../../../database/database.module';
import { EncryptionUtil } from '../../../common/utils/encryption.util';
import { WhatsAppService } from './whatsapp.service';
import { WhatsAppController } from './whatsapp.controller';
import { FeeReminderService } from './notifications/fee-reminder.service';
import { FeeReminderController } from './notifications/fee-reminder.controller';
import { AttendanceAlertService } from './notifications/attendance-alert.service';
import { AttendanceAlertController } from './notifications/attendance-alert.controller';
import { ReportCardService } from './notifications/report-card.service';
import { ReportCardController } from './notifications/report-card.controller';
import { WhatsAppSchedulerService } from './scheduler/whatsapp-scheduler.service';
import { WhatsAppSchedulerController } from './scheduler/whatsapp-scheduler.controller';
import { WhatsAppQueueProcessor, WHATSAPP_QUEUE } from './scheduler/whatsapp-queue.processor';
import { WhatsAppSettingsService } from './settings/whatsapp-settings.service';
import { WhatsAppSettingsController } from './settings/whatsapp-settings.controller';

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
