import { InjectQueue } from '@nestjs/bull';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Queue } from 'bull';

import { PrismaService } from '../../../../database/prisma.service';
import { TenantService } from '../../../../database/tenant.service';
import { WhatsAppSettingsService } from '../settings/whatsapp-settings.service';

import { WHATSAPP_QUEUE, WhatsAppJobData } from './whatsapp-queue.processor';

@Injectable()
export class WhatsAppSchedulerService {
  private readonly logger = new Logger(WhatsAppSchedulerService.name);
  private schedulerEnabled: boolean;

  constructor(
    @InjectQueue(WHATSAPP_QUEUE) private whatsappQueue: Queue,
    private configService: ConfigService,
    private prisma: PrismaService,
    private tenants: TenantService,
    private settingsService: WhatsAppSettingsService,
  ) {
    this.schedulerEnabled =
      this.configService.get('WHATSAPP_SCHEDULER_ENABLED', 'true') === 'true';
  }

  private resolveTenantId(): string {
    return this.tenants.requireTenantContext();
  }

  async scheduleFeeReminders(
    payload: any,
    options?: { delay?: number; priority?: number; language?: 'en' | 'hi' | 'ml'; tenantId?: string },
  ): Promise<string> {
    const tenantId = options?.tenantId || this.resolveTenantId();
    const job = await this.whatsappQueue.add(
      'send-fee-reminders',
      {
        type: 'fee-reminder',
        tenantId,
        payload,
        language: options?.language || 'en',
      } as WhatsAppJobData,
      {
        delay: options?.delay,
        priority: options?.priority || 5,
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
      },
    );

    this.logger.log(`Scheduled fee reminders job: ${job.id}`);
    return job.id.toString();
  }

  async scheduleAttendanceAlerts(
    payload: any,
    options?: { delay?: number; priority?: number; language?: 'en' | 'hi' | 'ml'; tenantId?: string },
  ): Promise<string> {
    const tenantId = options?.tenantId || this.resolveTenantId();
    const job = await this.whatsappQueue.add(
      'send-attendance-alerts',
      {
        type: 'attendance-alert',
        tenantId,
        payload,
        language: options?.language || 'en',
      } as WhatsAppJobData,
      {
        delay: options?.delay,
        priority: options?.priority || 5,
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
      },
    );

    this.logger.log(`Scheduled attendance alerts job: ${job.id}`);
    return job.id.toString();
  }

  async scheduleReportCards(
    payload: any,
    options?: { delay?: number; priority?: number; language?: 'en' | 'hi' | 'ml'; tenantId?: string },
  ): Promise<string> {
    const tenantId = options?.tenantId || this.resolveTenantId();
    const job = await this.whatsappQueue.add(
      'send-report-cards',
      {
        type: 'report-card',
        tenantId,
        payload,
        language: options?.language || 'en',
      } as WhatsAppJobData,
      {
        delay: options?.delay,
        priority: options?.priority || 5,
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
      },
    );

    this.logger.log(`Scheduled report cards job: ${job.id}`);
    return job.id.toString();
  }

  async scheduleCustomMessage(
    payload: { to: string; message: string; mediaUrl?: string },
    options?: { delay?: number; priority?: number; tenantId?: string },
  ): Promise<string> {
    const tenantId = options?.tenantId || this.resolveTenantId();
    const job = await this.whatsappQueue.add(
      'send-custom-message',
      {
        type: 'custom',
        tenantId,
        payload,
      } as WhatsAppJobData,
      {
        delay: options?.delay,
        priority: options?.priority || 5,
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
      },
    );

    this.logger.log(`Scheduled custom message job: ${job.id}`);
    return job.id.toString();
  }

  async getJobStatus(jobId: string): Promise<any> {
    const tenantId = this.resolveTenantId();
    const job = await this.whatsappQueue.getJob(jobId);

    if (!job || (job.data?.tenantId && job.data.tenantId !== tenantId)) {
      return { error: 'Job not found' };
    }

    const state = await job.getState();
    const progress = job.progress();
    const result = job.returnvalue;

    return {
      id: job.id,
      state,
      progress,
      result,
      attemptsMade: job.attemptsMade,
      timestamp: job.timestamp,
      processedOn: job.processedOn,
      finishedOn: job.finishedOn,
      failedReason: job.failedReason,
    };
  }

  async cancelJob(jobId: string): Promise<boolean> {
    const tenantId = this.resolveTenantId();
    const job = await this.whatsappQueue.getJob(jobId);
    if (!job || (job.data?.tenantId && job.data.tenantId !== tenantId)) {
      return false;
    }

    await job.remove();
    this.logger.log(`Cancelled job: ${jobId}`);
    return true;
  }

