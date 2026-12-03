import { Injectable, Logger } from '@nestjs/common';

import { PrismaService } from '../../../../database/prisma.service';
import { TenantService } from '../../../../database/tenant.service';
import { extractPrimaryGuardianPhone, recordWhatsAppDelivery } from '../whatsapp-helpers';
import { WhatsAppService } from '../whatsapp.service';

export interface AttendanceAlertOptions {
  date?: Date;
  classId?: string;
  studentId?: string;
  status?: 'ABSENT' | 'LATE' | 'EXCUSED' | 'ALL';
  language?: 'en' | 'hi' | 'ml';
}

export interface AttendanceAlertResult {
  totalProcessed: number;
  successful: number;
  failed: number;
  details: Array<{
    studentId: string;
    studentName: string;
    guardianPhone: string;
    status: string;
    success: boolean;
    error?: string;
  }>;
}

@Injectable()
export class AttendanceAlertService {
  private readonly logger = new Logger(AttendanceAlertService.name);

  constructor(
    private readonly whatsAppService: WhatsAppService,
    private readonly prisma: PrismaService,
    private readonly tenantService: TenantService,
  ) {}

  async sendAttendanceAlerts(
    options: AttendanceAlertOptions,
  ): Promise<AttendanceAlertResult> {
    const tenantId = this.tenantService.requireTenantContext();
    const language = options.language || 'en';
    const attendanceRecords = await this.getAttendanceRecords(tenantId, options);

    if (attendanceRecords.length === 0) {
      this.logger.log('No attendance records found matching the criteria');
      return { totalProcessed: 0, successful: 0, failed: 0, details: [] };
    }

    this.logger.log(`Processing ${attendanceRecords.length} attendance alerts`);
    const results: AttendanceAlertResult = {
      totalProcessed: attendanceRecords.length,
      successful: 0,
      failed: 0,
      details: [],
    };

    for (const record of attendanceRecords) {
      const studentName = `${record.student.firstName} ${record.student.lastName}`;
      try {
        const recipientPhone = extractPrimaryGuardianPhone(record.student);
        if (!recipientPhone) {
          this.logger.warn(`No contact number for student ${studentName}`);
          results.failed++;
          results.details.push({
            studentId: record.student.id,
            studentName,
            guardianPhone: 'N/A',
            status: record.status,
            success: false,
            error: 'No contact number available',
          });
          continue;
        }

        const formattedPhone = this.whatsAppService.validatePhoneNumber(recipientPhone)
          ? recipientPhone
          : this.whatsAppService.formatPhoneNumber(recipientPhone, '91');
        const message = this.buildAttendanceAlertMessage(record, language);
        const result = await this.whatsAppService.sendMessage({ to: formattedPhone, body: message });

        if (result) {
          results.successful++;
          results.details.push({
            studentId: record.student.id,
            studentName,
            guardianPhone: formattedPhone,
            status: record.status,
            success: true,
          });
          await this.logAttendanceAlert(tenantId, record.id, formattedPhone, message, true);
        } else {
          results.failed++;
          results.details.push({
            studentId: record.student.id,
            studentName,
            guardianPhone: formattedPhone,
            status: record.status,
            success: false,
            error: 'Failed to send message',
          });
          await this.logAttendanceAlert(tenantId, record.id, formattedPhone, message, false, 'Provider rejected');
        }
        await this.delay(100);
      } catch (error: any) {
        this.logger.error(`Failed to send alert for student ${record.student.firstName}`, error?.message);
        results.failed++;
        results.details.push({
          studentId: record.student.id,
          studentName,
          guardianPhone: 'N/A',
          status: record.status,
          success: false,
          error: error?.message || 'Unexpected error',
        });
      }
    }

    return results;
  }

  async sendDailyAttendanceSummary(
    date?: Date,
    language: 'en' | 'hi' | 'ml' = 'en',
  ): Promise<AttendanceAlertResult> {
    const tenantId = this.tenantService.requireTenantContext();
    const summaryDate = date || new Date();
    const startOfDay = new Date(summaryDate);
    startOfDay.setUTCHours(0, 0, 0, 0);
    const endOfDay = new Date(summaryDate);
    endOfDay.setUTCHours(23, 59, 59, 999);

    const attendanceRecords = await this.prisma.attendanceRecord.findMany({
      where: {
        tenantId,
        date: { gte: startOfDay, lte: endOfDay },
      },
      include: {
        student: {
          include: {
            currentClass: true,
            guardianLinks: {
              include: { guardian: true },
              orderBy: { isPrimary: 'desc' },
            },
          },
        },
      },
      orderBy: { date: 'desc' },
    });

    if (attendanceRecords.length === 0) {
      return { totalProcessed: 0, successful: 0, failed: 0, details: [] };
    }

    const results: AttendanceAlertResult = {
      totalProcessed: attendanceRecords.length,
      successful: 0,
      failed: 0,
      details: [],
    };

    for (const record of attendanceRecords) {
      const studentName = `${record.student.firstName} ${record.student.lastName}`;
      try {
        const guardianPhone = extractPrimaryGuardianPhone(record.student);
        if (!guardianPhone) {
          results.failed++;
          continue;
        }
        const formattedPhone = this.whatsAppService.validatePhoneNumber(guardianPhone)
          ? guardianPhone
          : this.whatsAppService.formatPhoneNumber(guardianPhone, '91');
        const message = this.buildDailySummaryMessage(record, language);
        const result = await this.whatsAppService.sendMessage({ to: formattedPhone, body: message });

        if (result) {
          results.successful++;
          results.details.push({
            studentId: record.student.id,
            studentName,
            guardianPhone: formattedPhone,
            status: record.status,
            success: true,
          });
        } else {
          results.failed++;
        }
        await this.delay(100);
      } catch (error) {
        this.logger.error('Failed to send daily summary', error);
        results.failed++;
      }
    }

    return results;
  }

