import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { FeeCategory } from '@krypton/types';
import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { TenantService } from '../../database/tenant.service';
import { CreateFeeStructureDto } from './dto/create-fee-structure.dto';
import { CreateInvoiceDto } from './dto/create-invoice.dto';
import { RecordPaymentDto } from './dto/record-payment.dto';
import { QueryInvoicesDto } from './dto/query-invoices.dto';
import { GenerateInvoicesDto } from './dto/generate-invoices.dto';
import { formatCurrency } from '@krypton/utils';
import { defaultAccounts, lockFinance, postInvoice, postJournal, postPayment } from '../finance/finance-posting';

@Injectable()
export class FeesService {
  constructor(
    private prisma: PrismaService,
    private tenantService: TenantService,
  ) {}

  // ==================== FEE STRUCTURES ====================

  async createFeeStructure(dto: CreateFeeStructureDto) {
    const tenantId = this.tenantService.requireTenantContext();

    // Validate term exists
    const term = await this.prisma.term.findFirst({
      where: { id: dto.termId, tenantId },
    });

    if (!term) {
      throw new NotFoundException('Term not found');
    }

    // Validate class if provided
    if (dto.classId) {
      const classExists = await this.prisma.class.findFirst({
        where: { id: dto.classId, tenantId },
      });

      if (!classExists) {
        throw new NotFoundException('Class not found');
      }
    }

    // Create fee structure with items
    const feeStructure = await this.prisma.feeStructure.create({
      data: {
        tenantId,
        name: dto.name,
        description: dto.description,
        termId: dto.termId,
        classId: dto.classId,
        isActive: true,
        feeItems: {
          create: dto.feeItems.map((item) => ({
            name: item.name,
            description: item.description,
            amount: item.amount,
            feeCategory: item.feeCategory as FeeCategory,
            isOptional: item.isOptional || false,
            sortOrder: item.sortOrder || 0,
          })),
        },
      },
      include: {
        feeItems: {
          orderBy: { sortOrder: 'asc' },
        },
        term: {
          select: { name: true, termNumber: true },
        },
        class: {
          select: { name: true, level: true },
        },
      },
    });

    return feeStructure;
  }

