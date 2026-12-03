import { Injectable, Logger } from '@nestjs/common';
import { ThrottlerStorage } from '@nestjs/throttler';
import { ThrottlerStorageRecord } from '@nestjs/throttler/dist/throttler-storage-record.interface';

import { RedisService } from './redis.service';

interface MemoryBucket {
  hits: number;
  expiresAt: number;
  blockedUntil: number;
}

/**
 * Distributed ThrottlerStorage backed by Redis so rate limits apply across API replicas,
 * with a bounded in-memory fallback if Redis is not reachable in local/unit-test environments.
 */
@Injectable()
export class RedisThrottlerStorage implements ThrottlerStorage {
  private readonly logger = new Logger(RedisThrottlerStorage.name);
  private readonly memory = new Map<string, MemoryBucket>();
  private warnedFallback = false;

  constructor(private readonly redis: RedisService) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    const ttlMs = Math.max(1000, ttl);
    const blockMs = Math.max(0, blockDuration);
    const redisKey = `throttle:${throttlerName}:${key}`;
    const blockKey = `${redisKey}:blocked`;

    try {
      const client = await this.redis.getClient();
      const blockedTtl = await client.pttl(blockKey);
      if (blockedTtl > 0) {
        const currentHits = Number((await client.get(redisKey)) || limit + 1);
        const hitsTtl = Math.max(0, await client.pttl(redisKey));
        return {
          totalHits: Math.max(currentHits, limit + 1),
          timeToExpire: Math.ceil(hitsTtl / 1000),
          isBlocked: true,
          timeToBlockExpire: Math.ceil(blockedTtl / 1000),
        };
      }

      const hits = await client.incr(redisKey);
      let timeToExpireMs = await client.pttl(redisKey);
      if (hits === 1 || timeToExpireMs < 0) {
        await client.pexpire(redisKey, ttlMs);
        timeToExpireMs = ttlMs;
      }

      let isBlocked = false;
      let timeToBlockExpire = 0;
      if (hits > limit && blockMs > 0) {
        await client.set(blockKey, '1', 'PX', blockMs);
        isBlocked = true;
        timeToBlockExpire = Math.ceil(blockMs / 1000);
      }

      return {
        totalHits: hits,
        timeToExpire: Math.max(1, Math.ceil(timeToExpireMs / 1000)),
        isBlocked,
        timeToBlockExpire,
      };
    } catch (error: any) {
      if (!this.warnedFallback) {
        this.warnedFallback = true;
        this.logger.warn(
          `Redis throttle storage unavailable (${error?.message || 'connection failed'}); using in-memory fallback`,
        );
      }
      return this.incrementMemory(redisKey, ttlMs, limit, blockMs);
    }
  }

  private incrementMemory(
    key: string,
    ttlMs: number,
    limit: number,
    blockMs: number,
  ): ThrottlerStorageRecord {
    const now = Date.now();
    if (this.memory.size > 10000) {
      for (const [k, entry] of this.memory.entries()) {
        if (entry.expiresAt <= now && entry.blockedUntil <= now) {
          this.memory.delete(k);
        }
      }
    }

    let bucket = this.memory.get(key);
    if (bucket && bucket.blockedUntil > now) {
      return {
        totalHits: Math.max(bucket.hits, limit + 1),
        timeToExpire: Math.max(0, Math.ceil((bucket.expiresAt - now) / 1000)),
        isBlocked: true,
        timeToBlockExpire: Math.ceil((bucket.blockedUntil - now) / 1000),
      };
    }

    if (!bucket || bucket.expiresAt <= now) {
      bucket = { hits: 0, expiresAt: now + ttlMs, blockedUntil: 0 };
    }
    bucket.hits += 1;

    let isBlocked = false;
    let timeToBlockExpire = 0;
    if (bucket.hits > limit && blockMs > 0) {
      bucket.blockedUntil = now + blockMs;
      isBlocked = true;
      timeToBlockExpire = Math.ceil(blockMs / 1000);
    }

    this.memory.set(key, bucket);
    return {
      totalHits: bucket.hits,
      timeToExpire: Math.max(1, Math.ceil((bucket.expiresAt - now) / 1000)),
      isBlocked,
      timeToBlockExpire,
    };
  }
}
