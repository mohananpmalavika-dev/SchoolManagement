import { Injectable, CanActivate, ExecutionContext, ServiceUnavailableException, UnauthorizedException, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { TenantService } from '../../database/tenant.service';
import { PORTAL_SCOPE_KEY, PortalScope } from '../decorators/portal-scope.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

@Injectable()
export class PortalScopeGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly tenants: TenantService) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    const scope = this.reflector.getAllAndOverride<PortalScope>(PORTAL_SCOPE_KEY, targets);
    if (scope === 'preview' && process.env.NODE_ENV === 'production') {
      throw new ServiceUnavailableException('This preview service is not available in production yet.');
    }
    // JwtAuthGuard authenticates first; service checks still enforce roles,
    // assigned classes and linked families for individual saved records.
    if (scope !== 'school' || this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) return true;
    const { user } = context.switchToHttp().getRequest();
    if (!user?.userId) throw new UnauthorizedException('Sign in required');
    const tenantId = this.tenants.getTenantId();
    if (!tenantId || !user.tenantId || (user.role !== 'SUPER_ADMIN' && tenantId !== user.tenantId)) {
      throw new ForbiddenException('A matching school workspace is required');
    }
    return true;
  }
}
