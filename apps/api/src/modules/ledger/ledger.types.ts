import type { Database } from '../../database/database.module.js';
import type { Asset, Mode } from '../../database/enums.js';
import type { ledgerRefType, ledgerTransactionType } from './schema/index.js';

/** Транзакция БД, открытая вызывающим кодом (`db.transaction(async (tx) => …)`). */
export type DbTransaction = Parameters<
  Parameters<Database['transaction']>[0]
>[0];

export type LedgerTransactionType =
  (typeof ledgerTransactionType.enumValues)[number];
export type LedgerRefType = (typeof ledgerRefType.enumValues)[number];

/** Кармашек ledger. Какие kind бывают у какого владельца — то же правило, что CHECK в БД. */
export type AccountRef =
  | { ownerType: 'project'; ownerId: string; kind: 'available' | 'hold' }
  | { ownerType: 'provider_account'; ownerId: string; kind: 'custody' }
  | {
      ownerType: 'system';
      kind: 'revenue' | 'exchange_fees' | 'quarantine' | 'unrecognized';
    };

export type PostEntry = {
  account: AccountRef;
  asset: Asset;
  /** Знак как в БД: у custody минус = на бирже прибавилось. */
  amount: string;
};

export type PostInput = {
  mode: Mode;
  /** adjustment — только из админки, со своей проверкой; через post() не проводится. */
  type: Exclude<LedgerTransactionType, 'adjustment'>;
  refType: LedgerRefType;
  /** id сущности (депозита, вывода): по (type, refType, refId) операция проводится один раз. */
  refId: string;
  entries: PostEntry[];
};

export type PostResult = {
  transactionId: string;
  /** true — эта операция уже была проведена раньше, ничего не записано. */
  duplicate: boolean;
};

export type HoldKind = 'payout' | 'conversion';

export type HoldInput = {
  mode: Mode;
  kind: HoldKind;
  /** id вывода или обмена. */
  refId: string;
  projectId: string;
  asset: Asset;
  /** Положительная сумма. */
  amount: string;
};

export type ReleaseInput = {
  mode: Mode;
  kind: HoldKind;
  refId: string;
};

/** Проводки неверны: меньше двух строк, нулевая или кривая сумма, сумма по активу ≠ 0. */
export class InvalidEntriesError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidEntriesError';
  }
}

/** После операции баланс available или hold проекта ушёл бы в минус. Ничего не записано. */
export class InsufficientFundsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InsufficientFundsError';
  }
}

/** Операция с этим ref уже проведена, но с другими строками или в другом mode. */
export class LedgerConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LedgerConflictError';
  }
}