  async sendInstantAlert(
    attendanceId: string,
    language: 'en' | 'hi' | 'ml' = 'en',
  ): Promise<boolean> {
    const tenantId = this.tenantService.requireTenantContext();

    const attendance = await this.prisma.attendanceRecord.findFirst({
      where: { id: attendanceId, tenantId },
      include: {
        student: {
          include: {
            currentClass: true,
            guardianLinks: {
              include: { guardian: true },
              orderBy: { isPrimary: 'desc' },
            },
          },
        },
      },
    });

    if (!attendance) {
      throw new Error('Attendance record not found');
    }
    if (attendance.status !== 'ABSENT' && attendance.status !== 'LATE') {
      return false;
    }

    const guardianPhone = extractPrimaryGuardianPhone(attendance.student);
    if (!guardianPhone) {
      this.logger.warn('No contact number for instant alert');
      return false;
    }

    const formattedPhone = this.whatsAppService.validatePhoneNumber(guardianPhone)
      ? guardianPhone
      : this.whatsAppService.formatPhoneNumber(guardianPhone, '91');
    const message = this.buildAttendanceAlertMessage(attendance, language);
    const result = await this.whatsAppService.sendMessage({ to: formattedPhone, body: message });

    if (result) {
      await this.logAttendanceAlert(tenantId, attendance.id, formattedPhone, message, true);
    }

    return !!result;
  }

  private async getAttendanceRecords(tenantId: string, options: AttendanceAlertOptions) {
    const alertDate = options.date || new Date();
    const startOfDay = new Date(alertDate);
    startOfDay.setUTCHours(0, 0, 0, 0);
    const endOfDay = new Date(alertDate);
    endOfDay.setUTCHours(23, 59, 59, 999);

    const where: any = {
      tenantId,
      date: { gte: startOfDay, lte: endOfDay },
    };

    if (options.status && options.status !== 'ALL') {
      where.status = options.status;
    } else {
      where.status = { in: ['ABSENT', 'LATE'] };
    }
    if (options.classId) {
      where.classId = options.classId;
    }
    if (options.studentId) {
      where.studentId = options.studentId;
    }

    return this.prisma.attendanceRecord.findMany({
      where,
      include: {
        student: {
          include: {
            currentClass: true,
            guardianLinks: {
              include: { guardian: true },
              orderBy: { isPrimary: 'desc' },
            },
          },
        },
      },
      orderBy: { date: 'desc' },
    });
  }

