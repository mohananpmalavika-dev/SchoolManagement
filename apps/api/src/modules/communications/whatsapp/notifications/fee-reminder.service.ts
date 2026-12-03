import { Injectable, Logger } from '@nestjs/common';

import { PrismaService } from '../../../../database/prisma.service';
import { TenantService } from '../../../../database/tenant.service';
import { extractPrimaryGuardianPhone, recordWhatsAppDelivery } from '../whatsapp-helpers';
import { WhatsAppService } from '../whatsapp.service';

export interface FeeReminderOptions {
  invoiceId?: string;
  classId?: string;
  studentId?: string;
  daysBeforeDue?: number;
  overdueOnly?: boolean;
  language?: 'en' | 'hi' | 'ml';
}

export interface FeeReminderResult {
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
export class FeeReminderService {
  private readonly logger = new Logger(FeeReminderService.name);

  constructor(
    private readonly whatsAppService: WhatsAppService,
    private readonly prisma: PrismaService,
    private readonly tenantService: TenantService,
  ) {}

  async sendFeeReminders(options: FeeReminderOptions): Promise<FeeReminderResult> {
    const tenantId = this.tenantService.requireTenantContext();
    const language = options.language || 'en';
    const invoices = await this.getInvoicesForReminder(tenantId, options);

    if (invoices.length === 0) {
      return { totalProcessed: 0, successful: 0, failed: 0, details: [] };
    }

    const defaultUpiVpa = await this.resolveTenantUpiVpa(tenantId);
    const results: FeeReminderResult = {
      totalProcessed: invoices.length,
      successful: 0,
      failed: 0,
      details: [],
    };

    for (const invoice of invoices) {
      const studentName = `${invoice.student.firstName} ${invoice.student.lastName}`;
      try {
        const recipientPhone = extractPrimaryGuardianPhone(invoice.student);
        if (!recipientPhone) {
          results.failed++;
          results.details.push({
            studentId: invoice.student.id,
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
        const upiVpa = invoice.paymentSchool?.upiVpa || defaultUpiVpa;
        const message = this.buildFeeReminderMessage(invoice, language, upiVpa);
        const result = await this.whatsAppService.sendMessage({ to: formattedPhone, body: message });

        if (result) {
          results.successful++;
          results.details.push({
            studentId: invoice.student.id,
            studentName,
            guardianPhone: formattedPhone,
            success: true,
          });
          await this.logFeeReminder(tenantId, invoice.id, formattedPhone, message, true);
        } else {
          results.failed++;
          results.details.push({
            studentId: invoice.student.id,
            studentName,
            guardianPhone: formattedPhone,
            success: false,
            error: 'Failed to send message',
          });
          await this.logFeeReminder(tenantId, invoice.id, formattedPhone, message, false, 'Provider rejected');
        }
        await this.delay(100);
      } catch (error: any) {
        this.logger.error(`Failed to send reminder for invoice ${invoice.invoiceNumber}`, error?.message);
        results.failed++;
        results.details.push({
          studentId: invoice.student.id,
          studentName,
          guardianPhone: 'N/A',
          success: false,
          error: error?.message || 'Unexpected error',
        });
      }
    }

    return results;
  }

  async sendPaymentConfirmation(
    paymentId: string,
    language: 'en' | 'hi' | 'ml' = 'en',
  ): Promise<boolean> {
    const tenantId = this.tenantService.requireTenantContext();

    const payment = await this.prisma.payment.findFirst({
      where: { id: paymentId, tenantId },
      include: {
        invoice: {
          include: {
            student: {
              include: {
                guardianLinks: {
                  include: { guardian: true },
                  orderBy: { isPrimary: 'desc' },
                },
              },
            },
          },
        },
      },
    });

    if (!payment) {
      throw new Error('Payment not found');
    }

    const guardianPhone = extractPrimaryGuardianPhone(payment.invoice?.student);
    if (!guardianPhone) {
      this.logger.warn('No contact number for payment confirmation');
      return false;
    }

    const formattedPhone = this.whatsAppService.validatePhoneNumber(guardianPhone)
      ? guardianPhone
      : this.whatsAppService.formatPhoneNumber(guardianPhone, '91');
    const message = this.buildPaymentConfirmationMessage(payment, language);
    const result = await this.whatsAppService.sendMessage({ to: formattedPhone, body: message });

    await this.logFeeReminder(
      tenantId,
      payment.invoiceId,
      formattedPhone,
      message,
      !!result,
      result ? undefined : 'Provider rejected',
    );
    return !!result;
  }

  private async resolveTenantUpiVpa(tenantId: string): Promise<string | null> {
    const account = await this.prisma.schoolPaymentAccount.findFirst({
      where: { tenantId, upiVpa: { not: null } },
      select: { upiVpa: true },
    });
    if (account?.upiVpa) return account.upiVpa;
    const school = await this.prisma.school.findFirst({
      where: { tenantId, isActive: true, upiVpa: { not: null } },
      select: { upiVpa: true },
    });
    return school?.upiVpa || null;
  }

  private async getInvoicesForReminder(tenantId: string, options: FeeReminderOptions) {
    const where: any = {
      tenantId,
      status: { notIn: ['PAID', 'CANCELLED', 'DRAFT'] },
      balanceAmount: { gt: 0 },
    };

    if (options.invoiceId) where.id = options.invoiceId;
    if (options.classId) where.student = { currentClassId: options.classId };
    if (options.studentId) where.studentId = options.studentId;

    if (options.overdueOnly) {
      where.dueDate = { lt: new Date() };
      where.status = { in: ['OVERDUE', 'PENDING', 'PARTIALLY_PAID'] };
    } else if (options.daysBeforeDue !== undefined) {
      const targetDate = new Date();
      targetDate.setDate(targetDate.getDate() + options.daysBeforeDue);
      where.dueDate = { lte: targetDate, gte: new Date() };
    }

    return this.prisma.invoice.findMany({
      where,
      include: {
        paymentSchool: { select: { upiVpa: true, name: true } },
        term: true,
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
      orderBy: { dueDate: 'asc' },
    });
  }

  private buildFeeReminderMessage(
    invoice: any,
    language: 'en' | 'hi' | 'ml',
    upiVpa: string | null,
  ): string {
    const studentName = `${invoice.student.firstName} ${invoice.student.lastName}`;
    const balanceMinor = Math.max(0, Number(invoice.balanceAmount ?? (invoice.totalAmount - invoice.paidAmount - (invoice.creditedAmount || 0))));
    const amount = this.formatAmount(balanceMinor);
    const amountRupees = (balanceMinor / 100).toFixed(2);
    const dueDate = invoice.dueDate ? this.formatDate(invoice.dueDate) : 'Immediate';
    const invoiceNumber = invoice.invoiceNumber;
    const className = invoice.student.currentClass?.name || 'N/A';
    const termName = invoice.term?.name || 'Current Term';
    const isOverdue = invoice.dueDate ? new Date(invoice.dueDate) < new Date() : false;
    const merchantName = invoice.paymentSchool?.name || 'School Fees';
    const upiLink = upiVpa
      ? `upi://pay?pa=${encodeURIComponent(upiVpa)}&pn=${encodeURIComponent(merchantName)}&am=${amountRupees}&cu=INR&tn=${encodeURIComponent(invoiceNumber)}`
      : null;

    if (language === 'ml') {
      return (
        `🏫 *${isOverdue ? 'സ്കൂൾ ഫീ കുടിശ്ശിക അറിയിപ്പ് (Overdue Fee)' : 'സ്കൂൾ ഫീ പേയ്‌മെന്റ് റിമൈൻഡർ'}*\n\n` +
        `പ്രിയ രക്ഷിതാവേ,\n\nവിദ്യാർത്ഥി: *${studentName}*\nക്ലാസ്സ്: *${className}*\nടേം: *${termName}*\n\n` +
        `• അടയ്ക്കേണ്ട തുക: *${amount}*\n• അവസാന തീയതി: *${dueDate}*\n• ഇൻവോയ്സ് നമ്പർ: ${invoiceNumber}\n\n` +
        (upiLink ? `⚡ *യു.പി.ഐ പേയ്‌മെന്റ് ലിങ്ക്:*\n${upiLink}\n\n` : '') +
        `നന്ദി`
      );
    }

    if (language === 'hi') {
      return (
        `🏫 *${isOverdue ? 'विद्यालय शुल्क बकाया सूचना (Overdue Fee)' : 'विद्यालय शुल्क अनुस्मारक'}*\n\n` +
        `प्रिय अभिभावक,\n\nविद्यार्थी: *${studentName}*\nकक्षा: *${className}*\nसत्र: *${termName}*\n\n` +
        `• बकाया राशि: *${amount}*\n• अंतिम तिथि: *${dueDate}*\n• चालान संख्या: ${invoiceNumber}\n\n` +
        (upiLink ? `⚡ *तुरंत UPI भुगतान लिंक:*\n${upiLink}\n\n` : '') +
        `धन्यवाद`
      );
    }

    return (
      `🏫 *${isOverdue ? 'Overdue School Fee Notice' : 'School Fee Reminder'}*\n\n` +
      `Dear Parent,\n\nStudent: *${studentName}*\nClass: *${className}*\nTerm: *${termName}*\n\n` +
      `Outstanding Amount: *${amount}*\nDue Date: *${dueDate}*\nInvoice Number: ${invoiceNumber}\n\n` +
      (upiLink ? `UPI Payment Link: ${upiLink}\n\n` : '') +
      `Please make the payment via the school portal or fee counter.\n\nThank you`
    );
  }

  private buildPaymentConfirmationMessage(payment: any, language: 'en' | 'hi' | 'ml'): string {
    const studentName = `${payment.invoice.student.firstName} ${payment.invoice.student.lastName}`;
    const amount = this.formatAmount(payment.amount);
    const paymentDate = this.formatDate(payment.paymentDate);
    const receiptNumber = payment.receiptNumber;
    const balance = this.formatAmount(Math.max(0, payment.invoice.balanceAmount));

    if (language === 'ml') {
      return `✅ *ഫീസ് പേയ്‌മെന്റ് സ്ഥിരീകരണം*\n\nപ്രിയ രക്ഷിതാവേ,\n\nവിദ്യാർത്ഥി: *${studentName}*\nഅടച്ച തുക: *${amount}*\nതീയതി: ${paymentDate}\nരസീത് നമ്പർ: ${receiptNumber}\nബാക്കി തുക: *${balance}*\n\nനന്ദി!`;
    }
    if (language === 'hi') {
      return `✅ *शुल्क भुगतान पुष्टि*\n\nप्रिय अभिभावक,\n\nविद्यार्थी: *${studentName}*\nभुगतान राशि: *${amount}*\nदिनांक: ${paymentDate}\nरसीद संख्या: ${receiptNumber}\nशेष राशि: *${balance}*\n\nधन्यवाद!`;
    }
    return `✅ *Payment Confirmation*\n\nDear Parent,\n\nStudent: *${studentName}*\n\nYour payment has been received.\nAmount Paid: *${amount}*\nDate: ${paymentDate}\nReceipt Number: ${receiptNumber}\nRemaining Balance: *${balance}*\n\nThank you!`;
  }

  private async logFeeReminder(
    tenantId: string,
    invoiceId: string,
    recipientPhone: string,
    body: string,
    success: boolean,
    errorMessage?: string,
  ): Promise<void> {
    try {
      await recordWhatsAppDelivery(this.prisma, {
        tenantId,
        messageType: 'FEE_REMINDER',
        subject: `Fee Reminder (${invoiceId})`,
        body,
        recipient: recipientPhone,
        success,
        errorMessage,
      });
    } catch (error) {
      this.logger.error('Failed to log fee reminder', error);
    }
  }

  private formatAmount(amountMinor: number): string {
    return `₹${(amountMinor / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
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
