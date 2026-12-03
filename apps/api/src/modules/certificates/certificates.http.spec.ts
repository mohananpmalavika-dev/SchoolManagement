import { randomUUID } from 'node:crypto';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PortalScopeGuard } from '../../common/guards/portal-scope.guard';
import { PrismaService } from '../../database/prisma.service';
import { TenantService } from '../../database/tenant.service';
import { JwtStrategy } from '../auth/strategies/jwt.strategy';
import { AdmissionAccountsService } from '../operations/admission-accounts.service';
import { OperationsService } from '../operations/operations.service';

import { CertificatesController } from './certificates.controller';
import { CertificatesService } from './certificates.service';

describe('Certificate HTTP routes with authenticated identities', () => {
  const tenantId = randomUUID(), studentId = randomUUID(), principalId = randomUUID(), parentId = randomUUID(), outsiderId = randomUUID();
  const secret = 'isolated-certificate-http-test-secret';
  const jwt = new JwtService({ secret });
  const bearer = (userId = principalId) => 'Bearer ' + jwt.sign({ sub: userId, type: 'access', ver: 0 });
  const body = { studentId, type: 'BONAFIDE', remarks: 'School approved statement.' };
  const originalEnv = process.env.NODE_ENV;
  let app: INestApplication, saved: any[];

  beforeAll(async () => {
    process.env.NODE_ENV = 'production';
    const db: any = {
      user: { findUnique: jest.fn(async ({ where }) => ({
        id: where.id, role: where.id === parentId ? 'PARENT' : 'PRINCIPAL', isActive: true, tokenVersion: 0,
        tenantId: where.id === outsiderId ? 'other-tenant' : tenantId,
        firstName: 'Saved', lastName: 'Principal', tenant: { status: 'ACTIVE' },
      })) },
      student: { findFirst: jest.fn(async ({ where }) => where.id === studentId && where.tenantId === tenantId ? {
        id: studentId, firstName: 'Saved', lastName: 'Student', admissionNumber: 'ADM-001', currentClass: { name: 'Class 5' }, guardianLinks: [],
      } : null) },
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
    db.$transaction = jest.fn(work => work(db));
    const module = await Test.createTestingModule({
      imports: [PassportModule.register({ defaultStrategy: 'jwt' })],
      controllers: [CertificatesController],
      providers: [CertificatesService, OperationsService, JwtStrategy, TenantService,
        { provide: AdmissionAccountsService, useValue: {} },
        { provide: PrismaService, useValue: db },
        { provide: ConfigService, useValue: { getOrThrow: () => secret } },
      ],
    }).compile();
    app = module.createNestApplication();
    const tenants = module.get(TenantService);
    app.use((_req: unknown, _res: unknown, next: () => void) => tenants.run(() => next()));
    app.useGlobalGuards(new JwtAuthGuard(module.get(Reflector)), new PortalScopeGuard(module.get(Reflector), tenants));
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
  });

  beforeEach(() => { saved = []; });
  afterAll(async () => {
    await app?.close();
    if (originalEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalEnv;
  });

  it('requires authentication to issue a document', async () => {
    await request(app.getHttpServer()).post('/certificates').send(body).expect(401);
    expect(saved).toHaveLength(0);
  });

  it('rejects a signed-in parent and a manager from another tenant', async () => {
    await request(app.getHttpServer()).post('/certificates').set('Authorization', bearer(parentId)).send(body).expect(403);
    await request(app.getHttpServer()).post('/certificates').set('Authorization', bearer(outsiderId)).send(body).expect(404);
    expect(saved).toHaveLength(0);
  });

  it('issues in production, verifies publicly, and rejects the token after revocation', async () => {
    const issued = await request(app.getHttpServer()).post('/certificates').set('Authorization', bearer()).send(body).expect(201);
    const token = issued.body.snapshot.verificationToken;
    expect(issued.body.issuedBy).toBe(principalId);
    expect(issued.body.tenantId).toBe(tenantId);
    const verified = await request(app.getHttpServer()).get('/certificates/verify/' + token).expect(200);
    expect(verified.body).toMatchObject({ valid: true, institution: 'Saved School', referenceNumber: issued.body.referenceNumber });
    expect(verified.body).not.toHaveProperty('snapshot');
    expect(verified.body).not.toHaveProperty('student');
    await request(app.getHttpServer()).post('/certificates/' + issued.body.id + '/revoke').set('Authorization', bearer()).send({ reason: 'Issued in error' }).expect(201);
    const revoked = await request(app.getHttpServer()).get('/certificates/verify/' + token).expect(200);
    expect(revoked.body.valid).toBe(false);
  });

  it('never verifies an admission number or an unissued token', async () => {
    for (const token of ['ADM-001', 'a'.repeat(64)]) {
      const res = await request(app.getHttpServer()).get('/certificates/verify/' + token).expect(200);
      expect(res.body).toEqual({ valid: false });
    }
  });

  it.each(['transfer', 'bonafide', 'character', 'id-card'])('retires GET generation for %s', async type => {
    await request(app.getHttpServer()).get('/certificates/' + type + '/' + studentId).set('Authorization', bearer()).expect(410);
    expect(saved).toHaveLength(0);
  });

  it('rejects forged fields and incomplete issuance requests', async () => {
    await request(app.getHttpServer()).post('/certificates').set('Authorization', bearer()).send({ ...body, tenantId: 'forged' }).expect(400);
    await request(app.getHttpServer()).post('/certificates').set('Authorization', bearer()).send({ studentId, type: 'BONAFIDE' }).expect(400);
    expect(saved).toHaveLength(0);
  });
});