  private buildAttendanceAlertMessage(attendance: any, language: 'en' | 'hi' | 'ml'): string {
    const studentName = `${attendance.student.firstName} ${attendance.student.lastName}`;
    const className = attendance.student.currentClass?.name || 'N/A';
    const date = this.formatDate(attendance.date);
    const status = attendance.status;
    const remarks = attendance.remarks || '';

    if (language === 'ml') {
      if (status === 'ABSENT') {
        return (
          `🏫 *സ്കൂൾ ഹാജർ അറിയിപ്പ് (Absence Alert)*\n\nപ്രിയ രക്ഷിതാവേ,\n\nവിദ്യാർത്ഥി: *${studentName}*\nക്ലാസ്സ്: *${className}*\nതീയതി: *${date}*\n\n⚠️ നിങ്ങളുടെ കുട്ടി ഇന്ന് സ്കൂളിൽ ഹാജരായിട്ടില്ലെന്ന് ക്ലാസ്സ് ടീച്ചർ രേഖപ്പെടുത്തിയിട്ടുണ്ട്.\n\n` +
          (remarks ? `വിശദാംശങ്ങൾ: ${remarks}\n\n` : '') +
          `നന്ദി`
        );
      }
      if (status === 'LATE') {
        return (
          `🏫 *വൈകിയെത്തിയ വിവരം (Late Notice)*\n\nപ്രിയ രക്ഷിതാവേ,\n\nവിദ്യാർത്ഥി: *${studentName}*\nക്ലാസ്സ്: *${className}*\nതീയതി: *${date}*\n\nℹ️ നിങ്ങളുടെ കുട്ടി ഇന്ന് സ്കൂളിൽ വൈകിയാണ് എത്തിയത്.\n\n` +
          (remarks ? `കാരണം: ${remarks}\n\n` : '') +
          `നന്ദി`
        );
      }
      return `🏫 *സ്കൂൾ ഹാജർ അറിയിപ്പ്*\n\nവിദ്യാർത്ഥി: *${studentName}*\nക്ലാസ്സ്: *${className}*\nതീയതി: *${date}*\nസ്റ്റാറ്റസ്: *${status}*\n\nനന്ദി`;
    }

    if (language === 'hi') {
      if (status === 'ABSENT') {
        return (
          `🏫 *उपस्थिति सूचना*\n\nप्रिय अभिभावक,\n\nविद्यार्थी: *${studentName}*\nकक्षा: *${className}*\nदिनांक: *${date}*\n\n⚠️ आज आपका बच्चा विद्यालय में अनुपस्थित रहा है।\n\n` +
          (remarks ? `टिप्पणी: ${remarks}\n\n` : '') +
          `धन्यवाद`
        );
      }
      if (status === 'LATE') {
        return (
          `🏫 *विलंब सूचना*\n\nप्रिय अभिभावक,\n\nविद्यार्थी: *${studentName}*\nकक्षा: *${className}*\nदिनांक: *${date}*\n\nℹ️ आपका बच्चा आज विद्यालय देर से पहुँचा है।\n\n` +
          (remarks ? `टिप्पणी: ${remarks}\n\n` : '') +
          `धन्यवाद`
        );
      }
      return `🏫 *उपस्थिति सूचना*\n\nविद्यार्थी: *${studentName}*\nकक्षा: *${className}*\nदिनांक: *${date}*\nस्थिति: *${status}*\n\nधन्यवाद`;
    }

    if (status === 'ABSENT') {
      return (
        `🏫 *Attendance Alert*\n\nDear Parent,\n\nStudent: *${studentName}*\nClass: *${className}*\nDate: *${date}*\n\n⚠️ Your child was marked absent from school today.\n\n` +
        (remarks ? `Remarks: ${remarks}\n\n` : '') +
        `If this is unexpected, please contact the school.\n\nThank you`
      );
    }
    if (status === 'LATE') {
      return (
        `🏫 *Late Arrival Notice*\n\nDear Parent,\n\nStudent: *${studentName}*\nClass: *${className}*\nDate: *${date}*\n\nℹ️ Your child arrived late to school today.\n\n` +
        (remarks ? `Remarks: ${remarks}\n\n` : '') +
        `Thank you`
      );
    }
    return `🏫 *Attendance Notice*\n\nDear Parent,\n\nStudent: *${studentName}*\nClass: *${className}*\nDate: *${date}*\nStatus: *${status}*\n\nThank you`;
  }

  private buildDailySummaryMessage(attendance: any, language: 'en' | 'hi' | 'ml'): string {
    const studentName = `${attendance.student.firstName} ${attendance.student.lastName}`;
    const className = attendance.student.currentClass?.name || 'N/A';
    const date = this.formatDate(attendance.date);
    const status = attendance.status;
    const statusEmoji: Record<string, string> = { PRESENT: '✅', ABSENT: '❌', LATE: '⏰', EXCUSED: '📝' };
    const emoji = statusEmoji[status] || 'ℹ️';

    if (language === 'ml') {
      const statusText: Record<string, string> = { PRESENT: 'ഹാജർ', ABSENT: 'അവധിയാണ്', LATE: 'വൈകി എത്തി', EXCUSED: 'അവധിക്കായി അനുമതി' };
      return `🏫 *പ്രതിദിന ഹാജർ സംഗ്രഹം*\n\nവിദ്യാർത്ഥി: *${studentName}*\nക്ലാസ്സ്: *${className}*\nതീയതി: *${date}*\n\nസ്റ്റാറ്റസ്: ${emoji} *${statusText[status] || status}*\n\nനന്ദി`;
    }
    if (language === 'hi') {
      const statusText: Record<string, string> = { PRESENT: 'उपस्थित', ABSENT: 'अनुपस्थित', LATE: 'विलंबित', EXCUSED: 'स्वीकृत अवकाश' };
      return `🏫 *दैनिक उपस्थिति सारांश*\n\nविद्यार्थी: *${studentName}*\nकक्षा: *${className}*\nदिनांक: *${date}*\n\nस्थिति: ${emoji} *${statusText[status] || status}*\n\nधन्यवाद`;
    }
    return `🏫 *Daily Attendance Summary*\n\nStudent: *${studentName}*\nClass: *${className}*\nDate: *${date}*\n\nStatus: ${emoji} *${status}*\n\nThank you`;
  }

  private async logAttendanceAlert(
    tenantId: string,
    attendanceId: string,
    recipientPhone: string,
    body: string,
    success: boolean,
    errorMessage?: string,
  ): Promise<void> {
    try {
      await recordWhatsAppDelivery(this.prisma, {
        tenantId,
        messageType: 'ATTENDANCE_ALERT',
        subject: `Attendance Alert (${attendanceId})`,
        body,
        recipient: recipientPhone,
        success,
        errorMessage,
      });
    } catch (error) {
      this.logger.error('Failed to log attendance alert', error);
    }
  }

  private formatDate(date: Date): string {
    return new Date(date).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
