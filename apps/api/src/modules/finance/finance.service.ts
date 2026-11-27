import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import { CurrentUserData } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../database/prisma.service';
import { TenantService } from '../../database/tenant.service';

import {
  defaultAccounts,
  FinanceTx,
  lockFinance,
  minor,
  postInvoice,
  postJournal,
  postPayment,
  postPayroll,
  salaryMinor,
} from './finance-posting';
import {
  FinanceAccountDto,
  FinanceAdjustmentDto,
  FinanceBankDetailsDto,
  FinanceExecutionDto,
  FinanceExpenseDto,
  FinanceJournalDto,
  FinanceLedgerQuery,
  FinanceStatementDto,
} from './finance.dto';

@Injectable()
export class FinanceService {
  constructor(
    private readonly db: PrismaService,
    private readonly tenants: TenantService
  ) {}

  private tenant() {
    return this.tenants.requireTenantContext();
  }
  private async write<T>(
    u: CurrentUserData,
    work: (tx: FinanceTx, tenantId: string) => Promise<T>
  ) {
    const tenantId = this.tenant();
    if (!u?.userId || (u.role !== 'SUPER_ADMIN' && u.tenantId !== tenantId)) {
      throw new ForbiddenException('Finance school context does not match your account');
    }
    return this.db.$transaction(
      async (tx) => {
        await lockFinance(tx, tenantId);
        return work(tx, tenantId);
      },
      { timeout: 30000 }
    );
  }
  private audit(
    tx: FinanceTx,
    u: CurrentUserData,
    tenantId: string,
    action: string,
    entityId: string,
    changes?: Prisma.InputJsonObject
  ) {
    return tx.auditLog.create({
      data: {
        tenantId,
        userId: u.userId,
        entityType: 'finance',
        entityId,
        action: 'FINANCE_' + action,
        changes,
      },
    });
  }
  private conflict(message = 'Reference is already used for a different transaction'): never {
    throw new ConflictException(message);
  }

  async initialize(u: CurrentUserData) {
    return this.write(u, (tx, tenantId) => defaultAccounts(tx, tenantId));
  }

