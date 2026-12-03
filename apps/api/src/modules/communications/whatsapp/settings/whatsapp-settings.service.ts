import { Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';

import { EncryptionUtil } from '../../../../common/utils/encryption.util';
import { PrismaService } from '../../../../database/prisma.service';
import { TenantService } from '../../../../database/tenant.service';

export interface WhatsAppSettings {
  id: string;
  enabled: boolean;
  accountSid: string;
  authToken: string;
  whatsappNumber: string;
  defaultLanguage: 'en' | 'hi' | 'ml';
  autoSendFeeReminders: boolean;
  autoSendAttendanceAlerts: boolean;
  autoSendReportCards: boolean;
  feeReminderSchedule: string;
  attendanceAlertSchedule: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface MessageTemplate {
  id: string;
  name: string;
  type: 'FEE_REMINDER' | 'ATTENDANCE_ALERT' | 'REPORT_CARD' | 'CUSTOM';
  language: 'en' | 'hi' | 'ml';
  content: string;
  variables: string[];
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const SETTINGS_ENTITY_TYPE = 'whatsapp_settings';
const SETTINGS_ACTION = 'WHATSAPP_SETTINGS_UPDATED';

@Injectable()
export class WhatsAppSettingsService {
  private readonly logger = new Logger(WhatsAppSettingsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantService: TenantService,
    @Optional() private readonly encryption?: EncryptionUtil,
  ) {}

  async getSettings(): Promise<WhatsAppSettings | null> {
    const tenantId = this.tenantService.requireTenantContext();
    const record = await this.prisma.auditLog.findFirst({
      where: { tenantId, entityType: SETTINGS_ENTITY_TYPE, entityId: tenantId, action: SETTINGS_ACTION },
      orderBy: { createdAt: 'desc' },
    });
    if (!record) return null;
    const raw = (record.changes as Record<string, any>) || {};
    return {
      id: record.id,
      enabled: Boolean(raw.enabled),
      accountSid: String(raw.accountSid || ''),
      authToken: raw.authTokenEncrypted ? '********' : '',
      whatsappNumber: String(raw.whatsappNumber || ''),
      defaultLanguage: (raw.defaultLanguage as 'en' | 'hi' | 'ml') || 'en',
      autoSendFeeReminders: Boolean(raw.autoSendFeeReminders),
      autoSendAttendanceAlerts: Boolean(raw.autoSendAttendanceAlerts),
      autoSendReportCards: Boolean(raw.autoSendReportCards),
      feeReminderSchedule: String(raw.feeReminderSchedule || '0 9 * * *'),
      attendanceAlertSchedule: String(raw.attendanceAlertSchedule || '0 11 * * 1-5'),
      createdAt: record.createdAt,
      updatedAt: record.createdAt,
    };
  }

  async updateSettings(data: Partial<WhatsAppSettings>, userId: string): Promise<WhatsAppSettings> {
    const tenantId = this.tenantService.requireTenantContext();
    const previousRecord = await this.prisma.auditLog.findFirst({
      where: { tenantId, entityType: SETTINGS_ENTITY_TYPE, entityId: tenantId, action: SETTINGS_ACTION },
      orderBy: { createdAt: 'desc' },
    });
    const prev = (previousRecord?.changes as Record<string, any>) || {};

    let encryptedToken = prev.authTokenEncrypted || '';
    if (data.authToken && data.authToken !== '********') {
      encryptedToken = this.encryption ? await this.encryption.encrypt(data.authToken) : '';
    }

    const nextPayload = {
      enabled: data.enabled ?? prev.enabled ?? false,
      accountSid: data.accountSid ?? prev.accountSid ?? '',
      authTokenEncrypted: encryptedToken,
      whatsappNumber: data.whatsappNumber ?? prev.whatsappNumber ?? '',
      defaultLanguage: data.defaultLanguage ?? prev.defaultLanguage ?? 'en',
      autoSendFeeReminders: data.autoSendFeeReminders ?? prev.autoSendFeeReminders ?? false,
      autoSendAttendanceAlerts: data.autoSendAttendanceAlerts ?? prev.autoSendAttendanceAlerts ?? false,
      autoSendReportCards: data.autoSendReportCards ?? prev.autoSendReportCards ?? false,
      feeReminderSchedule: data.feeReminderSchedule ?? prev.feeReminderSchedule ?? '0 9 * * *',
      attendanceAlertSchedule: data.attendanceAlertSchedule ?? prev.attendanceAlertSchedule ?? '0 11 * * 1-5',
    };

    const created = await this.prisma.auditLog.create({
      data: {
        tenantId,
        userId,
        action: SETTINGS_ACTION,
        entityType: SETTINGS_ENTITY_TYPE,
        entityId: tenantId,
        changes: nextPayload,
      },
    });

    this.logger.log(`WhatsApp settings updated for tenant ${tenantId}`);
    return {
      id: created.id,
      enabled: nextPayload.enabled,
      accountSid: nextPayload.accountSid,
      authToken: nextPayload.authTokenEncrypted ? '********' : '',
      whatsappNumber: nextPayload.whatsappNumber,
      defaultLanguage: nextPayload.defaultLanguage,
      autoSendFeeReminders: nextPayload.autoSendFeeReminders,
      autoSendAttendanceAlerts: nextPayload.autoSendAttendanceAlerts,
      autoSendReportCards: nextPayload.autoSendReportCards,
      feeReminderSchedule: nextPayload.feeReminderSchedule,
      attendanceAlertSchedule: nextPayload.attendanceAlertSchedule,
      createdAt: created.createdAt,
      updatedAt: created.createdAt,
    };
  }

  private mapTemplate(row: any): MessageTemplate {
    const vars = row.variables && typeof row.variables === 'object' && !Array.isArray(row.variables)
      ? (row.variables.list as string[] || [])
      : Array.isArray(row.variables)
        ? (row.variables as string[])
        : [];
    const language = (row.variables && typeof row.variables === 'object' && !Array.isArray(row.variables)
      ? row.variables.language
      : undefined) || 'en';
    return {
      id: row.id,
      name: row.name,
      type: (row.messageType as MessageTemplate['type']) || 'CUSTOM',
      language: language as MessageTemplate['language'],
      content: row.body,
      variables: vars,
      isActive: row.isActive,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  async getTemplates(type?: string, language?: 'en' | 'hi' | 'ml'): Promise<MessageTemplate[]> {
    const tenantId = this.tenantService.requireTenantContext();
    const rows = await this.prisma.messageTemplate.findMany({
      where: {
        tenantId,
        channels: { has: 'WHATSAPP' },
        ...(type ? { messageType: type } : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
    const mapped = rows.map((row) => this.mapTemplate(row));
    return language ? mapped.filter((t) => t.language === language) : mapped;
  }

  async getTemplate(id: string): Promise<MessageTemplate> {
    const tenantId = this.tenantService.requireTenantContext();
    const template = await this.prisma.messageTemplate.findFirst({ where: { id, tenantId } });
    if (!template) throw new NotFoundException('Template not found');
    return this.mapTemplate(template);
  }

  async createTemplate(data: {
    name: string;
    type: 'FEE_REMINDER' | 'ATTENDANCE_ALERT' | 'REPORT_CARD' | 'CUSTOM';
    language: 'en' | 'hi' | 'ml';
    content: string;
    variables?: string[];
  }): Promise<MessageTemplate> {
    const tenantId = this.tenantService.requireTenantContext();
    const extractedVariables = data.variables || this.extractVariables(data.content);
    const created = await this.prisma.messageTemplate.create({
      data: {
        tenantId,
        name: data.name,
        messageType: data.type,
        subject: data.name,
        body: data.content,
        channels: ['WHATSAPP'],
        variables: { list: extractedVariables, language: data.language },
        isActive: true,
      },
    });
    return this.mapTemplate(created);
  }

  async updateTemplate(id: string, data: Partial<MessageTemplate>): Promise<MessageTemplate> {
    const tenantId = this.tenantService.requireTenantContext();
    const existing = await this.prisma.messageTemplate.findFirst({ where: { id, tenantId } });
    if (!existing) throw new NotFoundException('Template not found');

    const mappedExisting = this.mapTemplate(existing);
    const nextVars = data.content ? this.extractVariables(data.content) : data.variables ?? mappedExisting.variables;
    const nextLang = data.language ?? mappedExisting.language;

    const updated = await this.prisma.messageTemplate.update({
      where: { id },
      data: {
        ...(data.name !== undefined ? { name: data.name, subject: data.name } : {}),
        ...(data.type !== undefined ? { messageType: data.type } : {}),
        ...(data.content !== undefined ? { body: data.content } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
        variables: { list: nextVars, language: nextLang },
      },
    });
    return this.mapTemplate(updated);
  }

  async deleteTemplate(id: string): Promise<void> {
    const tenantId = this.tenantService.requireTenantContext();
    const template = await this.prisma.messageTemplate.findFirst({ where: { id, tenantId } });
    if (!template) throw new NotFoundException('Template not found');
    await this.prisma.messageTemplate.delete({ where: { id } });
  }

  async toggleTemplate(id: string): Promise<MessageTemplate> {
    const tenantId = this.tenantService.requireTenantContext();
    const template = await this.prisma.messageTemplate.findFirst({ where: { id, tenantId } });
    if (!template) throw new NotFoundException('Template not found');
    const updated = await this.prisma.messageTemplate.update({
      where: { id },
      data: { isActive: !template.isActive },
    });
    return this.mapTemplate(updated);
  }

  async getCommunicationLogs(filters?: {
    type?: string;
    status?: string;
    startDate?: Date;
    endDate?: Date;
    limit?: number;
  }): Promise<any[]> {
    const tenantId = this.tenantService.requireTenantContext();
    const where: any = {
      communication: { tenantId },
      channel: filters?.type || 'WHATSAPP',
    };
    if (filters?.status) where.status = filters.status;
    if (filters?.startDate || filters?.endDate) {
      where.sentAt = {};
      if (filters.startDate) where.sentAt.gte = filters.startDate;
      if (filters.endDate) where.sentAt.lte = filters.endDate;
    }
    return this.prisma.communicationLog.findMany({
      where,
      include: { communication: { select: { messageType: true, subject: true } } },
      orderBy: { sentAt: 'desc' },
      take: filters?.limit || 100,
    });
  }

  async getStatistics(startDate?: Date, endDate?: Date): Promise<any> {
    const tenantId = this.tenantService.requireTenantContext();
    const where: any = {
      channel: 'WHATSAPP',
      communication: { tenantId },
    };
    if (startDate || endDate) {
      where.sentAt = {};
      if (startDate) where.sentAt.gte = startDate;
      if (endDate) where.sentAt.lte = endDate;
    }

    const [total, sent, failed, byComm] = await Promise.all([
      this.prisma.communicationLog.count({ where }),
      this.prisma.communicationLog.count({ where: { ...where, status: 'SENT' } }),
      this.prisma.communicationLog.count({ where: { ...where, status: 'FAILED' } }),
      this.prisma.communication.groupBy({
        by: ['messageType'],
        where: {
          tenantId,
          channel: 'WHATSAPP',
          ...(startDate || endDate ? { sentAt: where.sentAt } : {}),
        },
        _count: true,
      }),
    ]);

    return {
      total,
      sent,
      failed,
      successRate: total > 0 ? ((sent / total) * 100).toFixed(2) : '0.00',
      byType: byComm.map((item) => ({ type: item.messageType, count: item._count })),
    };
  }

  async createDefaultTemplates(): Promise<void> {
    const defaults = [
      {
        name: 'Fee Reminder - English',
        type: 'FEE_REMINDER' as const,
        language: 'en' as const,
        content: '🏫 *School Fee Reminder*\n\nDear Parent,\n\nStudent: *{studentName}*\nClass: *{className}*\nTerm: *{termName}*\n\nOutstanding Amount: *{amount}*\nDue Date: *{dueDate}*\nInvoice Number: {invoiceNumber}\n\nThank you',
      },
      {
        name: 'Absence Alert - English',
        type: 'ATTENDANCE_ALERT' as const,
        language: 'en' as const,
        content: '🏫 *Attendance Alert*\n\nDear Parent,\n\nStudent: *{studentName}*\nClass: *{className}*\nDate: *{date}*\n\n⚠️ Your child was marked absent today.\n\nThank you',
      },
      {
        name: 'Report Card Ready - English',
        type: 'REPORT_CARD' as const,
        language: 'en' as const,
        content: '📊 *Report Card Ready*\n\nDear Parent,\n\nStudent: *{studentName}*\nClass: *{className}*\nTerm: *{termName}*\n\nPercentage: {percentage}%\nGrade: *{grade}*\n\nCongratulations! 🎉',
      },
    ];

    for (const template of defaults) {
      await this.createTemplate(template);
    }
  }

  private extractVariables(content: string): string[] {
    const regex = /\{([a-zA-Z0-9_]+)\}/g;
    const variables: string[] = [];
    let match;
    while ((match = regex.exec(content)) !== null) {
      if (!variables.includes(match[1])) variables.push(match[1]);
    }
    return variables;
  }
}
