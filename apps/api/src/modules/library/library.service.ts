import { randomUUID } from 'crypto';

import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { BorrowingStatus, Prisma } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service';
import { TenantService } from '../../database/tenant.service';
import { defaultAccounts, lockFinance, postJournal } from '../finance/finance-posting';
import { managers } from '../workspace/records';

const active: BorrowingStatus[] = ['BORROWED', 'OVERDUE'];
const queued = ['WAITING', 'READY'];
const operators = [...managers, 'LIBRARIAN'];
const day = 86400000;
export const libraryDefaults = { dailyFine: 0, graceDays: 0, fineCap: 0, loanDays: 14, renewalDays: 14, maxRenewals: 1, holdDays: 3 };
export function schoolDay(now = new Date()) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  return ['year', 'month', 'day'].map(key => p.find(part => part.type === key)!.value).join('-');
}
export function loanFine(loan: { status: string; fine: number; dueDate: Date; dailyFine: number; graceDays: number; fineCap: number }, now = new Date()) {
  if (!['BORROWED','OVERDUE'].includes(loan.status)) return loan.fine;
  const late = Math.max(0, Math.round((Date.parse(schoolDay(now)) - Date.parse(loan.dueDate.toISOString().slice(0, 10))) / day) - loan.graceDays);
  const fine = Math.min(2147483647, late * loan.dailyFine);
  return Math.max(loan.fine, loan.fineCap ? Math.min(loan.fineCap, fine) : fine);
}
type Tx = Prisma.TransactionClient;

