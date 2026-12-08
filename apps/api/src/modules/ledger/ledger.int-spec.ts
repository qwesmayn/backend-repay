import { sql } from 'drizzle-orm';
import type pg from 'pg';
import { createTestDb } from '../../../test/test-db.js';
import type { Database } from '../../database/database.module.js';
import { ledgerAccounts } from './schema/index.js';

let db: Database;
let pool: pg.Pool;

beforeAll(() => {
  ({ db, pool } = createTestDb());
});

afterAll(async () => {
  await pool.end();
});

describe('test database', () => {
  it('is a migrated repay_test database', async () => {
    const { rows } = await db.execute(sql`select current_database() as name`);
    expect(rows[0]?.name).toBe('repay_test');
    await expect(db.select().from(ledgerAccounts)).resolves.toEqual([]);
  });
});
