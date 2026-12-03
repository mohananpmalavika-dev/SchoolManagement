import { Controller, Get, Request } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';

import { configureTrustedProxy, trustedProxies } from './trusted-proxy';

const request = require('supertest');

@Controller('proxy-probe')
class ProxyProbe {
  @Get() read(@Request() req: any) { return { ip: req.ip }; }
}

describe('Trusted reverse proxy and per-client throttling', () => {
  let app: any;
  async function start(value: string) {
    const module = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([{ ttl: 60000, limit: 2 }])],
      controllers: [ProxyProbe], providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
    }).compile();
    app = module.createNestApplication();
    configureTrustedProxy(app.getHttpAdapter().getInstance(), value);
    await app.init();
    return app.getHttpServer();
  }
  afterEach(async () => { await app?.close(); });

  it('gives clients behind the trusted proxy separate counters and stops at the nearest untrusted address', async () => {
    const server = await start('loopback,uniquelocal');
    for (let i = 0; i < 2; i++) {
      const result = await request(server).get('/proxy-probe').set('X-Forwarded-For', '198.51.100.1').expect(200);
      expect(result.body.ip).toBe('198.51.100.1');
    }
    await request(server).get('/proxy-probe').set('X-Forwarded-For', '198.51.100.1').expect(429);
    await request(server).get('/proxy-probe').set('X-Forwarded-For', '198.51.100.2').expect(200);
    await request(server).get('/proxy-probe').set('X-Forwarded-For', '203.0.113.99, 198.51.100.1').expect(429);
  });

  it('ignores spoofed forwarding headers when the direct caller is outside the trusted network', async () => {
    const server = await start('10.23.0.0/24');
    for (const ip of ['198.51.100.1', '198.51.100.2']) {
      const result = await request(server).get('/proxy-probe').set('X-Forwarded-For', ip).expect(200);
      expect(result.body.ip).not.toBe(ip);
    }
    await request(server).get('/proxy-probe').set('X-Forwarded-For', '198.51.100.3').expect(429);
  });

  it('refuses unrestricted trust, malformed networks and route-dependent hop counts', () => {
    expect(trustedProxies(undefined)).toBe(false);
    for (const value of ['true', '1', '0.0.0.0/0', '::/0', '10.0.0.0/99', 'loopback,', 'proxy.hostname.test'])
      expect(() => trustedProxies(value)).toThrow('TRUST_PROXY');
  });
});
