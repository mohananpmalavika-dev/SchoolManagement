import { Process, Processor } from '@nestjs/bull';
import { Logger } from '@nestjs/common';
import { Job } from 'bull';

import { TenantService } from '../../../../database/tenant.service';
import { AttendanceAlertService } from '../notifications/attendance-alert.service';
import { FeeReminderService } from '../notifications/fee-reminder.service';
import { ReportCardService } from '../notifications/report-card.service';
import { WhatsAppService } from '../whatsapp.service';

export const WHATSAPP_QUEUE = 'whatsapp-notifications';

export interface WhatsAppJobData {
  type: 'fee-reminder' | 'attendance-alert' | 'report-card' | 'custom';
  tenantId: string;
  payload: any;
  language?: 'en' | 'hi' | 'ml';
}

@Processor(WHATSAPP_QUEUE)
export class WhatsAppQueueProcessor {
  private readonly logger = new Logger(WhatsAppQueueProcessor.name);

  constructor(
    private readonly whatsAppService: WhatsAppService,
    private readonly feeReminderService: FeeReminderService,
    private readonly attendanceAlertService: AttendanceAlertService,
    private readonly reportCardService: ReportCardService,
    private readonly tenants: TenantService,
  ) {}

  private runInTenant<T>(job: Job<WhatsAppJobData>, fn: () => Promise<T>): Promise<T> {
    if (!job.data?.tenantId) {
      throw new Error('WhatsApp queue job missing tenantId');
    }
    return this.tenants.run(async () => {
      this.tenants.setTenantId(job.data.tenantId);
      return fn();
    });
  }

  @Process('send-fee-reminders')
  async handleFeeReminders(job: Job<WhatsAppJobData>) {
    return this.runInTenant(job, async () => {
      const { payload, language } = job.data;
      const result = await this.feeReminderService.sendFeeReminders({
        ...payload,
        language: language || 'en',
      });
      this.logger.log(`Fee reminders completed: ${result.successful}/${result.totalProcessed} successful`);
      return result;
    });
  }

  @Process('send-attendance-alerts')
  async handleAttendanceAlerts(job: Job<WhatsAppJobData>) {
    return this.runInTenant(job, async () => {
      const { payload, language } = job.data;
      const result = await this.attendanceAlertService.sendAttendanceAlerts({
        ...payload,
        date: payload?.date ? new Date(payload.date) : undefined,
        language: language || 'en',
      });
      this.logger.log(`Attendance alerts completed: ${result.successful}/${result.totalProcessed} successful`);
      return result;
    });
  }

  @Process('send-daily-attendance-summary')
  async handleDailyAttendanceSummary(job: Job<WhatsAppJobData>) {
    return this.runInTenant(job, async () => {
      const { payload, language } = job.data;
      const result = await this.attendanceAlertService.sendDailyAttendanceSummary(
        payload?.date ? new Date(payload.date) : new Date(),
        language || 'en',
      );
      this.logger.log(`Daily attendance summary completed: ${result.successful}/${result.totalProcessed} successful`);
      return result;
    });
  }

  @Process('send-report-cards')
  async handleReportCards(job: Job<WhatsAppJobData>) {
    return this.runInTenant(job, async () => {
      const { payload, language } = job.data;
      const result = await this.reportCardService.sendReportCards({
        ...payload,
        language: language || 'en',
      });
      this.logger.log(`Report cards delivery completed: ${result.successful}/${result.totalProcessed} successful`);
      return result;
    });
  }

  @Process('send-custom-message')
  async handleCustomMessage(job: Job<WhatsAppJobData>) {
    const { payload } = job.data;
    const result = await this.whatsAppService.sendMessage({
      to: payload.to,
      body: payload.message,
      mediaUrl: payload.mediaUrl,
    });
    return { success: !!result, messageId: result?.sid };
  }

  @Process('send-bulk-messages')
  async handleBulkMessages(job: Job<WhatsAppJobData>) {
    const { payload } = job.data;
    const results = await this.whatsAppService.sendBulkMessages(payload.messages);
    const successCount = results.filter((r) => r !== null).length;
    return {
      total: results.length,
      successful: successCount,
      failed: results.length - successCount,
    };
  }
}
