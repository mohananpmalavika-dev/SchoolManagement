import { createHash, randomUUID } from 'node:crypto';

import { ForbiddenException, NotFoundException } from '@nestjs/common';

import { TenantService } from '../../database/tenant.service';
import { OperationsService } from '../operations/operations.service';

import { CertificatesService } from './certificates.service';

describe('Saved certificate issuance and verification', () => {
  const tenantId = randomUUID(), studentId = randomUUID(), foreignStudentId = randomUUID();
  const manager = { userId: randomUUID(), role: 'PRINCIPAL', firstName: 'School', lastName: 'Principal' };
  const student = { id: studentId, tenantId, status: 'ACTIVE', firstName: 'Saved', lastName: 'Student', admissionNumber: 'ADM-001', currentClass: { name: 'Class 5' }, guardianLinks: [] };
  let tenants: TenantService, db: any, service: CertificatesService;
  let saved: any[];
  const scope = <T>(work: () => T) => tenants.run(() => { tenants.setTenantId(tenantId); return work(); });
  const input = () => ({ studentId, type: 'BONAFIDE', remarks: 'Enrolled in this school.' });

  beforeEach(() => {
    saved = [];
    student.status = 'ACTIVE';
    tenants = new TenantService();
    db = {
      student: {
        findFirst: jest.fn(async ({ where }) => where.id === studentId && where.tenantId === tenantId ? student : null),
        updateMany: jest.fn(async () => { if (student.status === 'TRANSFERRED') return { count: 0 }; student.status = 'TRANSFERRED'; return { count: 1 }; }),
      },
      invoice: { aggregate: jest.fn().mockResolvedValue({ _sum: { balanceAmount: 0 }, _count: 0 }) },
      bookBorrowing: { count: jest.fn().mockResolvedValue(0) },
      travelAssignment: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
      tenant: { findFirst: jest.fn().mockResolvedValue({ name: 'Saved School' }) },
      issuedCertificate: {
        create: jest.fn(async ({ data }) => { const row = { ...data, id: randomUUID(), issuedAt: new Date(), revokedAt: null }; saved.push(row); return row; }),
        findUnique: jest.fn(async ({ where }) => saved.find(row => row.verificationHash === where.verificationHash) || null),
        updateMany: jest.fn(async ({ where, data }) => {
          const row = saved.find(record => record.id === where.id && record.tenantId === where.tenantId && !record.revokedAt);
          if (!row) return { count: 0 };
          Object.assign(row, data);
          return { count: 1 };
        }),
      },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    db.$transaction = jest.fn(async work => {
      const before = [...saved];
      try { return await work(db); } catch (error) { saved = before; throw error; }
    });
    service = new CertificatesService(new OperationsService(db, tenants, {} as any));
  });

  it('saves authenticated tenant and student facts with a cryptographically random token hash', async () => {
    const row = await scope(() => service.issue(manager, input()));
    expect(row).toMatchObject({ tenantId, studentId, type: 'BONAFIDE', issuedBy: manager.userId,
      snapshot: { studentName: 'Saved Student', admissionNumber: 'ADM-001', className: 'Class 5', institution: 'Saved School', remarks: input().remarks, issuedBy: 'School Principal' } });
    const token = (row.snapshot as { verificationToken: string }).verificationToken;
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    expect(row.verificationHash).toBe(createHash('sha256').update(token).digest('hex'));
    expect(row.verificationHash).not.toBe(token);
    expect(db.student.findFirst.mock.calls[0][0].where).toEqual({ id: studentId, tenantId, deletedAt: null });
    expect(db.$transaction).toHaveBeenCalledTimes(1);
    expect(db.auditLog.create).toHaveBeenCalledWith({ data: { tenantId, userId: manager.userId, action: 'CERTIFICATE_ISSUED', entityType: 'schoolOperation', entityId: row.id } });
  });

  it.each(['BONAFIDE', 'CHARACTER', 'ID_CARD'])('persists a distinct %s issuance', async type => {
    const first = await scope(() => service.issue(manager, { ...input(), type }));
    const second = await scope(() => service.issue(manager, { ...input(), type }));
    expect(first.type).toBe(type);
    expect(first.referenceNumber).not.toBe(second.referenceNumber);
    expect(first.verificationHash).not.toBe(second.verificationHash);
  });

  it('issues one transfer certificate and rejects repeated issuance', async () => {
    const transfer = { ...input(), type: 'TRANSFER' };
    await scope(() => service.issue(manager, transfer));
    expect(saved).toHaveLength(1);
    expect(saved[0].type).toBe('TRANSFER');
    await expect(scope(() => service.issue(manager, transfer))).rejects.toThrow('already been issued');
  });

  it.each(['false', 'true', 1, {}])('rejects malformed clearance override %j', async forceClearance => {
    await expect(scope(() => service.issue(manager, { ...input(), type: 'TRANSFER', forceClearance }))).rejects.toThrow('true or false');
    expect(saved).toHaveLength(0);
  });

  it.each(['PARENT', 'STUDENT', 'TEACHER', 'ACCOUNTANT', 'RECEPTIONIST'])(
    'prevents %s from issuing official documents', async role => {
      await expect(scope(() => service.issue({ ...manager, role }, input()))).rejects.toThrow(ForbiddenException);
      expect(db.issuedCertificate.create).not.toHaveBeenCalled();
    },
  );

  it('requires authenticated tenant context before querying records', async () => {
    await expect(service.issue(manager, input())).rejects.toThrow('Tenant context required');
    expect(db.student.findFirst).not.toHaveBeenCalled();
  });

  it('rejects students outside the authenticated tenant', async () => {
    await expect(scope(() => service.issue(manager, { ...input(), studentId: foreignStudentId }))).rejects.toThrow(NotFoundException);
    expect(db.issuedCertificate.create).not.toHaveBeenCalled();
  });

  it.each(['tenantId', 'snapshot', 'verificationHash', 'referenceNumber', 'issuedBy'])(
    'rejects client-supplied %s instead of overwriting official facts', async field => {
      await expect(scope(() => service.issue(manager, { ...input(), [field]: 'forged' }))).rejects.toThrow('Unknown field');
      expect(db.issuedCertificate.create).not.toHaveBeenCalled();
    },
  );

  it('does not invent an institution if the school record is missing', async () => {
    db.tenant.findFirst.mockResolvedValue(null);
    await expect(scope(() => service.issue(manager, input()))).rejects.toThrow('School not found');
    expect(saved).toHaveLength(0);
  });

  it('rolls back issuance if its audit record cannot be saved', async () => {
    db.auditLog.create.mockRejectedValue(new Error('Audit unavailable'));
    await expect(scope(() => service.issue(manager, input()))).rejects.toThrow('Audit unavailable');
    expect(saved).toHaveLength(0);
  });

  it('verifies the persisted issuance through a fresh service without exposing student data', async () => {
    const row = await scope(() => service.issue(manager, input()));
    const fresh = new CertificatesService(new OperationsService(db, tenants, {} as any));
    const result = await scope(async () => {
      const verification = await fresh.verifyCertificate((row.snapshot as { verificationToken: string }).verificationToken);
      expect(tenants.getTenantId()).toBe(tenantId);
      return verification;
    });
    expect(result).toEqual({ valid: true, type: row.type, referenceNumber: row.referenceNumber, issuedAt: row.issuedAt, institution: 'Saved School' });
    expect(db.student.findFirst).toHaveBeenCalledTimes(1); // Verification never treats a student lookup as proof of issuance.
  });

  it.each(['ADM-001', 'KPS-2024-101', 'BON/2026/112', 'TC-KPS-2024-103-8F3D1A', 'a'.repeat(63), ''])('rejects non-token input %s', async value => {
    await expect(service.verifyCertificate(value)).resolves.toEqual({ valid: false });
    expect(db.issuedCertificate.findUnique).not.toHaveBeenCalled();
  });

  it('rejects unissued and altered tokens even when a real student exists', async () => {
    const row = await scope(() => service.issue(manager, input()));
    const token = (row.snapshot as { verificationToken: string }).verificationToken;
    const altered = (token[0] === 'a' ? 'b' : 'a') + token.slice(1);
    await expect(service.verifyCertificate(altered)).resolves.toEqual({ valid: false });
    await expect(service.verifyCertificate('0'.repeat(64))).resolves.toEqual({ valid: false });
    await expect(service.verifyCertificate(row.referenceNumber)).resolves.toEqual({ valid: false });
    await expect(service.verifyCertificate(row.verificationHash)).resolves.toEqual({ valid: false });
  });

  it('revokes a saved record and rejects its previously valid verification token', async () => {
    const row = await scope(() => service.issue(manager, input()));
    await scope(() => service.revoke(manager, row.id, 'Issued in error'));
    await expect(service.verifyCertificate((row.snapshot as { verificationToken: string }).verificationToken)).resolves.toMatchObject({ valid: false });
    expect(row.revocationReason).toBe('Issued in error');
  });

  it('prevents another tenant from revoking a certificate', async () => {
    const row = await scope(() => service.issue(manager, input()));
    await expect(tenants.run(() => { tenants.setTenantId(randomUUID()); return service.revoke(manager, row.id, 'Forged revocation'); })).rejects.toThrow(NotFoundException);
    await expect(service.verifyCertificate((row.snapshot as { verificationToken: string }).verificationToken)).resolves.toMatchObject({ valid: true });
  });
});
