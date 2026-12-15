import { Redis } from 'ioredis';
import { env } from './env.js';

const parsedUrl = new URL(env.redisUrl);
const isTls = parsedUrl.protocol === 'rediss:';

export function createRedisClient(): Redis {
  const client = new Redis(env.redisUrl, {
    family: 4,
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    keepAlive: 30000,
    connectTimeout: 15000,
    ...(isTls
      ? {
          tls: {
            servername: parsedUrl.hostname,
          },
        }
      : {}),
  });

  client.on('error', (err) => {
    if (!err.message.includes('ECONNRESET')) {
      console.error('[Redis] Connection error:', err.message);
    }
  });

  return client;
}

export const redis = createRedisClient();

redis.on('connect', () => {
  console.log('[Redis] Connected');
});