import { randomUUID } from 'node:crypto';
import { Redis } from 'ioredis';

// .env (локально) уже подхватил test-db.ts; в CI переменные приходят из окружения.
function connection() {
  return {
    host: process.env.REDIS_HOST ?? 'localhost',
    port: Number(process.env.REDIS_PORT ?? 6379),
    password: process.env.REDIS_PASSWORD || undefined,
  };
}

/**
 * Клиент Redis для тестов. Все ключи получают уникальный префикс `test:<uuid>:` —
 * тесты не видят чужих ключей (и рабочих ключей разработчика), а cleanup() удаляет только своё.
 */
export function createTestRedis(): { redis: Redis; cleanup: () => Promise<void> } {
  const prefix = `test:${randomUUID()}:`;
  const redis = new Redis({ ...connection(), keyPrefix: prefix });

  async function cleanup(): Promise<void> {
    // keyPrefix не применяется к SCAN, поэтому чистим отдельным клиентом без префикса.
    const raw = new Redis(connection());
    try {
      let cursor = '0';
      do {
        const [next, keys] = await raw.scan(cursor, 'MATCH', `${prefix}*`, 'COUNT', 500);
        if (keys.length > 0) {
          await raw.del(...keys);
        }
        cursor = next;
      } while (cursor !== '0');
    } finally {
      raw.disconnect();
      redis.disconnect();
    }
  }

  return { redis, cleanup };
}
