import { randomUUID } from 'node:crypto';

import { ConflictException } from '@nestjs/common';

import { OperationsService } from './operations.service';

describe('OperationsService Transfer Certificate Clearance & Student Exit', () => {
  const actor = { userId: 'principal-1', role: 'PRINCIPAL', firstName: 'Dr.', lastName: 'Nair' };
  const tenantId = randomUUID();
  const studentId = randomUUID();

  it('blocks TC issuance when unpaid fees or active library loans exist', async () => {
    const db: any = {
      student: {
        findFirst: jest.fn().mockResolvedValue({
          id: studentId,
          firstName: 'Aarav',
          lastName: 'Menon',
          admissionNumber: 'KPS001',
          status: 'ACTIVE',
          currentClass: { name: 'Class 8' },
          guardianLinks: [],
        }),
      },
      tenant: { findFirst: jest.fn().mockResolvedValue({ name: 'Krypton School' }) },
      invoice: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { balanceAmount: 450000 }, _count: 1 }),
      },
      bookBorrowing: { count: jest.fn().mockResolvedValue(2) },
    };

    const service = new OperationsService(db, { requireTenantContext: () => tenantId } as any, {} as any);
    await expect(
      service.issueCertificate(actor, {
        studentId,
        type: 'TRANSFER',
        remarks: 'Parent relocating to Bengaluru.',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('transitions student to TRANSFERRED, clears class & transport assignment on TC issuance', async () => {
    const studentUpdate = jest.fn().mockResolvedValue({ count: 1 });
    const travelDelete = jest.fn().mockResolvedValue({ count: 1 });
    const auditCreate = jest.fn().mockResolvedValue({});
    const db: any = {
      student: {
        findFirst: jest.fn().mockResolvedValue({
          id: studentId,
          firstName: 'Aarav',
          lastName: 'Menon',
          admissionNumber: 'KPS001',
          status: 'ACTIVE',
          currentClass: { name: 'Class 8' },
          guardianLinks: [],
        }),
        updateMany: studentUpdate,
      },
      tenant: { findFirst: jest.fn().mockResolvedValue({ name: 'Krypton School' }) },
      invoice: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { balanceAmount: 0 }, _count: 0 }),
      },
      bookBorrowing: { count: jest.fn().mockResolvedValue(0) },
      issuedCertificate: {
        create: jest.fn(async ({ data }) => ({ id: 'cert-1', ...data })),
      },
      travelAssignment: { deleteMany: travelDelete },
      auditLog: { create: auditCreate },
      $transaction: jest.fn(async (work) => work(db)),
    };

    const service = new OperationsService(db, { requireTenantContext: () => tenantId } as any, {} as any);
    const cert = await service.issueCertificate(actor, {
      studentId,
      type: 'TRANSFER',
      remarks: 'Completed Grade 8 with good conduct.',
    });

    expect(cert.type).toBe('TRANSFER');
    expect(studentUpdate).toHaveBeenCalledWith({
      where: { id: studentId, tenantId, deletedAt: null, status: { not: 'TRANSFERRED' } },
      data: { status: 'TRANSFERRED', currentClassId: null, currentStreamId: null },
    });
    expect(travelDelete).toHaveBeenCalledWith({ where: { tenantId, studentId } });
    expect(auditCreate).toHaveBeenCalledTimes(2);
  });
});
