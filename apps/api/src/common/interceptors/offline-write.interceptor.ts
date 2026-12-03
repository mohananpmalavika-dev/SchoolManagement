import { createHash, randomUUID } from 'node:crypto';

import { BadRequestException, CallHandler, ConflictException, ExecutionContext, ForbiddenException, HttpException, Injectable, NestInterceptor } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { defer, lastValueFrom, Observable } from 'rxjs';

import { PrismaService } from '../../database/prisma.service';
import { TenantService } from '../../database/tenant.service';

const paths = new Set(['/workspace/register', '/workspace/gradebook', '/workspace/payments', '/operations/admissions']);
function canonical(value: any): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}';
  return JSON.stringify(value);
}
interface Receipt { requestHash: string; status: string; httpStatus: number | null; response: any }

/** A durable reservation prevents duplicate effects after an ambiguous network failure.
 * An interrupted handler is held for review, never executed again automatically. */
@Injectable()
export class OfflineWriteInterceptor implements NestInterceptor {
  constructor(private db: PrismaService, private tenants: TenantService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const req = context.switchToHttp().getRequest();
    const commandId = req.headers['x-offline-command-id'];
    if (!commandId) return next.handle();
    return defer(async () => {
      const path = String(req.path || '').replace(/^\/api\/v1/, '');
      if (req.method !== 'POST' || !paths.has(path) || typeof commandId !== 'string' || !isUUID(commandId)) throw new BadRequestException('Unsupported offline write');
      if (['/workspace/register', '/workspace/gradebook'].includes(path) && (!req.body?.expectedVersions || typeof req.body.expectedVersions !== 'object')) throw new BadRequestException('Offline academic writes require the original saved record versions');
      const userId = req.user?.userId;
      const tenantId = this.tenants.requireTenantContext();
      if (!userId || req.headers['x-offline-user-id'] !== userId || req.headers['x-offline-tenant-id'] !== tenantId) throw new ForbiddenException('Sign in to the original account and school to sync this write');
      const requestHash = createHash('sha256').update(canonical({ path, body: req.body, role: req.user.role })).digest('hex');
      const inserted = await this.db.$queryRaw<{ id: string }[]>`
        INSERT INTO offline_write_receipts (id, "tenantId", "userId", "commandId", "requestHash", status, "createdAt")
        VALUES (${randomUUID()}, ${tenantId}, ${userId}, ${commandId}, ${requestHash}, 'IN_PROGRESS', NOW())
        ON CONFLICT ("tenantId", "userId", "commandId") DO NOTHING RETURNING id`;
      const res = context.switchToHttp().getResponse();
      if (!inserted.length) {
        const rows = await this.db.$queryRaw<Receipt[]>`SELECT "requestHash", status, "httpStatus", response FROM offline_write_receipts WHERE "tenantId"=${tenantId} AND "userId"=${userId} AND "commandId"=${commandId}`;
        const row = rows[0];
        if (!row || row.requestHash !== requestHash) throw new ConflictException('This offline write ID belongs to different content');
        if (row.status !== 'COMPLETED' && row.status !== 'REJECTED') throw new ConflictException('This write may already have been applied. Review saved records before resubmitting.');
        if (row.status === 'REJECTED') throw new HttpException(row.response, row.httpStatus || 409);
        res.status(row.httpStatus || 200);
        return row.response;
      }
      try {
        const result = await lastValueFrom(next.handle());
        const response = JSON.stringify(result ?? null);
        await this.db.$executeRaw`UPDATE offline_write_receipts SET status='COMPLETED', "httpStatus"=${res.statusCode}, response=${response}::jsonb, "completedAt"=NOW() WHERE "tenantId"=${tenantId} AND "userId"=${userId} AND "commandId"=${commandId}`;
        return result;
      } catch (error) {
        const status = error instanceof HttpException ? error.getStatus() : 500;
        const detail = error instanceof HttpException ? error.getResponse() : { message: 'The write outcome needs review before resubmitting.' };
        // Even an error can follow a partial write or an external side effect.
        // Preserve the reservation instead of guessing that retrying is harmless.
        const state = status < 500 ? 'REJECTED' : 'UNCERTAIN';
        try {
          await this.db.$executeRaw`UPDATE offline_write_receipts SET status=${state}, "httpStatus"=${status}, response=${JSON.stringify(detail)}::jsonb, "completedAt"=NOW() WHERE "tenantId"=${tenantId} AND "userId"=${userId} AND "commandId"=${commandId}`;
        } catch { /* The original reservation still prevents duplicate execution. */ }
        throw error;
      }
    });
  }
}
