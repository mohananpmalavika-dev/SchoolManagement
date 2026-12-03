import { randomUUID } from 'node:crypto';

import { BadRequestException, ConflictException, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { defer, lastValueFrom, of, throwError } from 'rxjs';

import { OfflineWriteInterceptor } from './offline-write.interceptor';

describe('Durable offline write receipts', () => {
  const tenantId = randomUUID(), userId = randomUUID();
  let db: any, interceptor: OfflineWriteInterceptor, rows: Map<string, any>;
  function context(commandId = randomUUID(), extra: any = {}) {
    const req = { method: 'POST', path: '/api/v1/operations/admissions', user: { userId, role: 'PRINCIPAL' }, body: { data: { firstName: 'Saved' } },
      headers: { 'x-offline-command-id': commandId, 'x-offline-user-id': userId, 'x-offline-tenant-id': tenantId }, ...extra };
    const res = { statusCode: 201, status: jest.fn() };
    return { req, res, ctx: { switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }) } as ExecutionContext };
  }
  beforeEach(() => {
    rows = new Map();
    db = {
      $queryRaw: jest.fn(async (sql: TemplateStringsArray, ...values: any[]) => {
        if (sql.join('').includes('INSERT')) {
          const [id, tenant, user, command, requestHash] = values;
          const key = [tenant, user, command].join(':');
          if (rows.has(key)) return [];
          rows.set(key, { id, requestHash, status: 'IN_PROGRESS' }); return [{ id }];
        }
        return [rows.get(values.join(':'))].filter(Boolean);
      }),
      $executeRaw: jest.fn(async (sql: TemplateStringsArray, ...values: any[]) => {
        const completed = sql.join('').includes("status='COMPLETED'");
        const [status, httpStatus, response, tenant, user, command] = completed ? ['COMPLETED', ...values] : values;
        Object.assign(rows.get([tenant, user, command].join(':')), { status, httpStatus, response: JSON.parse(response) }); return 1;
      }),
    };
    interceptor = new OfflineWriteInterceptor(db, { requireTenantContext: () => tenantId } as any);
  });

  it('executes a write once and returns its saved outcome on retry', async () => {
    const test = context(), handler = { handle: jest.fn(() => of({ receipt: 'saved' })) };
    expect(await lastValueFrom(interceptor.intercept(test.ctx, handler))).toEqual({ receipt: 'saved' });
    const fresh = new OfflineWriteInterceptor(db, { requireTenantContext: () => tenantId } as any);
    expect(await lastValueFrom(fresh.intercept(test.ctx, handler))).toEqual({ receipt: 'saved' });
    expect(handler.handle).toHaveBeenCalledTimes(1);
    expect(test.res.status).toHaveBeenCalledWith(201);
  });
  it('requires the original authenticated user and school before reserving anything', async () => {
    const test = context(); test.req.headers['x-offline-user-id'] = randomUUID();
    await expect(lastValueFrom(interceptor.intercept(test.ctx, { handle: () => of({}) }))).rejects.toThrow(ForbiddenException);
    test.req.headers['x-offline-user-id'] = userId; test.req.headers['x-offline-tenant-id'] = randomUUID();
    await expect(lastValueFrom(interceptor.intercept(test.ctx, { handle: () => of({}) }))).rejects.toThrow(ForbiddenException);
    expect(db.$queryRaw).not.toHaveBeenCalled();
  });
  it('rejects reusing a command ID for changed content', async () => {
    const test = context(), handler = { handle: jest.fn(() => of({})) };
    await lastValueFrom(interceptor.intercept(test.ctx, handler)); test.req.body.data.firstName = 'Changed';
    await expect(lastValueFrom(interceptor.intercept(test.ctx, handler))).rejects.toThrow(ConflictException);
    expect(handler.handle).toHaveBeenCalledTimes(1);
  });
  it('rejects a replay after the authenticated role changes', async () => {
    const test = context(), handler = { handle: jest.fn(() => of({})) };
    await lastValueFrom(interceptor.intercept(test.ctx, handler)); test.req.user.role = 'STUDENT';
    await expect(lastValueFrom(interceptor.intercept(test.ctx, handler))).rejects.toThrow(ConflictException);
    expect(handler.handle).toHaveBeenCalledTimes(1);
  });
  it('does not execute concurrent retries while the original request is in flight', async () => {
    const test = context(); let finish!: (value: any) => void;
    const handler = { handle: jest.fn(() => defer(() => new Promise(resolve => { finish = resolve; }))) };
    const first = lastValueFrom(interceptor.intercept(test.ctx, handler));
    while (!finish) await Promise.resolve();
    await expect(lastValueFrom(interceptor.intercept(test.ctx, handler))).rejects.toThrow('may already have been applied');
    finish({ saved: true }); await first;
    expect(handler.handle).toHaveBeenCalledTimes(1);
  });
  it('persists validation failures without executing them again', async () => {
    const test = context(), handler = { handle: jest.fn(() => throwError(() => new BadRequestException('Invalid receipt'))) };
    await expect(lastValueFrom(interceptor.intercept(test.ctx, handler))).rejects.toThrow('Invalid receipt');
    await expect(lastValueFrom(interceptor.intercept(test.ctx, handler))).rejects.toThrow('Invalid receipt');
    expect(handler.handle).toHaveBeenCalledTimes(1);
  });
  it('holds an uncertain outcome for review instead of duplicating its effects', async () => {
    const test = context(), handler = { handle: jest.fn(() => throwError(() => new Error('Crashed after write'))) };
    await expect(lastValueFrom(interceptor.intercept(test.ctx, handler))).rejects.toThrow('Crashed after write');
    await expect(lastValueFrom(interceptor.intercept(test.ctx, handler))).rejects.toThrow('may already have been applied');
    expect(handler.handle).toHaveBeenCalledTimes(1);
  });
  it.each(['/workspace/pay', '/payments-gateway/capture', '/auth/login', '/operations/admissions/id/admit'])('does not queue unsupported action %s', async path => {
    const test = context(undefined, { path });
    await expect(lastValueFrom(interceptor.intercept(test.ctx, { handle: () => of({}) }))).rejects.toThrow('Unsupported offline write');
  });
  it.each(['/workspace/register', '/workspace/gradebook'])('requires original versions for %s', async path => {
    const test = context(undefined, { path });
    await expect(lastValueFrom(interceptor.intercept(test.ctx, { handle: () => of({}) }))).rejects.toThrow('original saved record versions');
  });
  it('fails before the write when durable receipt storage is unavailable', async () => {
    const test = context(), handler = { handle: jest.fn(() => of({})) };
    db.$queryRaw.mockRejectedValue(new Error('Migration not applied'));
    await expect(lastValueFrom(interceptor.intercept(test.ctx, handler))).rejects.toThrow('Migration not applied');
    expect(handler.handle).not.toHaveBeenCalled();
  });
});
