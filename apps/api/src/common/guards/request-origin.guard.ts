import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/** Protect cookie sessions using the configured public origins, never a supplied Host header. */
@Injectable()
export class RequestOriginGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    if (this.config.get('NODE_ENV') !== 'production') return true;
    const request = context.switchToHttp().getRequest();
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return true;
    const allowed = new Set(String(this.config.get('CORS_ORIGIN', this.config.get('WEB_URL', '')))
      .split(',').map(origin => origin.trim()).filter(Boolean));
    const headers = request.headers || {};
    const origin = headers.origin;
    const referer = headers.referer;
    let source: string | undefined;
    if (origin !== undefined) {
      if (typeof origin === 'string' && allowed.has(origin)) return true;
      throw new ForbiddenException('Request origin is not permitted');
    }
    if (referer !== undefined) {
      try {
        if (typeof referer === 'string') {
          const url = new URL(referer);
          if (!url.username && !url.password) source = url.origin;
        }
      } catch { /* An invalid referrer is not proof of a trusted browser. */ }
      if (source && allowed.has(source)) return true;
      throw new ForbiddenException('Request origin is not permitted');
    }
    const sessionCookie = /(?:^|;\s*)(?:accessToken|refreshToken|access_token|refresh_token)=/.test(String(headers.cookie || ''));
    if (sessionCookie || headers['sec-fetch-site'] === 'cross-site')
      throw new ForbiddenException('A trusted request origin is required');
    // Bearer API clients and signed provider callbacks do not use browser session cookies.
    return true;
  }
}
