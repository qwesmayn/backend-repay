import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type pg from 'pg';
import { createTestDb } from '../../../test/test-db.js';
import type { Database } from '../../database/database.module.js';
import { LedgerService } from './ledger.service.js';
import {
  type AccountRef,
  InsufficientFundsError,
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
  const hold: AccountRef = {
    ownerType: 'project',
    ownerId: available.ownerId,
    kind: 'hold',
  };
  /** Списание с available в hold — простейшая операция, уменьшающая available. */
  const spend = (amount: string, refId = randomUUID()): PostInput => ({
    mode: 'test',
    type: 'payout_hold',
    refType: 'payout',
    refId,
    entries: [
      { account: available, asset: 'USDT', amount: `-${amount}` },
      { account: hold, asset: 'USDT', amount },
    ],
  });
  return { custody, available, hold, deposit, spend };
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

describe('LedgerService holds', () => {
  async function funded(amount: string) {
    const s = scenario();
    await ledger.post(s.deposit(amount, '0'));
    const projectId = s.available.ownerId;
    const holdFor = (value: string, refId = randomUUID()) =>
      ledger.hold({
        mode: 'test',
        kind: 'payout',
        refId,
        projectId,
        asset: 'USDT',
        amount: value,
      });
    const release = (refId: string) =>
      ledger.release({ mode: 'test', kind: 'payout', refId });
    const balances = async () => ({
      available: await ledger.getBalance('test', s.available, 'USDT'),
      hold: await ledger.getBalance('test', s.hold, 'USDT'),
    });
    return { ...s, holdFor, release, balances };
  }

  it('moves available to hold', async () => {
    const { holdFor, balances } = await funded('100');

    await holdFor('30');

    expect(await balances()).toEqual({ available: '70', hold: '30' });
  });

  it('rejects a hold above available', async () => {
    const { holdFor, balances } = await funded('100');

    await expect(holdFor('100.5')).rejects.toThrow(InsufficientFundsError);
    expect(await balances()).toEqual({ available: '100', hold: '0' });
  });

  it.each(['0', '-5'])(
    'rejects a non-positive hold amount %s',
    async (amount) => {
      const { holdFor, balances } = await funded('100');

      await expect(holdFor(amount)).rejects.toThrow(InvalidEntriesError);
      expect(await balances()).toEqual({ available: '100', hold: '0' });
    },
  );

  it('releases exactly the held amount, once', async () => {
    const { holdFor, release, balances } = await funded('100');
    const refId = randomUUID();
    await holdFor('30', refId);

    const first = await release(refId);
    const second = await release(refId);

    expect(first.duplicate).toBe(false);
    expect(second).toEqual({
      transactionId: first.transactionId,
      duplicate: true,
    });
    expect(await balances()).toEqual({ available: '100', hold: '0' });
  });

  it('releases once under concurrent calls', async () => {
    const { holdFor, release, balances } = await funded('100');
    const refId = randomUUID();
    await holdFor('30', refId);

    const results = await Promise.all([release(refId), release(refId)]);

    expect(results.filter((r) => r.duplicate)).toHaveLength(1);
    expect(await balances()).toEqual({ available: '100', hold: '0' });
  });

  it('rejects the release of an unknown hold', async () => {
    const { release } = await funded('100');

    await expect(release(randomUUID())).rejects.toThrow(LedgerConflictError);
  });

  it('rejects a release after the payout is completed', async () => {
    const { holdFor, release, custody, hold, balances } = await funded('100');
    const refId = randomUUID();
    await holdFor('30', refId);
    await ledger.post({
      mode: 'test',
      type: 'payout_complete',
      refType: 'payout',
      refId,
      entries: [
        { account: hold, asset: 'USDT', amount: '-30' },
        { account: custody, asset: 'USDT', amount: '30' },
      ],
    });

    await expect(release(refId)).rejects.toThrow(LedgerConflictError);
    expect(await balances()).toEqual({ available: '70', hold: '0' });
  });
});

describe('LedgerService.post: no negative project balances', () => {
  it('rejects an overdraft by the smallest unit and writes nothing', async () => {
    const { available, deposit, spend } = scenario();
    await ledger.post(deposit('100', '0'));
    const refId = randomUUID();

    await expect(
      ledger.post(spend('100.000000000000000001', refId)),
    ).rejects.toThrow(InsufficientFundsError);

    expect(await ledger.getBalance('test', available, 'USDT')).toBe('100');
    expect(await transactionsFor(refId)).toHaveLength(0);
    // Отказ ничего не оставил: тот же ref с допустимой суммой проходит.
    await expect(ledger.post(spend('100', refId))).resolves.toMatchObject({
      duplicate: false,
    });
    expect(await ledger.getBalance('test', available, 'USDT')).toBe('0');
  });

  it('rejects a negative hold balance too', async () => {
    const { hold, custody } = scenario();
    const input: PostInput = {
      mode: 'test',
      type: 'payout_complete',
      refType: 'payout',
      refId: randomUUID(),
      entries: [
        { account: hold, asset: 'USDT', amount: '-1' },
        { account: custody, asset: 'USDT', amount: '1' },
      ],
    };

    await expect(ledger.post(input)).rejects.toThrow(InsufficientFundsError);
  });

  it('nets repeated lines of one account instead of checking each line', async () => {
    const { custody, available } = scenario();
    const input: PostInput = {
      mode: 'test',
      type: 'deposit_credit',
      refType: 'deposit',
      refId: randomUUID(),
      entries: [
        { account: custody, asset: 'USDT', amount: '-10' },
        { account: available, asset: 'USDT', amount: '10' },
        { account: available, asset: 'USDT', amount: '-5' },
        { account: revenue, asset: 'USDT', amount: '5' },
      ],
    };

    await ledger.post(input);

    expect(await ledger.getBalance('test', available, 'USDT')).toBe('5');
  });

  it('rolls back its own writes inside a caller transaction that catches the error', async () => {
    const { available, deposit, spend } = scenario();
    await ledger.post(deposit('10', '0'));
    const overdraft = spend('11');

    await db.transaction(async (tx) => {
      await expect(ledger.post(overdraft, tx)).rejects.toThrow(
        InsufficientFundsError,
      );
      // вызывающий код поймал ошибку и коммитит остальное
    });

    expect(await transactionsFor(overdraft.refId)).toHaveLength(0);
    expect(await ledger.getBalance('test', available, 'USDT')).toBe('10');
  });

  it('lets exactly one of two concurrent spends through (20 rounds)', async () => {
    for (let round = 0; round < 20; round++) {
      const { available, deposit, spend } = scenario();
      await ledger.post(deposit('100', '0'));
      // Счёт hold создаём заранее: иначе обе операции встанут в очередь на вставке
      // нового счёта (уникальный индекс) и гонка не проверит блокировку.
      await ledger.post(spend('20'));

      const results = await Promise.allSettled([
        ledger.post(spend('50')),
        ledger.post(spend('50')),
      ]);

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(
        InsufficientFundsError,
      );
      expect(await ledger.getBalance('test', available, 'USDT')).toBe('30');
    }
  });

  it('posts once under concurrent duplicates (20 rounds)', async () => {
    for (let round = 0; round < 20; round++) {
      const { available, deposit } = scenario();
      const input = deposit('100', '1');

      const results = await Promise.all([
        ledger.post(input),
        ledger.post(input),
      ]);

      expect(results.filter((r) => r.duplicate)).toHaveLength(1);
      expect(results[0]!.transactionId).toBe(results[1]!.transactionId);
      expect(await transactionsFor(input.refId)).toHaveLength(1);
      expect(await ledger.getBalance('test', available, 'USDT')).toBe('99');
    }
  });
});
