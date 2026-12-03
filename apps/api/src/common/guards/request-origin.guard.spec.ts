import { Controller, Get, Post } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';

import { RequestOriginGuard } from './request-origin.guard';

const request = require('supertest');

@Controller('origin-check')
class OriginCheckController {
  static writes = 0;
  @Get() read() { return { ok: true }; }
  @Post() write() { OriginCheckController.writes++; return { ok: true }; }
}

describe('Production request origin protection', () => {
  let app: any;
  beforeAll(async () => {
    const module = await Test.createTestingModule({ controllers: [OriginCheckController] }).compile();
    app = module.createNestApplication();
    app.useGlobalGuards(new RequestOriginGuard(new ConfigService({ NODE_ENV: 'production',
      CORS_ORIGIN: 'https://school.production.test,https://staff.production.test' })));
    await app.init();
  });
  afterAll(async () => { await app?.close(); });

  it('allows web/PWA session writes from either configured origin and referrer fallback', async () => {
    for (const origin of ['https://school.production.test', 'https://staff.production.test'])
      await request(app.getHttpServer()).post('/origin-check').set('Cookie', 'accessToken=session').set('Origin', origin).expect(201);
    await request(app.getHttpServer()).post('/origin-check').set('Cookie', 'refreshToken=session')
      .set('Referer', 'https://school.production.test/account?tab=security').expect(201);
  });

  it.each(['https://school.production.test.attacker.test', 'https://attacker.production.test', 'null', 'https://school.production.test/path'])
    ('rejects an untrusted origin before the controller can write: %s', async origin => {
      const before = OriginCheckController.writes;
      await request(app.getHttpServer()).post('/origin-check').set('Cookie', 'accessToken=session')
        .set('Origin', origin).set('Referer', 'https://school.production.test/account').expect(403);
      expect(OriginCheckController.writes).toBe(before);
    });

  it('rejects missing browser-session origins and forged proxy headers', async () => {
    for (const cookie of ['accessToken=session', 'refreshToken=session', 'access_token=session', 'refresh_token=session'])
      await request(app.getHttpServer()).post('/origin-check').set('Cookie', cookie)
        .set('Host', 'school.production.test').set('X-Forwarded-Host', 'school.production.test').expect(403);
    await request(app.getHttpServer()).post('/origin-check').set('Sec-Fetch-Site', 'cross-site').expect(403);
    await request(app.getHttpServer()).post('/origin-check').set('Referer', 'invalid').expect(403);
  });

  it('preserves read requests, non-browser bearer clients and provider callbacks', async () => {
    await request(app.getHttpServer()).get('/origin-check').set('Cookie', 'accessToken=session').expect(200);
    await request(app.getHttpServer()).post('/origin-check').set('Authorization', 'Bearer dedicated-client-token').expect(201);
    await request(app.getHttpServer()).post('/origin-check').send({ signedProviderEnvelope: true }).expect(201);
  });
});