@Injectable()
export class LibraryService {
  constructor(private db: PrismaService, private tenants: TenantService) {}
  private tenant() { return this.tenants.requireTenantContext(); }
  private operator(user: any) { if (!operators.includes(user.role)) throw new ForbiddenException('Library staff access required'); }
  private async student(tx: Tx, user: any, requested?: string) {
    const row = await tx.student.findFirst({ where: { tenantId: this.tenant(), deletedAt: null, status: 'ACTIVE', ...(user.role === 'STUDENT' ? { userId: user.userId } : { id: requested || '' }) } });
    if (!row) throw new NotFoundException('Active student borrower not found');
    return row;
  }
  private async write<T>(work: (tx: Tx, tenantId: string) => Promise<T>): Promise<T> {
    const tenantId = this.tenant();
    try { return await this.db.$transaction(async tx => { await lockFinance(tx, tenantId); return work(tx, tenantId); }, { timeout: 30000, maxWait: 15000 }); }
    catch (error: any) {
      if (['P2002', 'P2034'].includes(error.code)) throw new ConflictException('The library record changed or this accession/barcode/reference is already in use. Refresh and try again.');
      throw error;
    }
  }
  private policy(tx: Tx, tenantId: string) { return tx.libraryPolicy.findUnique({ where: { tenantId } }).then(row => row || { ...libraryDefaults, tenantId }); }
  private audit(tx: Tx, user: any, action: string, id: string, changes?: Prisma.InputJsonObject) {
    return tx.auditLog.create({ data: { tenantId: this.tenant(), userId: user.userId, action: 'LIBRARY_' + action, entityType: 'library', entityId: id, changes } });
  }
  private async sync(tx: Tx, tenantId: string, bookId: string) {
    const [quantity, available] = await Promise.all([
      tx.bookCopy.count({ where: { tenantId, bookId, status: { not: 'WITHDRAWN' } } }),
      tx.bookCopy.count({ where: { tenantId, bookId, status: 'AVAILABLE' } }),
    ]);
    await tx.book.update({ where: { id: bookId, tenantId }, data: { quantity, available } });
  }
  private async addCopies(tx: Tx, tenantId: string, bookId: string, count: number) {
    const offset = await tx.bookCopy.count({ where: { tenantId, bookId } });
    if (count) await tx.bookCopy.createMany({ data: Array.from({ length: count }, (_, i) => {
      const id = randomUUID(), accessionNumber = 'LB-' + bookId.toUpperCase() + '-' + String(offset + i + 1).padStart(4, '0');
      return { id, tenantId, bookId, accessionNumber, barcode: 'LIB-' + id };
    }) });
  }
  // Supports old imported titles and tests that insert a title without using the catalog API.
  private async ensureCopies(tx: Tx, tenantId: string, bookId: string) {
    const book = await tx.book.findFirst({ where: { tenantId, id: bookId } });
    if (!book) throw new NotFoundException('Book not found');
    if (!await tx.bookCopy.count({ where: { tenantId, bookId } }) && book.quantity) {
      const loans = await tx.bookBorrowing.findMany({ where: { tenantId, bookId, status: { in: [...active, 'LOST'] } }, orderBy: [{ borrowDate: 'asc' }, { id: 'asc' }] });
      await this.addCopies(tx, tenantId, bookId, Math.max(book.quantity, loans.length));
      const copies = await tx.bookCopy.findMany({ where: { tenantId, bookId }, orderBy: { accessionNumber: 'asc' } });
      for (const [i, loan] of loans.entries()) {
        await tx.bookBorrowing.update({ where: { id: loan.id, tenantId }, data: { copyId: copies[i].id } });
        await tx.bookCopy.update({ where: { id: copies[i].id, tenantId }, data: { status: loan.status === 'LOST' ? 'LOST' : 'LOANED' } });
      }
      await this.sync(tx, tenantId, bookId);
    }
    return book;
  }
  private async holds(tx: Tx, tenantId: string, bookId: string, now = new Date()) {
    await this.ensureCopies(tx, tenantId, bookId);
    const expired = await tx.libraryReservation.findMany({ where: { tenantId, bookId, status: 'READY', expiresAt: { lte: now } } });
    for (const reservation of expired) {
      await tx.libraryReservation.update({ where: { id: reservation.id, tenantId }, data: { status: 'EXPIRED' } });
      if (reservation.copyId) await tx.bookCopy.updateMany({ where: { tenantId, id: reservation.copyId, status: 'HELD' }, data: { status: 'AVAILABLE' } });
    }
    const waiting = await tx.libraryReservation.findMany({ where: { tenantId, bookId, status: 'WAITING' }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
    const policy = await this.policy(tx, tenantId);
    for (const reservation of waiting) {
      const copy = await tx.bookCopy.findFirst({ where: { tenantId, bookId, status: 'AVAILABLE' }, orderBy: { accessionNumber: 'asc' } });
      if (!copy) break;
      const eligible = await tx.student.findFirst({ where: { id: reservation.studentId, tenantId, deletedAt: null, status: 'ACTIVE' } });
      if (!eligible) { await tx.libraryReservation.update({ where: { id: reservation.id, tenantId }, data: { status: 'CANCELLED' } }); continue; }
      await tx.bookCopy.update({ where: { id: copy.id, tenantId }, data: { status: 'HELD' } });
      await tx.libraryReservation.update({ where: { id: reservation.id, tenantId }, data: { status: 'READY', copyId: copy.id, expiresAt: new Date(now.getTime() + policy.holdDays * day) } });
    }
    await this.sync(tx, tenantId, bookId);
  }
  private date(value: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) throw new BadRequestException('Choose a valid date');
    return new Date(value);
  }
  async saveBook(user: any, data: Record<string, any>, id?: string) {
    this.operator(user);
    return this.write(async (tx, tenantId) => {
      const { quantity, ...details } = data;
      const book = id ? await this.ensureCopies(tx, tenantId, id) : await tx.book.create({ data: { ...details, tenantId, quantity: 0, available: 0 } as any });
      await this.holds(tx, tenantId, book.id);
      if (quantity !== undefined) {
        const count = await tx.bookCopy.count({ where: { tenantId, bookId: book.id, status: { not: 'WITHDRAWN' } } });
        if (quantity > count) await this.addCopies(tx, tenantId, book.id, quantity - count);
        else if (quantity < count) {
          const free = await tx.bookCopy.findMany({ where: { tenantId, bookId: book.id, status: 'AVAILABLE' }, orderBy: { createdAt: 'desc' }, take: count - quantity });
          if (free.length < count - quantity) throw new BadRequestException('Quantity cannot be smaller than copies on loan, held or lost');
          await tx.bookCopy.updateMany({ where: { tenantId, id: { in: free.map(c => c.id) } }, data: { status: 'WITHDRAWN' } });
        }
      }
      if (id) await tx.book.update({ where: { id, tenantId }, data: details });
      await this.holds(tx, tenantId, book.id);
      await this.audit(tx, user, id ? 'BOOK_UPDATED' : 'BOOK_CREATED', book.id);
      return { id: book.id };
    });
  }
  async saveCopy(user: any, dto: { bookId: string; accessionNumber: string; barcode: string }, id?: string) {
    this.operator(user);
    const accessionNumber = dto.accessionNumber.trim(), barcode = dto.barcode.trim();
    if (!accessionNumber || accessionNumber.length > 100 || !/^[\x21-\x7e]{1,64}$/.test(barcode)) throw new BadRequestException('Use an accession and a printable ASCII barcode (up to 64 characters)');
    return this.write(async (tx, tenantId) => {
      await this.ensureCopies(tx, tenantId, dto.bookId);
      const existing = id ? await tx.bookCopy.findFirst({ where: { tenantId, id, bookId: dto.bookId } }) : null;
      if (id && !existing) throw new NotFoundException('Copy not found');
      if (existing && existing.status !== 'AVAILABLE') throw new BadRequestException('Only available copies can be relabelled');
      const copy = id ? await tx.bookCopy.update({ where: { id, tenantId }, data: { accessionNumber, barcode } }) : await tx.bookCopy.create({ data: { tenantId, bookId: dto.bookId, accessionNumber, barcode } });
      await this.holds(tx, tenantId, dto.bookId); await this.audit(tx, user, 'COPY_LABELLED', copy.id);
      return { id: copy.id };
    });
  }
  async withdraw(user: any, id: string) {
    this.operator(user);
    return this.write(async (tx, tenantId) => {
      const copy = await tx.bookCopy.findFirst({ where: { tenantId, id } });
      if (!copy) throw new NotFoundException('Copy not found');
      if (copy.status !== 'AVAILABLE') throw new BadRequestException('Only available copies can be withdrawn');
      await tx.bookCopy.update({ where: { id, tenantId }, data: { status: 'WITHDRAWN' } });
      await this.sync(tx, tenantId, copy.bookId); await this.audit(tx, user, 'COPY_WITHDRAWN', id); return { id };
    });
  }
  async issue(user: any, dto: { bookId?: string; copyId?: string; barcode?: string; borrowerId: string; dueDate?: string }) {
    this.operator(user);
    return this.write(async (tx, tenantId) => {
      const borrower = await this.student(tx, user, dto.borrowerId);
      const selected = dto.copyId || dto.barcode ? await tx.bookCopy.findFirst({ where: { tenantId, ...(dto.copyId ? { id: dto.copyId } : { barcode: dto.barcode }) } }) : null;
      if ((dto.copyId || dto.barcode) && !selected) throw new NotFoundException('Barcode/copy not found');
      const bookId = selected?.bookId || dto.bookId;
      if (!bookId || (dto.bookId && dto.bookId !== bookId)) throw new BadRequestException('Choose the correct book or scan its copy barcode');
      await this.holds(tx, tenantId, bookId);
      if (await tx.bookBorrowing.findFirst({ where: { tenantId, borrowerType: 'STUDENT', borrowerId: borrower.id, bookId, status: { in: active as any } } })) throw new BadRequestException('This student already has this book on loan');
      const ownHold = await tx.libraryReservation.findFirst({ where: { tenantId, bookId, studentId: borrower.id, status: 'READY' } });
      const copy = selected ? await tx.bookCopy.findFirst({ where: { tenantId, id: selected.id } }) : ownHold ? await tx.bookCopy.findFirst({ where: { tenantId, id: ownHold.copyId! } }) : await tx.bookCopy.findFirst({ where: { tenantId, bookId, status: 'AVAILABLE' }, orderBy: { accessionNumber: 'asc' } });
      if (!copy || (copy.status !== 'AVAILABLE' && !(copy.status === 'HELD' && ownHold?.copyId === copy.id))) throw new BadRequestException('No copies are available; this copy may be reserved for another student');
      if (ownHold && ownHold.copyId !== copy.id) throw new BadRequestException('Issue the copy held for this student');
      const policy = await this.policy(tx, tenantId);
      const dueDate = dto.dueDate ? this.date(dto.dueDate) : new Date(Date.parse(schoolDay()) + policy.loanDays * day);
      if (dueDate.toISOString().slice(0, 10) < schoolDay()) throw new BadRequestException('Due date cannot be in the past');
      await tx.bookCopy.update({ where: { id: copy.id, tenantId }, data: { status: 'LOANED' } });
      if (ownHold) await tx.libraryReservation.update({ where: { id: ownHold.id, tenantId }, data: { status: 'FULFILLED' } });
      const loan = await tx.bookBorrowing.create({ data: { tenantId, bookId, copyId: copy.id, borrowerId: borrower.id, borrowerType: 'STUDENT', dueDate, dailyFine: policy.dailyFine, graceDays: policy.graceDays, fineCap: policy.fineCap } });
      await this.sync(tx, tenantId, bookId); await this.audit(tx, user, 'COPY_ISSUED', loan.id); return { id: loan.id };
    });
  }
  async returnLoan(user: any, id: string) {
    this.operator(user);
    return this.write(async (tx, tenantId) => {
      let loan = await tx.bookBorrowing.findFirst({ where: { tenantId, id } });
      if (!loan) throw new NotFoundException('Loan not found');
      if (!active.includes(loan.status)) return { id, fine: loan.fine };
      await this.ensureCopies(tx, tenantId, loan.bookId);
      loan = await tx.bookBorrowing.findFirstOrThrow({ where: { tenantId, id } });
      const fine = loanFine(loan);
      await tx.bookBorrowing.update({ where: { id, tenantId }, data: { status: 'RETURNED', returnDate: new Date(), fine } });
      if (loan.copyId) await tx.bookCopy.update({ where: { id: loan.copyId, tenantId }, data: { status: 'AVAILABLE' } });
      await this.holds(tx, tenantId, loan.bookId); await this.audit(tx, user, 'COPY_RETURNED', id, { fine }); return { id, fine };
    });
  }
  async reserve(user: any, bookId: string, studentId?: string) {
    if (user.role !== 'STUDENT') this.operator(user);
    return this.write(async (tx, tenantId) => {
      const student = await this.student(tx, user, studentId);
      await this.holds(tx, tenantId, bookId);
      if (await tx.bookBorrowing.findFirst({ where: { tenantId, bookId, borrowerId: student.id, borrowerType: 'STUDENT', status: { in: active as any } } })) throw new BadRequestException('Return the borrowed book before reserving it again');
      const previous = await tx.libraryReservation.findFirst({ where: { tenantId, bookId, studentId: student.id, status: { in: queued } } });
      if (previous) return { id: previous.id };
      const reservation = await tx.libraryReservation.create({ data: { tenantId, bookId, studentId: student.id } });
      await this.holds(tx, tenantId, bookId); await this.audit(tx, user, 'RESERVED', reservation.id); return { id: reservation.id };
    });
  }
  async cancel(user: any, id: string) {
    if (user.role !== 'STUDENT') this.operator(user);
    return this.write(async (tx, tenantId) => {
      const row = await tx.libraryReservation.findFirst({ where: { tenantId, id } });
      if (!row) throw new NotFoundException('Reservation not found');
      if (user.role === 'STUDENT' && row.studentId !== (await this.student(tx, user)).id) throw new ForbiddenException('This reservation belongs to another student');
      if (!queued.includes(row.status)) return { id };
      await tx.libraryReservation.update({ where: { tenantId, id }, data: { status: 'CANCELLED' } });
      if (row.copyId) await tx.bookCopy.updateMany({ where: { id: row.copyId, tenantId, status: 'HELD' }, data: { status: 'AVAILABLE' } });
      await this.holds(tx, tenantId, row.bookId); await this.audit(tx, user, 'RESERVATION_CANCELLED', id); return { id };
    });
  }
  async renew(user: any, id: string, expectedUpdatedAt: string) {
    if (user.role !== 'STUDENT') this.operator(user);
    return this.write(async (tx, tenantId) => {
      const row = await tx.bookBorrowing.findFirst({ where: { tenantId, id } });
      if (!row) throw new NotFoundException('Loan not found');
      if (user.role === 'STUDENT' && (row.borrowerType !== 'STUDENT' || row.borrowerId !== (await this.student(tx, user)).id)) throw new ForbiddenException('This loan belongs to another student');
      if (row.updatedAt.toISOString() !== expectedUpdatedAt) throw new ConflictException('Loan changed. Refresh before renewing.');
      if (!active.includes(row.status)) throw new BadRequestException('Only active loans can be renewed');
      if (row.dueDate.toISOString().slice(0, 10) < schoolDay()) throw new BadRequestException('Overdue books must be returned before borrowing again');
      await this.holds(tx, tenantId, row.bookId);
      const policy = await this.policy(tx, tenantId);
      if (row.renewalCount >= policy.maxRenewals) throw new BadRequestException('Renewal limit reached');
      if (await tx.libraryReservation.findFirst({ where: { tenantId, bookId: row.bookId, status: { in: queued }, studentId: { not: row.borrowerId } } })) throw new BadRequestException('Another student has reserved this book');
      const dueDate = new Date(row.dueDate.getTime() + policy.renewalDays * day);
      await tx.bookBorrowing.update({ where: { id, tenantId }, data: { dueDate, renewalCount: { increment: 1 } } });
      await this.audit(tx, user, 'RENEWED', id, { previousDueDate: row.dueDate.toISOString(), dueDate: dueDate.toISOString() }); return { id, dueDate };
    });
  }
  async savePolicy(user: any, dto: typeof libraryDefaults) {
    this.operator(user);
    return this.write(async (tx, tenantId) => {
      const policy = await tx.libraryPolicy.upsert({ where: { tenantId }, create: { tenantId, ...dto }, update: dto });
      await this.audit(tx, user, 'POLICY_UPDATED', tenantId, { ...dto }); return policy;
    });
  }
  async collect(user: any, id: string, dto: { amount: number; paymentMethod: string; reference?: string; idempotencyKey: string }) {
    this.operator(user);
    const reference = dto.reference?.trim() || null;
    if (dto.paymentMethod !== 'CASH' && !reference) throw new BadRequestException('Enter the confirmed payment reference');
    return this.write(async (tx, tenantId) => {
      const existing = await tx.libraryFinePayment.findUnique({ where: { tenantId_idempotencyKey: { tenantId, idempotencyKey: dto.idempotencyKey } } });
      if (existing) {
        if (existing.borrowingId !== id || existing.amount !== dto.amount || existing.paymentMethod !== dto.paymentMethod || existing.reference !== reference) throw new ConflictException('Payment retry key was used for different details');
        return existing;
      }
      const loan = await tx.bookBorrowing.findFirst({ where: { tenantId, id } });
      if (!loan) throw new NotFoundException('Loan not found');
      if (active.includes(loan.status)) throw new BadRequestException('Return the book to finalize its fine before collecting payment');
      if (!Number.isSafeInteger(dto.amount) || dto.amount <= 0 || dto.amount > loan.fine - loan.finePaid) throw new BadRequestException('Amount exceeds the outstanding fine');
      const paymentId = randomUUID();
      const payment = await tx.libraryFinePayment.create({ data: { id: paymentId, tenantId, borrowingId: id, amount: dto.amount, paymentMethod: dto.paymentMethod, reference, idempotencyKey: dto.idempotencyKey, receiptNumber: 'LF-' + paymentId.toUpperCase(), receivedBy: user.userId } });
      const accounts = await defaultAccounts(tx, tenantId);
      const income = await tx.financeAccount.upsert({ where: { tenantId_code: { tenantId, code: '4010' } }, create: { tenantId, code: '4010', name: 'Library fine income', type: 'INCOME' }, update: {} });
      await postJournal(tx, tenantId, { source: 'LIBRARY_FINE', sourceId: payment.id, reference: payment.receiptNumber, description: 'Library fine collection', postingDate: payment.createdAt, createdBy: user.userId, lines: [{ accountId: accounts[dto.paymentMethod === 'CASH' ? '1000' : '1010'], debit: dto.amount, credit: 0 }, { accountId: income.id, debit: 0, credit: dto.amount }] });
      await tx.bookBorrowing.update({ where: { tenantId, id }, data: { finePaid: { increment: dto.amount } } });
      await this.audit(tx, user, 'FINE_COLLECTED', payment.id, { amount: dto.amount, loanId: id }); return payment;
    });
  }
  async overview(user: any) {
    if (user.role !== 'STUDENT') this.operator(user);
    return this.write(async (tx, tenantId) => {
      const student = user.role === 'STUDENT' ? await this.student(tx, user) : null;
      const missing = await tx.book.findMany({ where: { tenantId, quantity: { gt: 0 }, copies: { none: {} } }, select: { id: true } });
      for (const book of missing) await this.ensureCopies(tx, tenantId, book.id);
      const queues = await tx.libraryReservation.findMany({ where: { tenantId, status: { in: queued } }, distinct: ['bookId'], select: { bookId: true } });
      for (const row of queues) await this.holds(tx, tenantId, row.bookId);
      const [books, loans, reservations, policy, students, school] = await Promise.all([
        tx.book.findMany({ where: { tenantId }, include: student ? undefined : { copies: { orderBy: { accessionNumber: 'asc' } } }, orderBy: { title: 'asc' } }),
        tx.bookBorrowing.findMany({ where: { tenantId, ...(student ? { borrowerId: student.id, borrowerType: 'STUDENT' } : {}) }, include: { book: true, copy: true, finePayments: { orderBy: { createdAt: 'desc' } } }, orderBy: { createdAt: 'desc' }, take: 5000 }),
        tx.libraryReservation.findMany({ where: { tenantId, ...(student ? { studentId: student.id } : {}) }, include: { book: true, copy: true, student: { select: { firstName: true, lastName: true } } }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: 5000 }),
        this.policy(tx, tenantId),
        student ? [] : tx.student.findMany({ where: { tenantId, deletedAt: null, status: 'ACTIVE' }, select: { id: true, firstName: true, lastName: true, admissionNumber: true }, orderBy: { firstName: 'asc' }, take: 5000 }),
        tx.tenant.findUnique({ where: { id: tenantId }, select: { name: true } }),
      ]);
      const names = new Map(students.map(s => [s.id, s.firstName + ' ' + s.lastName]));
      return { schoolName: school?.name, books, students, policy, reservations, loans: loans.map(loan => ({ ...loan, borrowerName: student ? student.firstName + ' ' + student.lastName : names.get(loan.borrowerId) || loan.borrowerId, assessedFine: loanFine(loan), balance: Math.max(0, loanFine(loan) - loan.finePaid), status: active.includes(loan.status) && loan.dueDate.toISOString().slice(0, 10) < schoolDay() ? 'OVERDUE' : loan.status })) };
    });
  }
}
