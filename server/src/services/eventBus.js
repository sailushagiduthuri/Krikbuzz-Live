import { EventEmitter } from 'node:events';
import Redis from 'ioredis';
import { config } from '../config.js';

const CHANNEL_PREFIX = 'krikbuzz:match:';

/**
 * Abstraction for real-time match event fan-out.
 * Uses Redis Pub/Sub automatically when REDIS_URL is configured (G1 multi-instance scaling),
 * otherwise uses an in-process EventEmitter.
 */
export async function createEventBus(options = {}) {
  const redisUrl = options.redisUrl ?? config.redisUrl;
  const instanceId = options.instanceId ?? config.instanceId;
  const emitter = new EventEmitter();
  emitter.setMaxListeners(0);

  if (redisUrl) {
    const pub = new Redis(redisUrl, {
      maxRetriesPerRequest: 3,
      enableReadyCheck: true,
      lazyConnect: false,
    });
    const sub = new Redis(redisUrl, {
      maxRetriesPerRequest: 3,
      enableReadyCheck: true,
      lazyConnect: false,
    });

    pub.on('error', (err) => console.error('[redis-pub] error:', err.message));
    sub.on('error', (err) => console.error('[redis-sub] error:', err.message));

    await sub.psubscribe(`${CHANNEL_PREFIX}*`);
    sub.on('pmessage', (_pattern, channel, raw) => {
      try {
        const matchId = channel.slice(CHANNEL_PREFIX.length);
        const envelope = JSON.parse(raw);
        emitter.emit(matchId, envelope.payload);
      } catch (err) {
        console.error('[eventBus] failed to parse Redis message:', err.message);
      }
    });

    console.log(`[eventBus] Redis Pub/Sub enabled (instance=${instanceId})`);

    return {
      mode: 'redis',
      instanceId,
      async publish(matchId, payload) {
        const envelope = JSON.stringify({
          origin: instanceId,
          ts: Date.now(),
          payload,
        });
        await pub.publish(`${CHANNEL_PREFIX}${matchId}`, envelope);
      },
      subscribe(matchId, handler) {
        emitter.on(matchId, handler);
        return () => emitter.off(matchId, handler);
      },
      async close() {
        await Promise.allSettled([sub.punsubscribe(), sub.quit(), pub.quit()]);
      },
    };
  }

  return {
    mode: 'memory',
    instanceId,
    async publish(matchId, payload) {
      // Deliver asynchronously on next microtask to keep parity with pub/sub semantics
      emitter.emit(matchId, payload);
    },
    subscribe(matchId, handler) {
      emitter.on(matchId, handler);
      return () => emitter.off(matchId, handler);
    },
    async close() {
      emitter.removeAllListeners();
    },
  };
}
