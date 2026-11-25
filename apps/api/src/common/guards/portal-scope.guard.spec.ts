import { ExecutionContext, ServiceUnavailableException } from '@nestjs/common';
import { PortalScopeGuard } from './portal-scope.guard';

describe('PortalScopeGuard', () => {
  const guard = new PortalScopeGuard();
  const originalEnv = process.env.NODE_ENV;
  const context = (name: string) => ({ getClass: () => ({ name }) }) as unknown as ExecutionContext;

  afterEach(() => {
    if (originalEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalEnv;
  });

  it.each(['AdmissionsController', 'TransportController'])(
    'blocks preview controller %s in production', name => {
      process.env.NODE_ENV = 'production';
      expect(() => guard.canActivate(context(name))).toThrow(ServiceUnavailableException);
    },
  );

  it.each(['AuthController', 'CertificatesController'])('allows durable controller %s in production', name => {
    process.env.NODE_ENV = 'production';
    expect(guard.canActivate(context(name))).toBe(true);
  });

  it('allows preview controllers during development', () => {
    process.env.NODE_ENV = 'development';
    expect(guard.canActivate(context('AdmissionsController'))).toBe(true);
  });
});
