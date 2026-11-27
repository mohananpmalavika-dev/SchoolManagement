import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';

import { TenantService } from '../../database/tenant.service';

@Injectable()
export class FinanceScopeGuard implements CanActivate {
  constructor(private readonly tenants: TenantService) {}
  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest();
    const tenantId = this.tenants.requireTenantContext();
    if (request.user?.role === 'SUPER_ADMIN') {
      const selected = request.headers['x-tenant-id'];
      if (typeof selected !== 'string' || !isUUID(selected) || selected !== tenantId)
        throw new ForbiddenException('Select a school before opening finance');
    } else if (!request.user || request.user.tenantId !== tenantId)
      throw new ForbiddenException('Finance school context does not match your account');
    return true;
  }
}
