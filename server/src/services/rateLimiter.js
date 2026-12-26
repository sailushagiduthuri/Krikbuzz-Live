import Redis from 'ioredis';
import { config } from '../config.js';

/**
 * Sliding-window rate limiter (default: 5 messages per 10 seconds per user).
 * Uses Redis sorted sets when REDIS_URL is configured; otherwise in-memory timestamps.
 */
export function createRateLimiter(options = {}) {
  const max = options.max ?? config.chatRateLimitMax;
  const windowMs = options.windowMs ?? config.chatRateLimitWindowMs;
  const redisUrl = options.redisUrl ?? config.redisUrl;

  const memoryBuckets = new Map();
  let redis = null;

  if (redisUrl) {
    redis = new Redis(redisUrl, {
      maxRetriesPerRequest: 2,
      enableOfflineQueue: false,
    });
    redis.on('error', (err) =>
      console.error('[rateLimiter] redis error, falling back to memory:', err.message)
    );
  }

  function checkMemory(key, now) {
    const cutoff = now - windowMs;
    const prev = memoryBuckets.get(key) || [];
    const recent = prev.filter((ts) => ts > cutoff);

    if (recent.length >= max) {
      const oldest = recent[0];
      const retryAfterMs = Math.max(250, oldest + windowMs - now);
      memoryBuckets.set(key, recent);
      return {
        allowed: false,
        remaining: 0,
        limit: max,
        windowMs,
        retryAfterSec: Math.ceil(retryAfterMs / 1000),
        retryAfterMs,
      };
    }

    recent.push(now);
    memoryBuckets.set(key, recent);
    return {
      allowed: true,
      remaining: Math.max(0, max - recent.length),
      limit: max,
      windowMs,
      retryAfterSec: 0,
      retryAfterMs: 0,
    };
  }

  // Periodic memory cleanup to prevent unbounded growth
  const cleanupTimer = setInterval(() => {
    const cutoff = Date.now() - windowMs * 2;
    for (const [k, arr] of memoryBuckets.entries()) {
      const kept = arr.filter((ts) => ts > cutoff);
      if (kept.length === 0) memoryBuckets.delete(k);
      else memoryBuckets.set(k, kept);
    }
  }, Math.max(30000, windowMs * 3));
  cleanupTimer.unref?.();

  return {
    async check(key) {
      const now = Date.now();
      if (redis && redis.status === 'ready') {
        try {
          const redisKey = `krikbuzz:rl:${key}`;
          const cutoff = now - windowMs;
          const member = `${now}-${Math.random().toString(36).slice(2, 8)}`;

          const multi = redis.multi();
          multi.zremrangebyscore(redisKey, 0, cutoff);
          multi.zcard(redisKey);
          const [, count] = (await multi.exec()).map(([, res]) => res);

          if (Number(count) >= max) {
            const oldestEntries = await redis.zrange(redisKey, 0, 0, 'WITHSCORES');
            const oldestTs = oldestEntries.length >= 2 ? Number(oldestEntries[1]) : now;
            const retryAfterMs = Math.max(250, oldestTs + windowMs - now);
            return {
              allowed: false,
              remaining: 0,
              limit: max,
              windowMs,
              retryAfterSec: Math.ceil(retryAfterMs / 1000),
              retryAfterMs,
            };
          }

          await redis
            .multi()
            .zadd(redisKey, now, member)
            .pexpire(redisKey, windowMs + 1000)
            .exec();

          return {
            allowed: true,
            remaining: Math.max(0, max - Number(count) - 1),
            limit: max,
            windowMs,
            retryAfterSec: 0,
            retryAfterMs: 0,
          };
        } catch {
          return checkMemory(key, now);
        }
      }
      return checkMemory(key, now);
    },
    async close() {
      clearInterval(cleanupTimer);
      if (redis) {
        await redis.quit().catch(() => {});
      }
    },
  };
}
