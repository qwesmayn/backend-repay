import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type pg from 'pg';
import { createTestDb } from '../../../test/test-db.js';
import type { Database } from '../../database/database.module.js';
import { LedgerService } from './ledger.service.js';
import {
  type AccountRef,
  InvalidEntriesError,
  LedgerConflictError,
  type PostInput,
} from './ledger.types.js';
import { ledgerTransactions } from './schema/index.js';

let db: Database;
let pool: pg.Pool;
let ledger: LedgerService;

beforeAll(() => {
  ({ db, pool } = createTestDb());
  ledger = new LedgerService(db);
});

afterAll(async () => {
  await pool.end();
});

const revenue: AccountRef = { ownerType: 'system', kind: 'revenue' };

/** Новые субаккаунт, проект и депозит в каждом тесте: тесты не мешают друг другу. */
function scenario() {
  const custody: AccountRef = {
    ownerType: 'provider_account',
    ownerId: randomUUID(),
    kind: 'custody',
  };
  const available: AccountRef = {
    ownerType: 'project',
    ownerId: randomUUID(),
    kind: 'available',
  };
  const deposit = (
    amount: string,
    fee: string,
    refId = randomUUID(),
  ): PostInput => {
    const net = (Number(amount) - Number(fee)).toString(); // в тестах суммы простые
    const entries: PostInput['entries'] = [
      { account: custody, asset: 'USDT', amount: `-${amount}` },
      { account: available, asset: 'USDT', amount: net },
    ];
    if (fee !== '0')
      entries.push({ account: revenue, asset: 'USDT', amount: fee });
    return {
      mode: 'test',
      type: 'deposit_credit',
      refType: 'deposit',
      refId,
      entries,
    };
  };
  return { custody, available, deposit };
}

async function transactionsFor(refId: string) {
  return db
    .select()
    .from(ledgerTransactions)
    .where(eq(ledgerTransactions.refId, refId));
}

describe('LedgerService.post', () => {
  it('credits a deposit with fee', async () => {
    const { custody, available, deposit } = scenario();
    const revenueBefore = Number(
      await ledger.getBalance('test', revenue, 'USDT'),
    );

    const result = await ledger.post(deposit('100', '1'));

    expect(result.duplicate).toBe(false);
    expect(await ledger.getBalance('test', custody, 'USDT')).toBe('100');
    expect(await ledger.getBalance('test', available, 'USDT')).toBe('99');
    expect(
      Number(await ledger.getBalance('test', revenue, 'USDT')) - revenueBefore,
    ).toBe(1);
  });

  it('credits a deposit without fee in two lines', async () => {
    const { available, deposit } = scenario();
    const input = deposit('50', '0');
    expect(input.entries).toHaveLength(2);

    await ledger.post(input);

    expect(await ledger.getBalance('test', available, 'USDT')).toBe('50');
  });

  it('is idempotent: a repeated post changes nothing', async () => {
    const { available, deposit } = scenario();
    const input = deposit('100', '1');

    const first = await ledger.post(input);
    const second = await ledger.post(input);

    expect(second).toEqual({
      transactionId: first.transactionId,
      duplicate: true,
    });
    expect(await ledger.getBalance('test', available, 'USDT')).toBe('99');
    expect(await transactionsFor(input.refId)).toHaveLength(1);
  });

  it('treats the same amount in another format as the same post', async () => {
    const { deposit } = scenario();
    const input = deposit('100', '1');
    await ledger.post(input);

    const reformatted = {
      ...input,
      entries: input.entries.map((e) => ({ ...e, amount: `${e.amount}.000` })),
    };

    await expect(ledger.post(reformatted)).resolves.toMatchObject({
      duplicate: true,
    });
  });

  it('rejects the same ref with different entries', async () => {
    const { deposit } = scenario();
    const refId = randomUUID();
    await ledger.post(deposit('100', '1', refId));

    await expect(ledger.post(deposit('200', '1', refId))).rejects.toThrow(
      LedgerConflictError,
    );
  });

  it('rejects the same ref in another mode', async () => {
    const { deposit } = scenario();
    const input = deposit('100', '1');
    await ledger.post(input);

    await expect(ledger.post({ ...input, mode: 'live' })).rejects.toThrow(
      LedgerConflictError,
    );
  });

  it('keeps test and live balances apart', async () => {
    const { available, deposit } = scenario();
    await ledger.post(deposit('100', '1'));

    expect(await ledger.getBalance('live', available, 'USDT')).toBe('0');
  });

  it('returns 0 for an account that does not exist yet', async () => {
    const { available } = scenario();
    expect(await ledger.getBalance('test', available, 'USDT')).toBe('0');
  });

  describe('invalid entries', () => {
    const { custody, available } = scenario();
    const base = (entries: PostInput['entries']): PostInput => ({
      mode: 'test',
      type: 'deposit_credit',
      refType: 'deposit',
      refId: randomUUID(),
      entries,
    });

    it.each([
      [
        'unbalanced',
        [
          { account: custody, asset: 'USDT', amount: '-100' },
          { account: available, asset: 'USDT', amount: '98' },
        ],
      ],
      [
        'unbalanced per asset',
        [
          { account: custody, asset: 'USDT', amount: '-5' },
          { account: available, asset: 'TRX', amount: '5' },
        ],
      ],
      [
        'a zero line',
        [
          { account: custody, asset: 'USDT', amount: '-1' },
          { account: available, asset: 'USDT', amount: '1' },
          { account: revenue, asset: 'USDT', amount: '0' },
        ],
      ],
      ['a single line', [{ account: custody, asset: 'USDT', amount: '-1' }]],
      [
        'a malformed amount',
        [
          { account: custody, asset: 'USDT', amount: '-1e2' },
          { account: available, asset: 'USDT', amount: '100' },
        ],
      ],
    ] as [string, PostInput['entries']][])(
      'rejects %s and writes nothing',
      async (_name, entries) => {
        const input = base(entries);

        await expect(ledger.post(input)).rejects.toThrow(InvalidEntriesError);
        expect(await transactionsFor(input.refId)).toHaveLength(0);
      },
    );
  });

  it('joins the caller transaction and rolls back with it', async () => {
    const { available, deposit } = scenario();
    const input = deposit('100', '1');

    await expect(
      db.transaction(async (tx) => {
        await ledger.post(input, tx);
        throw new Error('caller failed after posting');
      }),
    ).rejects.toThrow('caller failed after posting');

    expect(await transactionsFor(input.refId)).toHaveLength(0);
    expect(await ledger.getBalance('test', available, 'USDT')).toBe('0');
  });
});
