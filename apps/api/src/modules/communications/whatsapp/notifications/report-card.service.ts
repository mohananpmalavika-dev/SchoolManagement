import { Injectable, Logger } from '@nestjs/common';

import { PrismaService } from '../../../../database/prisma.service';
import { TenantService } from '../../../../database/tenant.service';
import { extractPrimaryGuardianPhone, recordWhatsAppDelivery } from '../whatsapp-helpers';
import { WhatsAppService } from '../whatsapp.service';

export interface ReportCardDeliveryOptions {
  reportCardId?: string;
  termId?: string;
  classId?: string;
  studentId?: string;
  language?: 'en' | 'hi' | 'ml';
  includeRemarks?: boolean;
}

export interface ReportCardDeliveryResult {
  totalProcessed: number;
  successful: number;
  failed: number;
  details: Array<{
    studentId: string;
    studentName: string;
    guardianPhone: string;
    success: boolean;
    error?: string;
  }>;
}

@Injectable()
export class ReportCardService {
  private readonly logger = new Logger(ReportCardService.name);

  constructor(
    private readonly whatsAppService: WhatsAppService,
    private readonly prisma: PrismaService,
    private readonly tenantService: TenantService,
  ) {}

  async sendReportCards(
    options: ReportCardDeliveryOptions,
  ): Promise<ReportCardDeliveryResult> {
    const tenantId = this.tenantService.requireTenantContext();
    const language = options.language || 'en';
    const reportCards = await this.getReportCards(tenantId, options);

    if (reportCards.length === 0) {
      return { totalProcessed: 0, successful: 0, failed: 0, details: [] };
    }

    const results: ReportCardDeliveryResult = {
      totalProcessed: reportCards.length,
      successful: 0,
      failed: 0,
      details: [],
    };

    for (const reportCard of reportCards) {
      const studentName = `${reportCard.student.firstName} ${reportCard.student.lastName}`;
      try {
        const recipientPhone = extractPrimaryGuardianPhone(reportCard.student);
        if (!recipientPhone) {
          results.failed++;
          results.details.push({
            studentId: reportCard.student.id,
            studentName,
            guardianPhone: 'N/A',
            success: false,
            error: 'No contact number available',
          });
          continue;
        }

        const formattedPhone = this.whatsAppService.validatePhoneNumber(recipientPhone)
          ? recipientPhone
          : this.whatsAppService.formatPhoneNumber(recipientPhone, '91');
        const message = this.buildReportCardMessage(reportCard, language, options.includeRemarks);
        const result = await this.whatsAppService.sendMessage({ to: formattedPhone, body: message });

        if (result) {
          results.successful++;
          results.details.push({
            studentId: reportCard.student.id,
            studentName,
            guardianPhone: formattedPhone,
            success: true,
          });
          await this.logReportCardDelivery(tenantId, reportCard.id, formattedPhone, message, true);
        } else {
          results.failed++;
          results.details.push({
            studentId: reportCard.student.id,
            studentName,
            guardianPhone: formattedPhone,
            success: false,
            error: 'Failed to send message',
          });
          await this.logReportCardDelivery(tenantId, reportCard.id, formattedPhone, message, false, 'Provider rejected');
        }
        await this.delay(100);
      } catch (error: any) {
        this.logger.error(`Failed to send report card for ${studentName}`, error?.message);
        results.failed++;
        results.details.push({
          studentId: reportCard.student.id,
          studentName,
          guardianPhone: 'N/A',
          success: false,
          error: error?.message || 'Unexpected error',
        });
      }
    }

    return results;
  }

  async sendReportCardWithPdf(
    reportCardId: string,
    pdfUrl: string,
    language: 'en' | 'hi' | 'ml' = 'en',
  ): Promise<boolean> {
    const tenantId = this.tenantService.requireTenantContext();

    const reportCard = await this.prisma.reportCard.findFirst({
      where: { id: reportCardId, tenantId },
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
        term: true,
      },
    });

    if (!reportCard) {
      throw new Error('Report card not found');
    }

    const guardianPhone = extractPrimaryGuardianPhone(reportCard.student);
    if (!guardianPhone) {
      return false;
    }

