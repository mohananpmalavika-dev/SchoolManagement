import { ExecutionContext, ServiceUnavailableException, UnauthorizedException, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { TenantService } from '../../database/tenant.service';
import { BookingsController } from '../../modules/bookings/bookings.controller';
import { CertificatesController } from '../../modules/certificates/certificates.controller';
import { LibraryController } from '../../modules/library/library.controller';
import { CheckInController } from '../../modules/operations/check-in.controller';
import { OperationsController, SchoolPublicController } from '../../modules/operations/operations.controller';
import { SavedTransportController } from '../../modules/operations/transport.controller';
import { ParentPortalController } from '../../modules/parent-portal/parent-portal.controller';
import { AssignmentFilesController } from '../../modules/workspace/assignment-files.controller';
import { PortalScope } from '../decorators/portal-scope.decorator';
import { Public } from '../decorators/public.decorator';

import { PortalScopeGuard } from './portal-scope.guard';

describe('PortalScopeGuard', () => {
  let tenantId: string | null;
  const tenants = { getTenantId: () => tenantId, setTenantId: (value: string | null) => { tenantId = value; } };
  const guard = new PortalScopeGuard(new Reflector(), tenants as TenantService);
  const originalEnv = process.env.NODE_ENV;
  const user = { userId: 'account-a', tenantId: 'school-a', role: 'PRINCIPAL' };
  const context = (controller: any, actor: any = user, handler: (...args: any[]) => any = () => {}) => ({
    getClass: () => controller,
    getHandler: () => handler,
    switchToHttp: () => ({ getRequest: () => ({ user: actor }) }),
  }) as unknown as ExecutionContext;
  const savedControllers = [OperationsController, SavedTransportController, CheckInController, BookingsController, ParentPortalController, CertificatesController, AssignmentFilesController, LibraryController];

  beforeEach(() => {
    process.env.NODE_ENV = 'production';
    tenants.setTenantId('school-a');
  });

  afterEach(() => {
    if (originalEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalEnv;
  });

  it.each(savedControllers)('requires authentication on saved controller %p', controller => {
    expect(() => guard.canActivate(context(controller, null))).toThrow(UnauthorizedException);
  });

  it.each(savedControllers)('requires a bound school on saved controller %p', controller => {
    tenants.setTenantId(null);
    expect(() => guard.canActivate(context(controller))).toThrow(ForbiddenException);
  });

  it.each(savedControllers)('denies a foreign school on saved controller %p', controller => {
    tenants.setTenantId('school-b');
    expect(() => guard.canActivate(context(controller))).toThrow(ForbiddenException);
  });

  it.each(savedControllers)('allows a matching school on saved controller %p', controller => {
    expect(guard.canActivate(context(controller))).toBe(true);
  });

  it('allows a verified platform administrator to select a school', () => {
    tenants.setTenantId('school-b');
    expect(guard.canActivate(context(SavedTransportController, { ...user, role: 'SUPER_ADMIN' }))).toBe(true);
  });

  it('still requires platform administrators to select a school', () => {
    tenants.setTenantId(null);
    expect(() => guard.canActivate(context(SavedTransportController, { ...user, role: 'SUPER_ADMIN' }))).toThrow(ForbiddenException);
  });

  it('preserves public application and verification contracts', () => {
    tenants.setTenantId(null);
    expect(guard.canActivate(context(SchoolPublicController, null, SchoolPublicController.prototype.apply))).toBe(true);
    expect(guard.canActivate(context(CertificatesController, null, CertificatesController.prototype.verifyCertificate))).toBe(true);
  });

  it('blocks a renamed preview controller even when it is public', () => {
    @Public()
    @PortalScope('preview')
    class RenamedPreviewController {}
    expect(() => guard.canActivate(context(RenamedPreviewController, null))).toThrow(ServiceUnavailableException);
  });

  it('honors preview method metadata on an otherwise saved controller', () => {
    @PortalScope('school')
    class SavedController { @PortalScope('preview') sample() {} }
    expect(() => guard.canActivate(context(SavedController, user, SavedController.prototype.sample))).toThrow(ServiceUnavailableException);
  });

  it('uses metadata rather than a controller name', () => {
    class AdmissionsController {}
    @PortalScope('school')
    class RenamedSavedController {}
    expect(guard.canActivate(context(AdmissionsController))).toBe(true);
    expect(() => guard.canActivate(context(RenamedSavedController, null))).toThrow(UnauthorizedException);
  });

  it('allows preview controllers during development', () => {
    @PortalScope('preview')
    class PreviewController {}
    process.env.NODE_ENV = 'development';
    expect(guard.canActivate(context(PreviewController))).toBe(true);
  });

  it('enforces saved school scope during development too', () => {
    process.env.NODE_ENV = 'development';
    expect(() => guard.canActivate(context(OperationsController, null))).toThrow(UnauthorizedException);
  });
});
