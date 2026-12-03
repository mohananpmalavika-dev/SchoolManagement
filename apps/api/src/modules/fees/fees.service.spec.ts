import { PaymentMethod } from '@krypton/types';

import { FeesService } from './fees.service';

describe('FeesService Cheque Clearing, Bounce & Overdue Sweep', () => {
  const tenantId = 'tenant-1';

  it('creates pending cheque payment without reducing balance until cleared', async () => {
    const invoiceState = {
      id: 'inv-1',
      tenantId,
      invoiceNumber: 'INV-2026-001',
      totalAmount: 100000,
      paidAmount: 0,
      balanceAmount: 100000,
      status: 'PENDING',
      createdAt: new Date(),
    };
    const payments: any[] = [];
    const accounts = [{ id: 'acc-1000', code: '1000' }, { id: 'acc-1010', code: '1010' }, { id: 'acc-1100', code: '1100' }, { id: 'acc-4000', code: '4000' }];

    const tx: any = {
      tenant: { update: jest.fn().mockResolvedValue({}) },
      payment: {
        findFirst: jest.fn(async ({ where }) => payments.find((p) => (where.id ? p.id === where.id : p.reference === where.reference)) || null),
        create: jest.fn(async ({ data }) => {
          const row = { id: 'pay-1', ...data };
          payments.push(row);
          return row;
        }),
        update: jest.fn(async ({ where, data }) => {
          const row = payments.find((p) => p.id === where.id);
          Object.assign(row, data);
          return row;
        }),
      },
      invoice: {
        findFirst: jest.fn(async () => invoiceState),
        findFirstOrThrow: jest.fn(async () => invoiceState),
        updateMany: jest.fn(async ({ data }) => {
          if (data.paidAmount?.increment) invoiceState.paidAmount += data.paidAmount.increment;
          if (data.balanceAmount?.decrement) invoiceState.balanceAmount -= data.balanceAmount.decrement;
          return { count: 1 };
        }),
        update: jest.fn(async ({ data }) => {
          Object.assign(invoiceState, data);
          return invoiceState;
        }),
      },
      financeAccount: {
        upsert: jest.fn(async ({ create }) => accounts.find((a) => a.code === create.code) || { id: 'acc-' + create.code }),
        findMany: jest.fn(async ({ where }) => accounts.filter((a) => where.id.in.includes(a.id))),
      },
      financeJournal: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'j-1', lines: [] }),
      },
      financeBankStatement: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    const prisma: any = {
      ...tx,
      $transaction: jest.fn(async (fn) => fn(tx)),
    };
    const service = new FeesService(prisma, { requireTenantContext: () => tenantId } as any);

    const pending = await service.recordPayment(
      {
        invoiceId: 'inv-1',
        amount: 50000,
        paymentMethod: PaymentMethod.CHEQUE,
        reference: 'CHQ-10023',
        pendingClearance: true,
      },
      'user-1',
    );

    expect(pending.status).toBe('PENDING');
    expect(invoiceState.balanceAmount).toBe(100000);
    expect(invoiceState.paidAmount).toBe(0);

    const cleared = await service.clearPayment('pay-1', 'user-1');
    expect(cleared.status).toBe('COMPLETED');
    expect(cleared.receiptIssued).toBe(true);
    expect(cleared.receiptNumber?.startsWith('RCT-')).toBe(true);
    expect(invoiceState.balanceAmount).toBe(50000);
    expect(invoiceState.paidAmount).toBe(50000);
    expect(invoiceState.status).toBe('PARTIALLY_PAID');
  });

  it('marks pending cheque as bounced and adds optional dishonour charge', async () => {
    const invoiceState = {
      id: 'inv-1',
      tenantId,
      invoiceNumber: 'INV-2026-001',
      totalAmount: 100000,
      paidAmount: 0,
      balanceAmount: 100000,
      status: 'PENDING',
      createdAt: new Date(),
    };
    const paymentRow: any = {
      id: 'pay-2',
      tenantId,
      invoiceId: 'inv-1',
      amount: 50000,
      reference: 'CHQ-999',
      status: 'PENDING',
      notes: 'Pending bank clearing',
      processedBy: 'user-1',
    };
    const accounts = [{ id: 'acc-1100', code: '1100' }, { id: 'acc-4000', code: '4000' }];
    const tx: any = {
      tenant: { update: jest.fn().mockResolvedValue({}) },
      payment: {
        findFirst: jest.fn().mockResolvedValue(paymentRow),
        update: jest.fn(async ({ data }) => {
          Object.assign(paymentRow, data);
          return paymentRow;
        }),
      },
      invoice: {
        findFirstOrThrow: jest.fn(async () => invoiceState),
        update: jest.fn(async ({ data }) => {
          if (data.totalAmount?.increment) invoiceState.totalAmount += data.totalAmount.increment;
          if (data.balanceAmount?.increment) invoiceState.balanceAmount += data.balanceAmount.increment;
          if (data.status) invoiceState.status = data.status;
          return invoiceState;
        }),
      },
      invoiceItem: { create: jest.fn().mockResolvedValue({}) },
      financeAccount: {
        upsert: jest.fn(async ({ create }) => accounts.find((a) => a.code === create.code) || { id: 'acc-' + create.code }),
        findMany: jest.fn(async ({ where }) => accounts.filter((a) => where.id.in.includes(a.id))),
      },
      financeJournal: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'j-2', lines: [] }),
      },
      financeBankStatement: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    const prisma: any = { ...tx, $transaction: jest.fn(async (fn) => fn(tx)) };
    const service = new FeesService(prisma, { requireTenantContext: () => tenantId } as any);

    const bounced = await service.bouncePayment('pay-2', { reason: 'Insufficient funds', bounceFee: 25000 }, 'user-1');
    expect(bounced.status).toBe('FAILED');
    expect(bounced.notes).toContain('Insufficient funds');
    expect(invoiceState.balanceAmount).toBe(125000);
    expect(invoiceState.status).toBe('OVERDUE');
  });
});
