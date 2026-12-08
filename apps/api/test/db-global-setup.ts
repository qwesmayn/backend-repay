import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { TEST_DB_NAME, connectionConfig } from './test-db.js';

/** Один раз перед всеми интеграционными тестами: чистая база repay_test со всеми миграциями. */
export default async function setup(): Promise<void> {
  // Удалять базу нельзя, пока мы к ней подключены, поэтому заходим через рабочую.
  const admin = new pg.Client(connectionConfig('postgres'));
  await admin.connect();
  try {
    await admin.query(`drop database if exists ${TEST_DB_NAME} with (force)`);
    await admin.query(`create database ${TEST_DB_NAME}`);
  } finally {
    await admin.end();
  }

  const pool = new pg.Pool(connectionConfig(TEST_DB_NAME));
  try {
    await migrate(drizzle({ client: pool }), {
      migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)),
    });
  } finally {
    await pool.end();
  }
}