    const formattedPhone = this.whatsAppService.validatePhoneNumber(guardianPhone)
      ? guardianPhone
      : this.whatsAppService.formatPhoneNumber(guardianPhone, '91');
    const message = this.buildReportCardMessage(reportCard, language, true);
    const result = await this.whatsAppService.sendDocument(formattedPhone, message, pdfUrl);

    await this.logReportCardDelivery(
      tenantId,
      reportCard.id,
      formattedPhone,
      message,
      !!result,
      result ? undefined : 'Provider rejected',
    );
    return !!result;
  }

  async sendReportCardSummary(
    reportCardId: string,
    language: 'en' | 'hi' | 'ml' = 'en',
  ): Promise<boolean> {
    const tenantId = this.tenantService.requireTenantContext();

    const reportCard = await this.prisma.reportCard.findFirst({
      where: { id: reportCardId, tenantId },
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
        term: true,
      },
    });

    if (!reportCard) {
      throw new Error('Report card not found');
    }

    const guardianPhone = extractPrimaryGuardianPhone(reportCard.student);
    if (!guardianPhone) {
      return false;
    }

    const grades = Array.isArray(reportCard.gradeSnapshot)
      ? (reportCard.gradeSnapshot as any[])
      : await this.prisma.grade.findMany({
          where: {
            tenantId,
            studentId: reportCard.studentId,
            examination: { termId: reportCard.termId, isPublished: true },
          },
          include: { subject: true },
          orderBy: { subject: { name: 'asc' } },
        });

    const formattedPhone = this.whatsAppService.validatePhoneNumber(guardianPhone)
      ? guardianPhone
      : this.whatsAppService.formatPhoneNumber(guardianPhone, '91');
    const message = this.buildDetailedReportCardMessage({ ...reportCard, grades }, language);
    const result = await this.whatsAppService.sendMessage({ to: formattedPhone, body: message });
    await this.logReportCardDelivery(
      tenantId,
      reportCard.id,
      formattedPhone,
      message,
      !!result,
      result ? undefined : 'Provider rejected',
    );
    return !!result;
  }

  private async getReportCards(tenantId: string, options: ReportCardDeliveryOptions) {
    const where: any = {
      tenantId,
      status: { in: ['APPROVED', 'PUBLISHED'] },
    };
    if (options.reportCardId) where.id = options.reportCardId;
    if (options.termId) where.termId = options.termId;
    if (options.classId) where.classId = options.classId;
    if (options.studentId) where.studentId = options.studentId;

    return this.prisma.reportCard.findMany({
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
        term: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  private buildReportCardMessage(
    reportCard: any,
    language: 'en' | 'hi' | 'ml',
    includeRemarks: boolean = false,
  ): string {
    const studentName = `${reportCard.student.firstName} ${reportCard.student.lastName}`;
    const className = reportCard.student.currentClass?.name || 'N/A';
    const termName = reportCard.term?.name || 'Current Term';
    const percentage = Number(reportCard.overallPercentage ?? reportCard.averagePercentage ?? 0).toFixed(2);
    const grade = reportCard.overallGrade || 'N/A';
    const position = reportCard.position ?? 'N/A';
    const remarks = reportCard.classTeacherComments || reportCard.teacherComment || '';

    if (language === 'ml') {
      return (
        `📊 *പരീക്ഷാ ഫലം ലഭ്യമാണ് (Report Card)*\n\nപ്രിയ രക്ഷിതാവേ,\n\nവിദ്യാർത്ഥി: *${studentName}*\nക്ലാസ്സ്: *${className}*\nടേം: *${termName}*\n\n` +
        `📈 പരീക്ഷാ പ്രകടനം:\nശതമാനം: ${percentage}%\nഗ്രേഡ്: *${grade}*\nക്ലാസ്സ് റാങ്ക്: *${position}*\n\n` +
        (includeRemarks && remarks ? `ടീച്ചറുടെ വിലയിരുത്തൽ:\n${remarks}\n\n` : '') +
        `അഭിനന്ദനങ്ങൾ! 🎉`
      );
    }

    if (language === 'hi') {
      return (
        `📊 *प्रगति पत्र तैयार है (Report Card Ready)*\n\nप्रिय अभिभावक,\n\nविद्यार्थी: *${studentName}*\nकक्षा: *${className}*\nसत्र: *${termName}*\n\n` +
        `📈 प्रदर्शन सारांश:\nप्रतिशत: ${percentage}%\nग्रेड: *${grade}*\nस्थान: *${position}*\n\n` +
        (includeRemarks && remarks ? `शिक्षक की टिप्पणी:\n${remarks}\n\n` : '') +
        `हार्दिक बधाई! 🎉`
      );
    }

    return (
      `📊 *Report Card Ready*\n\nDear Parent,\n\nStudent: *${studentName}*\nClass: *${className}*\nTerm: *${termName}*\n\n` +
      `📈 Performance Summary:\nPercentage: ${percentage}%\nGrade: *${grade}*\nPosition: *${position}*\n\n` +
      (includeRemarks && remarks ? `Teacher's Remarks:\n${remarks}\n\n` : '') +
      `Congratulations! 🎉`
    );
  }

  private buildDetailedReportCardMessage(reportCard: any, language: 'en' | 'hi' | 'ml'): string {
    const studentName = `${reportCard.student.firstName} ${reportCard.student.lastName}`;
    const className = reportCard.student.currentClass?.name || 'N/A';
    const termName = reportCard.term?.name || 'Current Term';
    const grade = reportCard.overallGrade || 'N/A';
    const position = reportCard.position ?? 'N/A';

    let subjectBreakdown = '';
    if (Array.isArray(reportCard.grades)) {
      for (const gradeEntry of reportCard.grades) {
        const subjectName = gradeEntry.subject?.name || 'Unknown';
        const score = gradeEntry.score ?? gradeEntry.marks ?? 0;
        const total = gradeEntry.totalMarks || 100;
        const subjectGrade = gradeEntry.letterGrade || gradeEntry.grade || 'N/A';
        subjectBreakdown += `• ${subjectName}: ${score}/${total} (${subjectGrade})\n`;
      }
    }

    if (language === 'ml') {
      return `📊 *വിശദമായ പ്രോഗ്രസ് റിപ്പോർട്ട്*\n\nവിദ്യാർത്ഥി: *${studentName}*\nക്ലാസ്സ്: *${className}*\nടേം: *${termName}*\n\n📚 വിഷയാടിസ്ഥാനത്തിലുള്ള മാർക്കുകൾ:\n${subjectBreakdown}\nആകെ ഗ്രേഡ്: *${grade}*\nക്ലാസ്സ് റാങ്ക്: *${position}*\n\nമികച്ച പ്രകടനം തുടരുക! 🎓`;
    }
    if (language === 'hi') {
      return `📊 *विस्तृत प्रगति पत्र सारांश*\n\nविद्यार्थी: *${studentName}*\nकक्षा: *${className}*\nसत्र: *${termName}*\n\n📚 विषयवार अंक विवरण:\n${subjectBreakdown}\nसमग्र ग्रेड: *${grade}*\nस्थान: *${position}*\n\nबहुत बढ़िया प्रदर्शन! 🎓`;
    }
    return `📊 *Report Card Summary*\n\nStudent: *${studentName}*\nClass: *${className}*\nTerm: *${termName}*\n\n📚 Subject-wise Performance:\n${subjectBreakdown}\nOverall Grade: *${grade}*\nPosition: *${position}*\n\nWell done! 🎓`;
  }

  private async logReportCardDelivery(
    tenantId: string,
    reportCardId: string,
    recipientPhone: string,
    body: string,
    success: boolean,
    errorMessage?: string,
  ): Promise<void> {
    try {
      await recordWhatsAppDelivery(this.prisma, {
        tenantId,
        messageType: 'REPORT_CARD',
        subject: `Report Card Delivery (${reportCardId})`,
        body,
        recipient: recipientPhone,
        success,
        errorMessage,
      });
    } catch (error) {
      this.logger.error('Failed to log report card delivery', error);
    }
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