  async overview() {
    const tenantId = this.tenant();
    const [
      accounts,
      invoices,
      payments,
      creditNotes,
      refunds,
      expenses,
      statements,
      payroll,
      employees,
    ] = await Promise.all([
      this.db.financeAccount.findMany({ where: { tenantId }, orderBy: { code: 'asc' } }),
      this.db.invoice.findMany({
        where: { tenantId, status: { not: 'CANCELLED' } },
        include: { student: { select: { firstName: true, lastName: true } } },
        orderBy: { createdAt: 'desc' },
        take: 500,
      }),
      this.db.payment.findMany({
        where: { tenantId, status: { in: ['COMPLETED', 'REFUNDED'] } },
        include: { invoice: { select: { invoiceNumber: true } } },
        orderBy: { paymentDate: 'desc' },
        take: 500,
      }),
      this.db.financeCreditNote.findMany({
        where: { tenantId },
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
      this.db.financeRefund.findMany({
        where: { tenantId },
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
      this.db.financeExpense.findMany({
        where: { tenantId },
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
      this.db.financeBankStatement.findMany({
        where: { tenantId },
        orderBy: { endDate: 'desc' },
        take: 100,
      }),
      this.db.payrollRun.findMany({
        where: { tenantId, status: { in: ['APPROVED', 'PAID'] } },
        include: {
          period: true,
          payslips: {
            select: {
              id: true,
              employeeId: true,
              netSalary: true,
              status: true,
              paymentReference: true,
              paymentDate: true,
            },
          },
        },
        orderBy: { runDate: 'desc' },
        take: 100,
      }),
      this.db.employee.findMany({
        where: { tenantId, employmentStatus: 'ACTIVE' },
        select: {
          id: true,
          employeeCode: true,
          firstName: true,
          lastName: true,
          bankAccount: { select: { id: true, isVerified: true, updatedBy: true, bankName: true } },
        },
        orderBy: { employeeCode: 'asc' },
      }),
    ]);
    return {
      accounts,
      invoices,
      payments,
      creditNotes,
      refunds,
      expenses,
      statements,
      payroll,
      employees,
    };
  }

  async account(u: CurrentUserData, dto: FinanceAccountDto) {
    if (dto.isBank && dto.type !== 'ASSET')
      throw new BadRequestException('Bank accounts must be assets');
    return this.write(u, async (tx, tenantId) => {
      await defaultAccounts(tx, tenantId);
      if (await tx.financeAccount.findFirst({ where: { tenantId, code: dto.code } }))
        this.conflict('Account code already exists');
      const row = await tx.financeAccount.create({ data: { ...dto, tenantId } });
      await this.audit(tx, u, tenantId, 'ACCOUNT_CREATED', row.id);
      return row;
    });
  }

  async journal(u: CurrentUserData, dto: FinanceJournalDto) {
    return this.write(u, async (tx, tenantId) => {
      const previous = await tx.financeJournal.findFirst({
        where: { tenantId, source: 'MANUAL', sourceId: dto.reference },
        include: { lines: true },
      });
      if (previous) {
        const shape = (lines: { accountId: string; debit: number; credit: number }[]) =>
          JSON.stringify(lines.map((l) => [l.accountId, l.debit, l.credit]).sort());
        if (
          previous.description !== dto.description ||
          previous.postingDate.toISOString() !== new Date(dto.postingDate).toISOString() ||
          shape(previous.lines) !== shape(dto.lines)
        )
          this.conflict();
        return previous;
      }
      const row = await postJournal(tx, tenantId, {
        ...dto,
        postingDate: new Date(dto.postingDate),
        source: 'MANUAL',
        sourceId: dto.reference,
        createdBy: u.userId,
      });
      await this.audit(tx, u, tenantId, 'JOURNAL_POSTED', row.id);
      return row;
    });
  }

  async reverse(u: CurrentUserData, id: string, reason: string) {
    return this.write(u, async (tx, tenantId) => {
      const original = await tx.financeJournal.findFirst({
        where: { tenantId, id, source: 'MANUAL' },
        include: { lines: true },
      });
      if (!original) throw new NotFoundException('Manual journal not found');
      const row = await postJournal(tx, tenantId, {
        source: 'REVERSAL',
        sourceId: id,
        reference: 'REV-' + original.reference,
        description: reason,
        postingDate: new Date(),
        createdBy: u.userId,
        lines: original.lines.map((l) => ({
          accountId: l.accountId,
          debit: l.credit,
          credit: l.debit,
        })),
      });
      await this.audit(tx, u, tenantId, 'JOURNAL_REVERSED', row.id, { reason });
      return row;
    });
  }

  // Bring historical invoices and receipts into the same ledger before adjusting them.
  private async billing(tx: FinanceTx, tenantId: string, invoiceId: string) {
    const invoice = await tx.invoice.findFirst({
      where: { tenantId, id: invoiceId },
      include: { payments: true },
    });
    if (!invoice || invoice.status === 'CANCELLED')
      throw new NotFoundException('Active invoice not found');
    await postInvoice(tx, tenantId, invoice);
    for (const payment of invoice.payments.filter((p) =>
      ['COMPLETED', 'REFUNDED'].includes(p.status)
    ))
      await postPayment(tx, tenantId, payment);
    return invoice;
  }

  async credit(u: CurrentUserData, invoiceId: string, dto: FinanceAdjustmentDto) {
    minor(dto.amount);
    return this.write(u, async (tx, tenantId) => {
      const previous = await tx.financeCreditNote.findFirst({
        where: { tenantId, reference: dto.reference },
      });
      if (previous) {
        if (
          previous.invoiceId !== invoiceId ||
          previous.amount !== dto.amount ||
          previous.reason !== dto.reason
        )
          this.conflict();
        return previous;
      }
      const invoice = await this.billing(tx, tenantId, invoiceId);
      if (dto.amount > invoice.balanceAmount)
        throw new BadRequestException(
          'Credit cannot exceed the unpaid invoice balance. Refund a receipt first for a paid invoice'
        );
      const balanceAmount = invoice.balanceAmount - dto.amount;
      await tx.invoice.update({
        where: { id: invoiceId, tenantId },
        data: {
          creditedAmount: { increment: dto.amount },
          balanceAmount,
          status:
            balanceAmount === 0 ? 'PAID' : invoice.paidAmount > 0 ? 'PARTIALLY_PAID' : 'PENDING',
        },
      });
      const row = await tx.financeCreditNote.create({
        data: { tenantId, invoiceId, ...dto, createdBy: u.userId },
      });
      const a = await defaultAccounts(tx, tenantId);
      await postJournal(tx, tenantId, {
        source: 'CREDIT_NOTE',
        sourceId: row.id,
        reference: dto.reference,
        description: dto.reason,
        postingDate: row.createdAt,
        createdBy: u.userId,
        lines: [
          { accountId: a['4000'], debit: dto.amount, credit: 0 },
          { accountId: a['1100'], debit: 0, credit: dto.amount },
        ],
      });
      await this.audit(tx, u, tenantId, 'CREDIT_NOTE_POSTED', row.id, {
        invoiceId,
        amount: dto.amount,
        reason: dto.reason,
      });
      return row;
    });
  }

  async refund(u: CurrentUserData, paymentId: string, dto: FinanceAdjustmentDto) {
    minor(dto.amount);
    return this.write(u, async (tx, tenantId) => {
      const previous = await tx.financeRefund.findFirst({
        where: { tenantId, reference: dto.reference },
      });
      if (previous) {
        if (
          previous.paymentId !== paymentId ||
          previous.amount !== dto.amount ||
          previous.reason !== dto.reason
        )
          this.conflict();
        return previous;
      }
      const payment = await tx.payment.findFirst({ where: { tenantId, id: paymentId } });
      if (!payment || !['COMPLETED', 'REFUNDED'].includes(payment.status))
        throw new NotFoundException('Completed receipt not found');
      if (dto.amount > payment.amount - payment.refundedAmount)
        throw new BadRequestException('Refund exceeds the unrefunded receipt amount');
      const invoice = await this.billing(tx, tenantId, payment.invoiceId);
      if (dto.amount > invoice.paidAmount)
        throw new ConflictException('Invoice payments are inconsistent');
      const refundedAmount = payment.refundedAmount + dto.amount;
      await tx.payment.update({
        where: { id: paymentId, tenantId },
        data: {
          refundedAmount,
          status: refundedAmount === payment.amount ? 'REFUNDED' : 'COMPLETED',
        },
      });
      await tx.invoice.update({
        where: { id: invoice.id, tenantId },
        data: {
          paidAmount: { decrement: dto.amount },
          balanceAmount: { increment: dto.amount },
          status: invoice.paidAmount === dto.amount ? 'PENDING' : 'PARTIALLY_PAID',
        },
      });
      const row = await tx.financeRefund.create({
        data: { tenantId, paymentId, ...dto, createdBy: u.userId },
      });
      const a = await defaultAccounts(tx, tenantId);
      await postJournal(tx, tenantId, {
        source: 'REFUND',
        sourceId: row.id,
        reference: dto.reference,
        description: dto.reason,
        postingDate: row.createdAt,
        createdBy: u.userId,
        lines: [
          { accountId: a['1100'], debit: dto.amount, credit: 0 },
          {
            accountId: a[payment.paymentMethod === 'CASH' ? '1000' : '1010'],
            debit: 0,
            credit: dto.amount,
          },
        ],
      });
      await this.audit(tx, u, tenantId, 'REFUND_RECORDED', row.id, {
        paymentId,
        amount: dto.amount,
        reason: dto.reason,
      });
      return row;
    });
  }

  async expense(u: CurrentUserData, dto: FinanceExpenseDto) {
    minor(dto.amount);
    return this.write(u, async (tx, tenantId) => {
      const previous = await tx.financeExpense.findFirst({
        where: { tenantId, reference: dto.reference },
      });
      if (previous) {
        const fields = [
          'reference',
          'payee',
          'description',
          'amount',
          'expenseAccountId',
          'settlementAccountId',
        ] as const;
        if (
          fields.some((key) => previous[key] !== dto[key]) ||
          previous.expenseDate.toISOString() !== new Date(dto.expenseDate).toISOString()
        )
          this.conflict();
        return previous;
      }
      const expense = await tx.financeAccount.findFirst({
        where: { tenantId, id: dto.expenseAccountId, type: 'EXPENSE' },
      });
      const settlement = await tx.financeAccount.findFirst({
        where: { tenantId, id: dto.settlementAccountId, OR: [{ isBank: true }, { code: '1000' }] },
      });
      if (!expense || !settlement)
        throw new BadRequestException('Choose an expense and a cash or bank account');
      const row = await tx.financeExpense.create({
        data: { ...dto, expenseDate: new Date(dto.expenseDate), tenantId, createdBy: u.userId },
      });
      await this.audit(tx, u, tenantId, 'EXPENSE_DRAFTED', row.id);
      return row;
    });
  }

  async postExpense(u: CurrentUserData, id: string) {
    return this.write(u, async (tx, tenantId) => {
      const expense = await tx.financeExpense.findFirst({ where: { tenantId, id } });
      if (!expense) throw new NotFoundException('Expense not found');
      if (expense.status === 'POSTED') return expense;
      if (expense.status !== 'DRAFT') this.conflict('Only draft expenses can be posted');
      await postJournal(tx, tenantId, {
        source: 'EXPENSE',
        sourceId: id,
        reference: expense.reference,
        description: expense.payee + ': ' + expense.description,
        postingDate: expense.expenseDate,
        createdBy: u.userId,
        lines: [
          { accountId: expense.expenseAccountId, debit: expense.amount, credit: 0 },
          { accountId: expense.settlementAccountId, debit: 0, credit: expense.amount },
        ],
      });
      const row = await tx.financeExpense.update({
        where: { id, tenantId },
        data: { status: 'POSTED', postedBy: u.userId },
      });
      await this.audit(tx, u, tenantId, 'EXPENSE_POSTED', id);
      return row;
    });
  }

  async voidExpense(u: CurrentUserData, id: string, reason: string) {
    return this.write(u, async (tx, tenantId) => {
      const expense = await tx.financeExpense.findFirst({ where: { tenantId, id } });
      if (!expense) throw new NotFoundException('Expense not found');
      if (expense.status === 'VOID') return expense;
      if (expense.status === 'POSTED') {
        await postJournal(tx, tenantId, {
          source: 'EXPENSE_VOID',
          sourceId: id,
          reference: 'VOID-' + expense.reference,
          description: reason,
          postingDate: new Date(),
          createdBy: u.userId,
          lines: [
            { accountId: expense.settlementAccountId, debit: expense.amount, credit: 0 },
            { accountId: expense.expenseAccountId, debit: 0, credit: expense.amount },
          ],
        });
      }
      const row = await tx.financeExpense.update({
        where: { id, tenantId },
        data: { status: 'VOID' },
      });
      await this.audit(tx, u, tenantId, 'EXPENSE_VOIDED', id, { reason });
      return row;
    });
  }

  async executePayroll(u: CurrentUserData, id: string, dto: FinanceExecutionDto) {
    return this.write(u, async (tx, tenantId) => {
      const run = await tx.payrollRun.findFirst({
        where: { tenantId, id },
        include: { period: true, payslips: true },
      });
      if (!run) throw new NotFoundException('Payroll not found');
      const prior = await tx.financeJournal.findFirst({
        where: { tenantId, source: 'PAYROLL_PAYMENT', sourceId: id },
        include: { lines: true },
      });
      if (prior) {
        if (
          prior.reference !== dto.reference ||
          prior.postingDate.toISOString() !== new Date(dto.paymentDate).toISOString() ||
          !prior.lines.some((l) => l.accountId === dto.accountId && l.credit > 0)
        )
          this.conflict();
        return run;
      }
      if (
        run.status !== 'APPROVED' ||
        run.period.status !== 'LOCKED' ||
        !run.payslips.length ||
        run.payslips.some((p) => p.tenantId !== tenantId || p.status !== 'APPROVED')
      )
        this.conflict('Only an approved, unpaid payroll can be paid');
      const net = salaryMinor(run.totalNetSalary);
      if (
        !net ||
        run.payslips.reduce((n, p) => n + salaryMinor(p.netSalary), 0) !== net ||
        run.totalEmployees !== run.payslips.length
      )
        this.conflict('Payroll totals need review');
      const account = await tx.financeAccount.findFirst({
        where: { tenantId, id: dto.accountId, isBank: true },
      });
      if (!account) throw new BadRequestException('Choose a school bank ledger account');
      if (
        await tx.financeJournal.findFirst({
          where: { tenantId, source: 'PAYROLL_PAYMENT', reference: dto.reference },
        })
      )
        this.conflict();
      await postPayroll(tx, tenantId, run, u.userId);
      const a = await defaultAccounts(tx, tenantId);
      await postJournal(tx, tenantId, {
        source: 'PAYROLL_PAYMENT',
        sourceId: id,
        reference: dto.reference,
        description: 'Payroll bank disbursement',
        postingDate: new Date(dto.paymentDate),
        createdBy: u.userId,
        lines: [
          { accountId: a['2100'], debit: net, credit: 0 },
          { accountId: account.id, debit: 0, credit: net },
        ],
      });
      await tx.payslip.updateMany({
        where: { tenantId, runId: id, status: 'APPROVED' },
        data: {
          status: 'PAID',
          paymentDate: new Date(dto.paymentDate),
          paymentReference: dto.reference,
        },
      });
      const row = await tx.payrollRun.update({ where: { tenantId, id }, data: { status: 'PAID' } });
      await this.audit(tx, u, tenantId, 'PAYROLL_PAID', id, {
        reference: dto.reference,
        amount: net,
      });
      return row;
    });
  }

  async ledger(q: FinanceLedgerQuery) {
    const tenantId = this.tenant();
    if (q.from && q.to && new Date(q.from) > new Date(q.to))
      throw new BadRequestException('Start date must precede end date');
    const to = q.to ? new Date(q.to) : undefined;
    if (to && q.to?.length === 10) to.setUTCHours(23, 59, 59, 999);
    const date = { ...(q.from ? { gte: new Date(q.from) } : {}), ...(to ? { lte: to } : {}) };
    const where = {
      tenantId,
      ...(q.accountId ? { accountId: q.accountId } : {}),
      journal: { postingDate: date },
    };
    const [lines, total, balances, opening, accounts] = await Promise.all([
      this.db.financeJournalLine.findMany({
        where,
        include: { account: true, journal: true, statementLine: { select: { id: true } } },
        orderBy: [{ journal: { postingDate: 'asc' } }, { journalId: 'asc' }, { id: 'asc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.db.financeJournalLine.count({ where }),
      this.db.financeJournalLine.groupBy({
        by: ['accountId'],
        where,
        _sum: { debit: true, credit: true },
      }),
      q.from
        ? this.db.financeJournalLine.groupBy({
            by: ['accountId'],
            where: {
              tenantId,
              ...(q.accountId ? { accountId: q.accountId } : {}),
              journal: { postingDate: { lt: new Date(q.from) } },
            },
            _sum: { debit: true, credit: true },
          })
        : Promise.resolve([]),
      this.db.financeAccount.findMany({
        where: { tenantId, ...(q.accountId ? { id: q.accountId } : {}) },
        orderBy: { code: 'asc' },
      }),
    ]);
    const trialBalance = accounts.map((account) => {
      const sums = balances.find((b) => b.accountId === account.id)?._sum;
      const previous = opening.find((b) => b.accountId === account.id)?._sum;
      const debit = sums?.debit || 0,
        credit = sums?.credit || 0;
      const openingBalance = (previous?.debit || 0) - (previous?.credit || 0);
      return {
        ...account,
        debit,
        credit,
        openingBalance,
        balance: openingBalance + debit - credit,
      };
    });
    return { lines, trialBalance, total, page: q.page, pageSize: q.pageSize };
  }

  async bankDetails(u: CurrentUserData, employeeId: string, dto: FinanceBankDetailsDto) {
    return this.write(u, async (tx, tenantId) => {
      const employee = await tx.employee.findFirst({ where: { tenantId, id: employeeId } });
      if (!employee) throw new NotFoundException('Employee not found');
      if (employee.userId === u.userId)
        throw new ForbiddenException('Another payroll officer must enter your bank details');
      const row = await tx.employeeBankAccount.upsert({
        where: { employeeId },
        create: { ...dto, tenantId, employeeId, updatedBy: u.userId },
        update: { ...dto, isVerified: false, updatedBy: u.userId, verifiedBy: null },
      });
      await this.audit(tx, u, tenantId, 'BANK_DETAILS_UPDATED', employeeId);
      return { id: row.id, isVerified: row.isVerified };
    });
  }

  async getBankDetails(employeeId: string) {
    const row = await this.db.employeeBankAccount.findFirst({
      where: { tenantId: this.tenant(), employeeId },
    });
    if (!row) throw new NotFoundException('Bank details not found');
    return row;
  }

  async verifyBankDetails(u: CurrentUserData, employeeId: string, updatedAt: string) {
    return this.write(u, async (tx, tenantId) => {
      const row = await tx.employeeBankAccount.findFirst({
        where: { tenantId, employeeId },
        include: { employee: { select: { userId: true } } },
      });
      if (!row) throw new NotFoundException('Bank details not found');
      if (row.updatedAt.toISOString() !== new Date(updatedAt).toISOString())
        this.conflict('Bank details changed. Review the current details before verifying');
      if (row.employee.userId === u.userId || !row.updatedBy || row.updatedBy === u.userId)
        throw new ForbiddenException('A different manager must verify these bank details');
      await tx.employeeBankAccount.update({
        where: { id: row.id, tenantId },
        data: { isVerified: true, verifiedBy: u.userId },
      });
      await this.audit(tx, u, tenantId, 'BANK_DETAILS_VERIFIED', employeeId);
      return { id: row.id, isVerified: true };
    });
  }

  async payrollBankFile(u: CurrentUserData, id: string) {
    return this.write(u, async (tx, tenantId) => {
      const run = await tx.payrollRun.findFirst({
        where: { tenantId, id, status: 'APPROVED' },
        include: { payslips: { include: { employee: { include: { bankAccount: true } } } } },
      });
      if (!run || !run.payslips.length)
        throw new NotFoundException('Approved unpaid payroll not found');
      if (
        run.payslips.some(
          (p) =>
            p.tenantId !== tenantId ||
            p.employee.tenantId !== tenantId ||
            !p.employee.bankAccount?.isVerified ||
            p.employee.bankAccount.tenantId !== tenantId
        )
      )
        throw new ConflictException('Every employee needs verified bank details before exporting');
      const cell = (s: unknown) =>
        '"' +
        String(s ?? '')
          .replace(/^[=+@\-\t\r]/, "'$&")
          .replaceAll('"', '""') +
        '"';
      const rows: unknown[][] = [
        ['Employee code', 'Account holder', 'Account number', 'IFSC', 'Amount INR', 'Payslip ID'],
      ];
      for (const p of run.payslips) {
        const bank = p.employee.bankAccount!;
        rows.push([
          p.employee.employeeCode,
          bank.accountHolderName,
          bank.accountNumber,
          bank.ifscCode,
          p.netSalary.toFixed(2),
          p.id,
        ]);
      }
      await this.audit(tx, u, tenantId, 'PAYROLL_BANK_FILE_EXPORTED', id);
      return '\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n');
    });
  }

  async statement(u: CurrentUserData, dto: FinanceStatementDto) {
    return this.write(u, async (tx, tenantId) => {
      const startDate = new Date(dto.startDate),
        endDate = new Date(dto.endDate);
      endDate.setUTCHours(23, 59, 59, 999);
      if (
        startDate > endDate ||
        dto.lines.some(
          (l) => !l.amount || new Date(l.date) < startDate || new Date(l.date) > endDate
        )
      )
        throw new BadRequestException('Statement dates or amounts are invalid');
      if (dto.openingBalance + dto.lines.reduce((n, l) => n + l.amount, 0) !== dto.closingBalance)
        throw new BadRequestException(
          'Statement opening balance plus transactions must equal closing balance'
        );
      const account = await tx.financeAccount.findFirst({
        where: { tenantId, id: dto.accountId, isBank: true },
      });
      if (!account) throw new BadRequestException('Choose a bank ledger account');
      if (
        await tx.financeBankStatement.findFirst({ where: { tenantId, reference: dto.reference } })
      )
        this.conflict('Statement reference already exists');
      if (
        await tx.financeBankStatement.findFirst({
          where: {
            tenantId,
            accountId: dto.accountId,
            status: { not: 'CANCELLED' },
            startDate: { lte: endDate },
            endDate: { gte: startDate },
          },
        })
      )
        this.conflict('A statement already covers part of this period');
      const { lines, ...data } = dto;
      const row = await tx.financeBankStatement.create({
        data: {
          ...data,
          startDate,
          endDate,
          tenantId,
          createdBy: u.userId,
          lines: { create: lines.map((l) => ({ ...l, date: new Date(l.date) })) },
        },
      });
      await this.audit(tx, u, tenantId, 'STATEMENT_IMPORTED', row.id);
      return row;
    });
  }

  async statementDetail(id: string) {
    const tenantId = this.tenant();
    const statement = await this.db.financeBankStatement.findFirst({
      where: { tenantId, id },
      include: {
        account: true,
        lines: {
          include: { journalLine: { include: { journal: true } } },
          orderBy: [{ date: 'asc' }, { id: 'asc' }],
        },
      },
    });
    if (!statement) throw new NotFoundException('Statement not found');
    const candidates = await this.db.financeJournalLine.findMany({
      where: {
        tenantId,
        accountId: statement.accountId,
        statementLine: null,
        journal: { postingDate: { gte: statement.startDate, lte: statement.endDate } },
      },
      include: { journal: true },
      orderBy: { journal: { postingDate: 'asc' } },
    });
    return { ...statement, candidates };
  }

  async match(
    u: CurrentUserData,
    statementId: string,
    lineId: string,
    journalLineId?: string | null
  ) {
    return this.write(u, async (tx, tenantId) => {
      const statement = await tx.financeBankStatement.findFirst({
        where: { tenantId, id: statementId },
      });
      if (!statement) throw new NotFoundException('Statement not found');
      if (statement.status !== 'OPEN') this.conflict('Closed statements cannot be changed');
      const line = await tx.financeBankStatementLine.findFirst({
        where: { tenantId, id: lineId, statementId },
      });
      if (!line) throw new NotFoundException('Statement line not found');
      if (journalLineId) {
        const entry = await tx.financeJournalLine.findFirst({
          where: {
            tenantId,
            id: journalLineId,
            accountId: statement.accountId,
            journal: { postingDate: { gte: statement.startDate, lte: statement.endDate } },
          },
          include: { statementLine: true },
        });
        if (!entry || entry.debit - entry.credit !== line.amount)
          throw new BadRequestException(
            'Match the same bank account, amount, direction and statement period'
          );
        if (entry.statementLine && entry.statementLine.id !== lineId)
          this.conflict('Ledger line is already matched');
      }
      const row = await tx.financeBankStatementLine.update({
        where: { id: lineId },
        data: { journalLineId: journalLineId || null },
      });
      await this.audit(tx, u, tenantId, 'STATEMENT_MATCH_CHANGED', lineId, {
        journalLineId: journalLineId || null,
      });
      return row;
    });
  }

  async closeStatement(u: CurrentUserData, id: string) {
    return this.write(u, async (tx, tenantId) => {
      const statement = await tx.financeBankStatement.findFirst({
        where: { tenantId, id },
        include: { lines: true },
      });
      if (!statement) throw new NotFoundException('Statement not found');
      if (statement.status === 'CLOSED') return statement;
      if (statement.status !== 'OPEN') this.conflict('Only open statements can be closed');
      if (statement.lines.some((l) => !l.journalLineId))
        this.conflict('Match every statement transaction before closing');
      const receipts = await tx.financeJournal.findMany({
        where: { tenantId, source: 'PAYMENT' },
        select: { sourceId: true },
      });
      if (
        await tx.payment.findFirst({
          where: {
            tenantId,
            status: { in: ['COMPLETED', 'REFUNDED'] },
            paymentDate: { lte: statement.endDate },
            id: { notIn: receipts.map((r) => r.sourceId) },
          },
        })
      )
        this.conflict('Import historical receipts before closing this bank period');
      const unmatched = await tx.financeJournalLine.count({
        where: {
          tenantId,
          accountId: statement.accountId,
          journal: { postingDate: { gte: statement.startDate, lte: statement.endDate } },
          statementLine: null,
        },
      });
      if (unmatched) this.conflict('Bank ledger contains unmatched entries in this period');
      const balanceAt = async (before: boolean) => {
        const sums = await tx.financeJournalLine.aggregate({
          where: {
            tenantId,
            accountId: statement.accountId,
            journal: {
              postingDate: before ? { lt: statement.startDate } : { lte: statement.endDate },
            },
          },
          _sum: { debit: true, credit: true },
        });
        return (sums._sum.debit || 0) - (sums._sum.credit || 0);
      };
      if (
        (await balanceAt(true)) !== statement.openingBalance ||
        (await balanceAt(false)) !== statement.closingBalance
      )
        this.conflict(
          'Statement balances differ from the ledger. Post missing transactions or opening balances before closing'
        );
      const row = await tx.financeBankStatement.update({
        where: { id, tenantId },
        data: { status: 'CLOSED', closedBy: u.userId, closedAt: new Date() },
      });
      await this.audit(tx, u, tenantId, 'STATEMENT_CLOSED', id);
      return row;
    });
  }

  async cancelStatement(u: CurrentUserData, id: string, reason: string) {
    return this.write(u, async (tx, tenantId) => {
      const statement = await tx.financeBankStatement.findFirst({ where: { tenantId, id } });
      if (!statement) throw new NotFoundException('Statement not found');
      if (statement.status === 'CANCELLED') return statement;
      if (statement.status !== 'OPEN') this.conflict('Closed statements cannot be cancelled');
      await tx.financeBankStatementLine.updateMany({
        where: { tenantId, statementId: id },
        data: { journalLineId: null },
      });
      const row = await tx.financeBankStatement.update({
        where: { tenantId, id },
        data: { status: 'CANCELLED' },
      });
      await this.audit(tx, u, tenantId, 'STATEMENT_CANCELLED', id, { reason });
      return row;
    });
  }

  async sync(u: CurrentUserData) {
    return this.write(u, async (tx, tenantId) => {
      const invoices = await tx.invoice.findMany({
        where: { tenantId },
        include: { payments: true },
      });
      for (const invoice of invoices) {
        if (invoice.status === 'DRAFT') continue;
        await postInvoice(tx, tenantId, invoice, u.userId);
        if (invoice.status === 'CANCELLED') {
          const a = await defaultAccounts(tx, tenantId);
          await postJournal(tx, tenantId, {
            source: 'INVOICE_CANCEL',
            sourceId: invoice.id,
            reference: invoice.invoiceNumber,
            description: 'Cancelled fee invoice',
            postingDate: invoice.updatedAt,
            createdBy: u.userId,
            lines: [
              { accountId: a['4000'], debit: invoice.totalAmount, credit: 0 },
              { accountId: a['1100'], debit: 0, credit: invoice.totalAmount },
            ],
          });
        }
        for (const p of invoice.payments.filter((p) =>
          ['COMPLETED', 'REFUNDED'].includes(p.status)
        )) {
          // Legacy REFUNDED rows without an adjustment have no auditable refund amount/date.
          if (p.status === 'REFUNDED' && !p.refundedAmount)
            throw new ConflictException(
              'Review legacy refunded receipt ' + p.reference + ' before importing'
            );
          await postPayment(tx, tenantId, p, u.userId);
        }
      }
      const runs = await tx.payrollRun.findMany({
        where: { tenantId, status: { in: ['APPROVED', 'PAID'] } },
        include: { period: true },
      });
      for (const run of runs) await postPayroll(tx, tenantId, run, u.userId);
      await this.audit(tx, u, tenantId, 'HISTORY_IMPORTED', tenantId, {
        invoices: invoices.length,
        payrollRuns: runs.length,
      });
      return { invoices: invoices.length, payrollRuns: runs.length };
    });
  }
}