  async getQueueStats(): Promise<any> {
    const [waiting, active, completed, failed, delayed] = await Promise.all([
      this.whatsappQueue.getWaitingCount(),
      this.whatsappQueue.getActiveCount(),
      this.whatsappQueue.getCompletedCount(),
      this.whatsappQueue.getFailedCount(),
      this.whatsappQueue.getDelayedCount(),
    ]);

    return {
      waiting,
      active,
      completed,
      failed,
      delayed,
      total: waiting + active + completed + failed + delayed,
    };
  }

  private async forEachActiveTenant(
    fn: (tenantId: string, settings: NonNullable<Awaited<ReturnType<WhatsAppSettingsService['getSettings']>>>) => Promise<void>,
  ) {
    const activeTenants = await this.prisma.tenant.findMany({
      where: { status: { in: ['ACTIVE', 'TRIAL'] } },
      select: { id: true },
    });
    for (const tenant of activeTenants) {
      await this.tenants.run(async () => {
        this.tenants.setTenantId(tenant.id);
        const settings = await this.settingsService.getSettings();
        if (settings?.enabled) {
          await fn(tenant.id, settings);
        }
      });
    }
  }

  @Cron('0 9 * * *', { name: 'send-overdue-fee-reminders', timeZone: 'Asia/Kolkata' })
  async handleOverdueFeeReminders() {
    if (!this.schedulerEnabled) return;
    await this.forEachActiveTenant(async (tenantId, settings) => {
      if (!settings.autoSendFeeReminders) return;
      await this.scheduleFeeReminders(
        { overdueOnly: true },
        { priority: 8, language: settings.defaultLanguage, tenantId },
      );
    });
  }

  @Cron('0 10 * * *', { name: 'send-upcoming-fee-reminders', timeZone: 'Asia/Kolkata' })
  async handleUpcomingFeeReminders() {
    if (!this.schedulerEnabled) return;
    await this.forEachActiveTenant(async (tenantId, settings) => {
      if (!settings.autoSendFeeReminders) return;
      await this.scheduleFeeReminders(
        { daysBeforeDue: 7 },
        { priority: 6, language: settings.defaultLanguage, tenantId },
      );
    });
  }

  @Cron('0 16 * * 1-5', { name: 'send-daily-attendance-summary', timeZone: 'Asia/Kolkata' })
  async handleDailyAttendanceSummary() {
    if (!this.schedulerEnabled) return;
    await this.forEachActiveTenant(async (tenantId, settings) => {
      if (!settings.autoSendAttendanceAlerts) return;
      await this.whatsappQueue.add(
        'send-daily-attendance-summary',
        {
          type: 'attendance-alert',
          tenantId,
          language: settings.defaultLanguage,
          payload: { date: new Date() },
        } as WhatsAppJobData,
        { priority: 7, attempts: 3 },
      );
    });
  }

  @Cron('0 11 * * 1-5', { name: 'send-absence-alerts', timeZone: 'Asia/Kolkata' })
  async handleAbsenceAlerts() {
    if (!this.schedulerEnabled) return;
    await this.forEachActiveTenant(async (tenantId, settings) => {
      if (!settings.autoSendAttendanceAlerts) return;
      await this.scheduleAttendanceAlerts(
        { status: 'ABSENT', date: new Date() },
        { priority: 9, language: settings.defaultLanguage, tenantId },
      );
    });
  }

  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT, { name: 'cleanup-old-jobs', timeZone: 'Asia/Kolkata' })
  async handleJobCleanup() {
    try {
      const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
      await this.whatsappQueue.clean(sevenDaysAgo, 'completed');
      const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
      await this.whatsappQueue.clean(thirtyDaysAgo, 'failed');
    } catch (error) {
      this.logger.error('Failed to cleanup old jobs', error);
    }
  }

  getScheduledJobs(): Array<{ name: string; nextRun: string; enabled: boolean }> {
    return [
      { name: 'Overdue Fee Reminders', nextRun: 'Daily at 9:00 AM (IST)', enabled: this.schedulerEnabled },
      { name: 'Upcoming Fee Reminders (7 days)', nextRun: 'Daily at 10:00 AM (IST)', enabled: this.schedulerEnabled },
      { name: 'Daily Attendance Summary', nextRun: 'Weekdays at 4:00 PM (IST)', enabled: this.schedulerEnabled },
      { name: 'Absence Alerts', nextRun: 'Weekdays at 11:00 AM (IST)', enabled: this.schedulerEnabled },
      { name: 'Job Cleanup', nextRun: 'Daily at Midnight (IST)', enabled: true },
    ];
  }
}
