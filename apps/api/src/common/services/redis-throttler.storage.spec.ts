import { RedisThrottlerStorage } from './redis-throttler.storage';

describe('RedisThrottlerStorage', () => {
  it('counts hits and blocks via Redis client when available', async () => {
    const store = new Map<string, { val: string; exp: number }>();
    const mockClient = {
      pttl: jest.fn(async (k: string) => {
        const entry = store.get(k);
        return entry ? Math.max(1, entry.exp - Date.now()) : -2;
      }),
      get: jest.fn(async (k: string) => store.get(k)?.val ?? null),
      incr: jest.fn(async (k: string) => {
        const next = Number(store.get(k)?.val || 0) + 1;
        store.set(k, { val: String(next), exp: store.get(k)?.exp || Date.now() + 60000 });
        return next;
      }),
      pexpire: jest.fn(async (k: string, ms: number) => {
        const cur = store.get(k);
        if (cur) cur.exp = Date.now() + ms;
        return 1;
      }),
      set: jest.fn(async (k: string, val: string, _mode: string, ms: number) => {
        store.set(k, { val, exp: Date.now() + ms });
        return 'OK';
      }),
    };
    const storage = new RedisThrottlerStorage({ getClient: async () => mockClient } as any);

    const first = await storage.increment('ip-1', 60000, 2, 30000, 'default');
    expect(first.totalHits).toBe(1);
    expect(first.isBlocked).toBe(false);

    const second = await storage.increment('ip-1', 60000, 2, 30000, 'default');
    expect(second.totalHits).toBe(2);
    expect(second.isBlocked).toBe(false);

    const third = await storage.increment('ip-1', 60000, 2, 30000, 'default');
    expect(third.totalHits).toBe(3);
    expect(third.isBlocked).toBe(true);
    expect(third.timeToBlockExpire).toBeGreaterThan(0);

    const blocked = await storage.increment('ip-1', 60000, 2, 30000, 'default');
    expect(blocked.isBlocked).toBe(true);
  });

  it('falls back safely to in-memory buckets when Redis fails', async () => {
    const storage = new RedisThrottlerStorage({
      getClient: async () => {
        throw new Error('Redis offline');
      },
    } as any);

    const r1 = await storage.increment('ip-2', 60000, 1, 15000, 'default');
    expect(r1.totalHits).toBe(1);
    expect(r1.isBlocked).toBe(false);

    const r2 = await storage.increment('ip-2', 60000, 1, 15000, 'default');
    expect(r2.totalHits).toBe(2);
    expect(r2.isBlocked).toBe(true);
  });
});
