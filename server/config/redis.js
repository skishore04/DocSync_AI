import IORedis from 'ioredis';
import { env } from './env.js';

let sharedRedisClient = null;

/**
 * BullMQ connection factory: BullMQ requires maxRetriesPerRequest: null.
 */
export function createRedisConnection(url = env.redisUrl) {
  const client = new IORedis(url, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    connectTimeout: 5000,
    lazyConnect: env.nodeEnv === 'test',
    retryStrategy(times) {
      if (env.nodeEnv === 'test') return null;
      return Math.min(times * 200, 3000);
    },
  });

  client.on('error', (err) => {
    if (env.nodeEnv !== 'test') {
      console.error('[Redis] BullMQ connection error:', err.message);
    }
  });

  return client;
}

/**
 * General-purpose Redis client (for webhook idempotency & healthcheck).
 * Fails fast when Redis is unavailable so MongoDB idempotency fallback kicks in.
 */
export function getRedisClient() {
  if (!sharedRedisClient) {
    sharedRedisClient = new IORedis(env.redisUrl, {
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      connectTimeout: 4000,
      lazyConnect: true,
      retryStrategy(times) {
        if (env.nodeEnv === 'test') return null;
        return Math.min(times * 300, 3000);
      },
    });

    sharedRedisClient.on('error', (err) => {
      if (env.nodeEnv !== 'test') {
        console.error('[Redis] Cache connection error:', err.message);
      }
    });
  }
  return sharedRedisClient;
}

export async function closeRedisClient() {
  if (sharedRedisClient) {
    try {
      await sharedRedisClient.quit();
    } catch {
      sharedRedisClient.disconnect();
    }
    sharedRedisClient = null;
  }
}