  async findAllFeeStructures(termId?: string, classId?: string) {
    const tenantId = this.tenantService.requireTenantContext();

    const where: any = { tenantId };

    if (termId) {
      where.termId = termId;
    }

    if (classId) {
      where.classId = classId;
    }

    const feeStructures = await this.prisma.feeStructure.findMany({
      where,
      include: {
        feeItems: {
          orderBy: { sortOrder: 'asc' },
        },
        term: {
          select: { name: true, termNumber: true },
        },
        class: {
          select: { name: true, level: true },
        },
        _count: {
          select: { invoices: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return feeStructures;
  }

  async findOneFeeStructure(id: string) {
    const tenantId = this.tenantService.requireTenantContext();

    const feeStructure = await this.prisma.feeStructure.findFirst({
      where: { id, tenantId },
      include: {
        feeItems: {
          orderBy: { sortOrder: 'asc' },
        },
        term: true,
        class: true,
      },
    });

    if (!feeStructure) {
      throw new NotFoundException('Fee structure not found');
    }

    return feeStructure;
  }

  async deactivateFeeStructure(id: string) {
    const tenantId = this.tenantService.requireTenantContext();

    await this.findOneFeeStructure(id);

    const updated = await this.prisma.feeStructure.update({
      where: { id },
      data: { isActive: false },
    });

    return updated;
  }

  // ==================== INVOICES ====================

  async createInvoice(dto: CreateInvoiceDto, userId?: string) {
    const tenantId = this.tenantService.requireTenantContext();

    // Validate student exists
    const student = await this.prisma.student.findFirst({
      where: { id: dto.studentId, tenantId },
    });

    if (!student) {
      throw new NotFoundException('Student not found');
    }

    // Validate term exists
    const term = await this.prisma.term.findFirst({
      where: { id: dto.termId, tenantId },
    });

    if (!term) {
      throw new NotFoundException('Term not found');
    }

    return this.prisma.$transaction(async tx => {
    await lockFinance(tx, tenantId);
    // Serialize billing for a pupil. Concurrent generation must not create two
    // active invoices for the same term, even on separate application instances.
    const billedStudent = await tx.student.update({ where: { id: dto.studentId, tenantId }, data: { updatedAt: new Date() }, include: { currentClass: true } });
    const paymentSchoolId = billedStudent.currentClass?.tenantId === tenantId ? billedStudent.currentClass.schoolId : null;
    const existing = await tx.invoice.findFirst({
      where: {
        tenantId,
        studentId: dto.studentId,
        termId: dto.termId,
        status: { not: 'CANCELLED' },
      },
    });

    if (existing) {
      throw new ConflictException('Invoice already exists for this student and term');
    }

    // Calculate total amount
    if (!dto.items.length || dto.items.some(item => !Number.isSafeInteger(item.amount) || item.amount <= 0)) throw new BadRequestException('Invoice items must use positive whole minor units');
    const totalAmount = dto.items.reduce((sum, item) => sum + item.amount, 0);
    if (!Number.isSafeInteger(totalAmount) || totalAmount > 2147483647) throw new BadRequestException('Invoice total exceeds the supported amount');

    // Generate invoice number
    const invoiceNumber = await this.generateInvoiceNumber();

    // Create invoice with items
    const invoice = await tx.invoice.create({
      data: {
        tenantId,
        invoiceNumber,
        paymentSchoolId,
        studentId: dto.studentId,
        termId: dto.termId,
        totalAmount,
        paidAmount: 0,
        balanceAmount: totalAmount,
        status: 'PENDING',
        dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
        invoiceItems: {
          create: dto.items.map((item) => ({
            description: item.description,
            amount: item.amount,
            feeCategory: item.feeCategory as FeeCategory,
          })),
        },
      },
      include: {
        invoiceItems: true,
        student: {
          select: {
            id: true,
            admissionNumber: true,
            firstName: true,
            lastName: true,
          },
        },
        term: {
          select: { name: true, termNumber: true },
        },
      },
    });

    await postInvoice(tx, tenantId, invoice, userId);
    return invoice;
    });
  }

  async generateInvoices(dto: GenerateInvoicesDto, userId?: string) {
    const tenantId = this.tenantService.requireTenantContext();

    // Get fee structure
    const feeStructure = await this.findOneFeeStructure(dto.feeStructureId);

    if (!feeStructure.isActive) {
      throw new BadRequestException('Fee structure is not active');
    }

    // Get students to generate invoices for
    const where: any = {
      tenantId,
      status: 'ACTIVE',
      deletedAt: null,
    };

    if (dto.classId) {
      where.currentClassId = dto.classId;
    } else if (feeStructure.classId) {
      where.currentClassId = feeStructure.classId;
    }

    if (dto.streamId) {
      where.currentStreamId = dto.streamId;
    }

    const students = await this.prisma.student.findMany({
      where,
      select: { id: true, admissionNumber: true, firstName: true, lastName: true },
    });

    if (students.length === 0) {
      throw new BadRequestException('No students found matching criteria');
    }

    // Generate invoices
    const results = {
      total: students.length,
      created: 0,
      skipped: 0,
      errors: [] as any[],
    };

    for (const student of students) {
      try {
        // Check if invoice already exists
        const existing = await this.prisma.invoice.findFirst({
          where: {
            tenantId,
            studentId: student.id,
            termId: feeStructure.termId,
            status: { not: 'CANCELLED' },
          },
        });

        if (existing) {
          results.skipped++;
          continue;
        }

        // Create invoice
        const items = feeStructure.feeItems.map((item) => ({
          description: (item.description || item.name || 'Fee item') as string,
          amount: item.amount,
          feeCategory: item.feeCategory as FeeCategory,
        }));

        await this.createInvoice({
          studentId: student.id,
          termId: feeStructure.termId,
          items,
          dueDate: dto.dueDate,
        }, userId);

        results.created++;
      } catch (error: any) {
        results.errors.push({
          student: `${student.firstName} ${student.lastName} (${student.admissionNumber})`,
          error: error.message,
        });
      }
    }

    return results;
  }

  async findAllInvoices(query: QueryInvoicesDto) {
    const tenantId = this.tenantService.requireTenantContext();
    const { page = 1, pageSize = 20, ...filters } = query;

    const skip = (page - 1) * pageSize;

    const where: any = { tenantId };

    if (filters.studentId) {
      where.studentId = filters.studentId;
    }

    if (filters.termId) {
      where.termId = filters.termId;
    }

    if (filters.status) {
      where.status = filters.status;
    }

    const [invoices, total] = await Promise.all([
      this.prisma.invoice.findMany({
        where,
        skip,
        take: pageSize,
        include: {
          student: {
            select: {
              id: true,
              admissionNumber: true,
              firstName: true,
              lastName: true,
              currentClass: {
                select: { name: true },
              },
            },
          },
          term: {
            select: { name: true, termNumber: true },
          },
          _count: {
            select: { payments: true },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.invoice.count({ where }),
    ]);

    const totalPages = Math.ceil(total / pageSize);

    return {
      data: invoices,
      meta: {
        page,
        pageSize,
        total,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1,
      },
    };
  }

  async findOneInvoice(id: string) {
    const tenantId = this.tenantService.requireTenantContext();

    const invoice = await this.prisma.invoice.findFirst({
      where: { id, tenantId },
      include: {
        invoiceItems: true,
        student: {
          select: {
            id: true,
            admissionNumber: true,
            firstName: true,
            lastName: true,
            middleName: true,
            currentClass: {
              select: { name: true, level: true },
            },
            currentStream: {
              select: { name: true },
            },
          },
        },
        term: true,
        payments: {
          orderBy: { paymentDate: 'desc' },
        },
      },
    });

    if (!invoice) {
      throw new NotFoundException('Invoice not found');
    }

    return invoice;
  }

  async cancelInvoice(id: string, userId?: string) {
    const tenantId = this.tenantService.requireTenantContext();
    return this.prisma.$transaction(async tx => {
    await lockFinance(tx, tenantId);
    const invoice = await tx.invoice.findFirst({ where: { id, tenantId } });
    if (!invoice) throw new NotFoundException('Invoice not found');
    if (invoice.status === 'CANCELLED') return invoice;
    if (invoice.creditedAmount || await tx.payment.count({ where: { invoiceId: id, tenantId } })) throw new BadRequestException('Cannot cancel an invoice with receipts or credit notes');
    // This predicate is evaluated after acquiring the same row lock as payment
    // posting; a payment racing cancellation can never leave a cancelled receipt.
    const changed = await tx.invoice.updateMany({
      where: { id, tenantId, paidAmount: 0, status: { in: ['PENDING', 'OVERDUE', 'CANCELLED'] } },
      data: { status: 'CANCELLED' },
    });
    if (!changed.count) throw new BadRequestException('Cannot cancel invoice with payments');
    await postInvoice(tx, tenantId, invoice, userId);
    const a = await defaultAccounts(tx, tenantId);
    await postJournal(tx, tenantId, { source: 'INVOICE_CANCEL', sourceId: id, reference: invoice.invoiceNumber, description: 'Cancelled fee invoice', postingDate: new Date(), createdBy: userId,
      lines: [{ accountId: a['4000'], debit: invoice.totalAmount, credit: 0 }, { accountId: a['1100'], debit: 0, credit: invoice.totalAmount }] });
    return tx.invoice.findFirstOrThrow({ where: { id, tenantId } });
    });
  }

  // ==================== PAYMENTS ====================

  async recordPayment(dto: RecordPaymentDto, userId?: string, transaction?: Prisma.TransactionClient) {
    const tenantId = this.tenantService.requireTenantContext();
    if (!Number.isSafeInteger(dto.amount) || dto.amount <= 0) throw new BadRequestException('Amount must be positive minor units');
    const existing = await (transaction || this.prisma).payment.findFirst({where:{tenantId,reference:dto.reference}});
    if(existing){
      if(existing.invoiceId===dto.invoiceId&&existing.amount===dto.amount&&['COMPLETED','REFUNDED'].includes(existing.status))return existing;
      throw new ConflictException('Payment reference is already in use');
    }
    try {
      const apply = async (tx: Prisma.TransactionClient) => {
        await lockFinance(tx, tenantId);
        const posted = await tx.payment.findFirst({ where: { tenantId, reference: dto.reference } });
        if (posted) {
          if (posted.invoiceId === dto.invoiceId && posted.amount === dto.amount && ['COMPLETED', 'REFUNDED'].includes(posted.status)) return posted;
          throw new ConflictException('Payment reference is already in use');
        }
        // The conditional decrement obtains the invoice row lock and prevents concurrent overpayments.
        const changed=await tx.invoice.updateMany({where:{id:dto.invoiceId,tenantId,status:{in:['PENDING','PARTIALLY_PAID','OVERDUE']},balanceAmount:{gte:dto.amount}},data:{paidAmount:{increment:dto.amount},balanceAmount:{decrement:dto.amount}}});
        if(!changed.count){
          // A simultaneous retry may have completed while this request waited
          // on the invoice lock. Return that receipt without applying it twice.
          const retry = await tx.payment.findFirst({where:{tenantId,reference:dto.reference}});
          if(retry?.invoiceId===dto.invoiceId&&retry.amount===dto.amount&&['COMPLETED','REFUNDED'].includes(retry.status))return retry;
          throw new BadRequestException('Invoice unavailable or payment exceeds the remaining balance');
        }
        const invoice=await tx.invoice.findFirstOrThrow({where:{id:dto.invoiceId,tenantId}});
        await tx.invoice.update({where:{id:invoice.id,tenantId},data:{status:invoice.balanceAmount===0?'PAID':'PARTIALLY_PAID'}});
        const payment = await tx.payment.create({data:{tenantId,invoiceId:dto.invoiceId,amount:dto.amount,paymentMethod:dto.paymentMethod,reference:dto.reference,status:'COMPLETED',paymentDate:dto.paymentDate?new Date(dto.paymentDate):new Date(),receiptNumber:'RCT-'+randomUUID().slice(0,12).toUpperCase(),receiptIssued:true,receiptIssuedAt:new Date(),notes:dto.notes,processedBy:userId}});
        await postInvoice(tx, tenantId, invoice, userId);
        await postPayment(tx, tenantId, payment, userId);
        return payment;
      };
      return transaction ? await apply(transaction) : await this.prisma.$transaction(apply);
    }catch(error:any){
      if(transaction) throw error;
      if(error.code==='P2002'){
        const duplicate=await this.prisma.payment.findFirst({where:{tenantId,reference:dto.reference}});
        if(duplicate?.invoiceId===dto.invoiceId&&duplicate.amount===dto.amount&&['COMPLETED','REFUNDED'].includes(duplicate.status))return duplicate;
        throw new ConflictException('Payment reference is already in use');
      }
      throw error;
    }
  }

  async findAllPayments(invoiceId?: string) {
    const tenantId = this.tenantService.requireTenantContext();

    const where: any = { tenantId };

    if (invoiceId) {
      where.invoiceId = invoiceId;
    }

    const payments = await this.prisma.payment.findMany({
      where,
      include: {
        invoice: {
          select: {
            invoiceNumber: true,
            student: {
              select: {
                admissionNumber: true,
                firstName: true,
                lastName: true,
              },
            },
          },
        },
      },
      orderBy: { paymentDate: 'desc' },
    });

    return payments;
  }

  async findOnePayment(id: string) {
    const tenantId = this.tenantService.requireTenantContext();

    const payment = await this.prisma.payment.findFirst({
      where: { id, tenantId },
      include: {
        invoice: {
          include: {
            student: {
              select: {
                admissionNumber: true,
                firstName: true,
                lastName: true,
                currentClass: {
                  select: { name: true },
                },
              },
            },
            term: {
              select: { name: true, termNumber: true },
            },
          },
        },
      },
    });

    if (!payment) {
      throw new NotFoundException('Payment not found');
    }

    return payment;
  }

  // ==================== FINANCIAL REPORTS ====================

  async getFinancialSummary(termId?: string) {
    const tenantId = this.tenantService.requireTenantContext();

    const where: any = { tenantId };

    if (termId) {
      where.termId = termId;
    }

    const [invoices, totalExpected, totalCollected, overdueInvoices] = await Promise.all([
      this.prisma.invoice.count({
        where: { ...where, status: { not: 'CANCELLED' } },
      }),
      this.prisma.invoice.aggregate({
        where: { ...where, status: { not: 'CANCELLED' } },
        _sum: { totalAmount: true, creditedAmount: true },
      }),
      this.prisma.invoice.aggregate({
        where: { ...where, status: { not: 'CANCELLED' } },
        _sum: { paidAmount: true },
      }),
      this.prisma.invoice.count({
        where: {
          ...where,
          status: 'OVERDUE',
        },
      }),
    ]);

    const credited = totalExpected._sum.creditedAmount || 0;
    const expected = (totalExpected._sum.totalAmount || 0) - credited;
    const collected = totalCollected._sum.paidAmount || 0;
    const outstanding = expected - collected;
    const collectionRate = expected > 0 ? (collected / expected) * 100 : 0;

    return {
      totalInvoices: invoices,
      totalExpected: expected,
      totalCredited: credited,
      totalCollected: collected,
      outstanding,
      collectionRate: Math.round(collectionRate * 100) / 100,
      overdueInvoices,
    };
  }

  // ==================== UTILITIES ====================

  private async generateInvoiceNumber(): Promise<string> {
    const year = new Date().getFullYear();
    return 'INV-'+year+'-'+randomUUID().replace(/-/g, '').slice(0,30).toUpperCase();
  }

  private async generateReceiptNumber(): Promise<string> {
    const tenantId = this.tenantService.requireTenantContext();
    const year = new Date().getFullYear();
    const count = await this.prisma.payment.count({
      where: { tenantId },
    });

    return `RCT-${year}-${String(count + 1).padStart(6, '0')}`;
  }
}
