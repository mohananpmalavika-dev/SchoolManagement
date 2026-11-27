import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

export type FinanceTx = Prisma.TransactionClient;
export const chart = [
  ['1000', 'Cash', 'ASSET', false],
  ['1010', 'School bank', 'ASSET', true],
  ['1100', 'Student receivables', 'ASSET', false],
  ['2100', 'Salary payable', 'LIABILITY', false],
  ['2110', 'Payroll deductions payable', 'LIABILITY', false],
  ['3000', 'Opening equity', 'EQUITY', false],
  ['4000', 'School fee income', 'INCOME', false],
  ['5000', 'Operating expenses', 'EXPENSE', false],
  ['5100', 'Salary expense', 'EXPENSE', false],
] as const;

export function minor(value: number, allowZero = false) {
  if (!Number.isSafeInteger(value) || value < (allowZero ? 0 : 1) || value > 2147483647)
    throw new BadRequestException('Use whole minor units within the supported amount');
  return value;
}

export function salaryMinor(value: number) {
  if (!Number.isFinite(value) || value < 0) throw new BadRequestException('Invalid payroll amount');
  return minor(Math.round(value * 100), true);
}

// Shared lock order with HR: tenant first, then source records. This also serializes
// closing bank statements against every writer of bank journal lines.
export async function lockFinance(db: FinanceTx, tenantId: string) {
  await db.tenant.update({ where: { id: tenantId }, data: { updatedAt: new Date() } });
}

const chartCache = new WeakMap<object, Map<string, Record<string, string>>>();
export async function defaultAccounts(db: FinanceTx, tenantId: string) {
  const cache = chartCache.get(db) || new Map<string, Record<string, string>>();
  chartCache.set(db, cache);
  if (cache.has(tenantId)) return cache.get(tenantId)!;
  const accounts: Record<string, string> = {};
  for (const [code, name, type, isBank] of chart) {
    const account = await db.financeAccount.upsert({
      where: { tenantId_code: { tenantId, code } },
      create: { tenantId, code, name, type, isBank },
      update: {},
    });
    accounts[code] = account.id;
  }
  cache.set(tenantId, accounts);
  return accounts;
}

export type PostingLine = { accountId: string; debit: number; credit: number };
export function balanced(lines: PostingLine[]) {
  if (lines.length < 2 || lines.length > 200)
    throw new BadRequestException('Use between 2 and 200 journal lines');
  let debit = 0,
    credit = 0;
  for (const line of lines) {
    minor(line.debit, true);
    minor(line.credit, true);
    if (line.debit > 0 === line.credit > 0)
      throw new BadRequestException('Each line must contain either a debit or a credit');
    debit += line.debit;
    credit += line.credit;
  }
  if (!Number.isSafeInteger(debit) || debit !== credit)
    throw new BadRequestException('Journal debits and credits must balance');
}

export async function postJournal(
  db: FinanceTx,
  tenantId: string,
  entry: {
    source: string;
    sourceId: string;
    reference: string;
    description: string;
    postingDate: Date;
    createdBy?: string;
    lines: PostingLine[];
  }
) {
  balanced(entry.lines);
  const existing = await db.financeJournal.findFirst({
    where: { tenantId, source: entry.source, sourceId: entry.sourceId },
    include: { lines: true },
  });
  if (existing) return existing;
  const accounts = await db.financeAccount.findMany({
    where: { tenantId, id: { in: entry.lines.map((l) => l.accountId) } },
  });
  if (new Set(entry.lines.map((l) => l.accountId)).size !== accounts.length)
    throw new BadRequestException('Account not found in this school');
  const closed = await db.financeBankStatement.findFirst({
    where: {
      tenantId,
      status: 'CLOSED',
      endDate: { gte: entry.postingDate },
      accountId: { in: accounts.filter((a) => a.isBank).map((a) => a.id) },
    },
  });
  if (closed)
    throw new ConflictException(
      'This bank period is reconciled. Post corrections in an open period'
    );
  const { lines, ...data } = entry;
  return db.financeJournal.create({
    data: { ...data, tenantId, lines: { create: lines } },
    include: { lines: true },
  });
}

export async function postInvoice(
  db: FinanceTx,
  tenantId: string,
  invoice: { id: string; totalAmount: number; invoiceNumber: string; createdAt: Date },
  createdBy?: string
) {
  const a = await defaultAccounts(db, tenantId);
  return postJournal(db, tenantId, {
    source: 'INVOICE',
    sourceId: invoice.id,
    reference: invoice.invoiceNumber,
    description: 'Fee invoice',
    postingDate: invoice.createdAt,
    createdBy,
    lines: [
      { accountId: a['1100'], debit: invoice.totalAmount, credit: 0 },
      { accountId: a['4000'], debit: 0, credit: invoice.totalAmount },
    ],
  });
}

export async function postPayment(
  db: FinanceTx,
  tenantId: string,
  payment: {
    id: string;
    amount: number;
    reference: string;
    paymentDate: Date;
    paymentMethod: string;
  },
  createdBy?: string
) {
  const a = await defaultAccounts(db, tenantId);
  return postJournal(db, tenantId, {
    source: 'PAYMENT',
    sourceId: payment.id,
    reference: payment.reference,
    description: 'Fee receipt',
    postingDate: payment.paymentDate,
    createdBy,
    lines: [
      {
        accountId: a[payment.paymentMethod === 'CASH' ? '1000' : '1010'],
        debit: payment.amount,
        credit: 0,
      },
      { accountId: a['1100'], debit: 0, credit: payment.amount },
    ],
  });
}

export async function postPayroll(
  db: FinanceTx,
  tenantId: string,
  run: {
    id: string;
    totalGrossSalary: number;
    totalDeductions: number;
    totalNetSalary: number;
    period: { endDate: Date };
  },
  createdBy?: string
) {
  const gross = salaryMinor(run.totalGrossSalary),
    deductions = salaryMinor(run.totalDeductions),
    net = salaryMinor(run.totalNetSalary);
  if (gross !== deductions + net)
    throw new ConflictException('Payroll amounts do not balance in minor units');
  if (!gross) return null;
  const a = await defaultAccounts(db, tenantId);
  return postJournal(db, tenantId, {
    source: 'PAYROLL',
    sourceId: run.id,
    reference: run.id,
    description: 'Approved payroll accrual',
    postingDate: run.period.endDate,
    createdBy,
    lines: [
      { accountId: a['5100'], debit: gross, credit: 0 },
      { accountId: a['2100'], debit: 0, credit: net },
      { accountId: a['2110'], debit: 0, credit: deductions },
    ].filter((l) => l.debit || l.credit),
  });
}
