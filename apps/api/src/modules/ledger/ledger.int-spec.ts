import { randomUUID } from 'node:crypto';
import { count, eq, sql } from 'drizzle-orm';
import type pg from 'pg';
import { createTestDb } from '../../../test/test-db.js';
import type { Database } from '../../database/database.module.js';
import type { Asset } from '../../database/enums.js';
import {
  ledgerAccounts,
  ledgerEntries,
  ledgerTransactions,
} from './schema/index.js';

let db: Database;
let pool: pg.Pool;

beforeAll(() => {
  ({ db, pool } = createTestDb());
});

afterAll(async () => {
  await pool.end();
});

/** Новый кармашек с уникальным владельцем: тесты не мешают друг другу. */
async function account(
  ownerType: 'project' | 'provider_account',
  kind: 'available' | 'hold' | 'custody',
  asset: Asset = 'USDT',
): Promise<string> {
  const [row] = await db
    .insert(ledgerAccounts)
    .values({ mode: 'test', ownerType, ownerId: randomUUID(), asset, kind })
    .returning({ id: ledgerAccounts.id });
  return row!.id;
}

/** Событие и его проводки одной транзакцией БД, в обход будущего LedgerService. */
async function writeTx(
  lines: { accountId: string; amount: string }[],
): Promise<string> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(ledgerTransactions)
      .values({
        mode: 'test',
        type: 'deposit_credit',
        refType: 'deposit',
        refId: randomUUID(),
      })
      .returning({ id: ledgerTransactions.id });
    if (lines.length > 0) {
      await tx
        .insert(ledgerEntries)
        .values(lines.map((l) => ({ txId: row!.id, ...l })));
    }
    return row!.id;
  });
}

/** Текст ошибки вместе с причиной: Drizzle оборачивает ошибку Postgres в свою. */
async function failure(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    const e = error as Error & { cause?: Error };
    return `${e.message}\n${e.cause?.message ?? ''}`;
  }
  throw new Error('expected the query to fail');
}

async function transactionsCount(): Promise<number> {
  const [row] = await db.select({ n: count() }).from(ledgerTransactions);
  return row!.n;
}

describe('test database', () => {
  it('is a migrated repay_test database', async () => {
    const { rows } = await db.execute(sql`select current_database() as name`);
    expect(rows[0]?.name).toBe('repay_test');
  });
});

describe('ledger triggers', () => {
  it('accepts a balanced transaction', async () => {
    const custody = await account('provider_account', 'custody');
    const available = await account('project', 'available');
    const hold = await account('project', 'hold');

    const txId = await writeTx([
      { accountId: custody, amount: '-100' },
      { accountId: available, amount: '99' },
      { accountId: hold, amount: '1' },
    ]);

    const [row] = await db
      .select({ n: count() })
      .from(ledgerEntries)
      .where(eq(ledgerEntries.txId, txId));
    expect(row!.n).toBe(3);
  });

  it('rejects an unbalanced transaction and keeps nothing', async () => {
    const custody = await account('provider_account', 'custody');
    const available = await account('project', 'available');
    const before = await transactionsCount();

    const message = await failure(
      writeTx([
        { accountId: custody, amount: '-100' },
        { accountId: available, amount: '98' },
      ]),
    );

    expect(message).toMatch(/unbalanced/);
    expect(await transactionsCount()).toBe(before);
  });

  it('balances each asset separately', async () => {
    const usdt = await account('provider_account', 'custody', 'USDT');
    const trx = await account('project', 'available', 'TRX');

    const message = await failure(
      writeTx([
        { accountId: usdt, amount: '-5' },
        { accountId: trx, amount: '5' },
      ]),
    );

    expect(message).toMatch(/unbalanced/);
  });

  it('rejects a transaction without entries', async () => {
    expect(await failure(writeTx([]))).toMatch(/no entries/);
  });

  describe('append-only', () => {
    let txId: string;
    let accountId: string;

    beforeAll(async () => {
      accountId = await account('provider_account', 'custody');
      const available = await account('project', 'available');
      txId = await writeTx([
        { accountId, amount: '-10' },
        { accountId: available, amount: '10' },
      ]);
    });

    it.each([
      [
        'update ledger_entries',
        () =>
          db
            .update(ledgerEntries)
            .set({ amount: '999' })
            .where(eq(ledgerEntries.txId, txId)),
      ],
      [
        'delete ledger_entries',
        () => db.delete(ledgerEntries).where(eq(ledgerEntries.txId, txId)),
      ],
      [
        'update ledger_transactions',
        () =>
          db
            .update(ledgerTransactions)
            .set({ description: 'x' })
            .where(eq(ledgerTransactions.id, txId)),
      ],
      [
        'delete ledger_transactions',
        () =>
          db.delete(ledgerTransactions).where(eq(ledgerTransactions.id, txId)),
      ],
      [
        'update ledger_accounts',
        () =>
          db
            .update(ledgerAccounts)
            .set({ asset: 'TRX' })
            .where(eq(ledgerAccounts.id, accountId)),
      ],
      [
        'delete ledger_accounts',
        () => db.delete(ledgerAccounts).where(eq(ledgerAccounts.id, accountId)),
      ],
      [
        'truncate ledger_entries',
        () => db.execute(sql`truncate ledger_entries`),
      ],
      [
        'truncate ledger_transactions',
        () => db.execute(sql`truncate ledger_transactions cascade`),
      ],
      [
        'truncate ledger_accounts',
        () => db.execute(sql`truncate ledger_accounts cascade`),
      ],
    ])('forbids %s', async (_name, run) => {
      expect(await failure(run())).toMatch(/append-only/);
    });
  });
});
