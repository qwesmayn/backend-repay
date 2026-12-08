import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import type { Database } from '../src/database/database.module.js';
import * as schema from '../src/database/schema.js';

// Vitest не читает .env сам. Подхватываем его так же, как drizzle.config.ts
// (в CI переменные приходят из окружения, файла может не быть).
try {
  process.loadEnvFile();
} catch {
  // .env не обязателен
}

/**
 * Имя тестовой базы зашито в коде, а не берётся из .env: global-setup её удаляет и создаёт заново,
 * и ошибка в переменной окружения не должна уничтожить рабочую базу.
 */
export const TEST_DB_NAME = 'repay_test';

export function connectionConfig(database: string): pg.PoolConfig {
  return {
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 5432),
    user: process.env.DB_USERNAME ?? 'repay',
    password: process.env.DB_PASSWORD ?? 'repay',
    database,
  };
}

/** Подключение к тестовой базе. Соединений несколько: тесты на гонки гоняют их параллельно. */
export function createTestDb(): { db: Database; pool: pg.Pool } {
  const pool = new pg.Pool({ ...connectionConfig(TEST_DB_NAME), max: 10 });
  const db = drizzle({ client: pool, casing: 'snake_case', schema });
  return { db, pool };
}
