import { sql } from 'drizzle-orm';
import { check, index, pgTable, uuid } from 'drizzle-orm/pg-core';
import { assetAmount, createdAt, id } from '../../../database/columns.js';
import { ledgerAccounts } from './ledger-accounts.js';
import { ledgerTransactions } from './ledger-transactions.js';

/**
 * Проводка: +amount — приход на счёт, −amount — расход. У `custody` знак обратный
 * (−100 = на бирже прибавилось 100), поэтому сумма проводок по tx_id в каждом активе = 0.
 * Триггеры в миграции 0002_ledger_triggers: сумма = 0 и хотя бы одна проводка (при COMMIT),
 * UPDATE/DELETE/TRUNCATE запрещены.
 */
export const ledgerEntries = pgTable(
  'ledger_entries',
  {
    id: id(),
    txId: uuid('tx_id')
      .notNull()
      .references(() => ledgerTransactions.id),
    accountId: uuid('account_id')
      .notNull()
      .references(() => ledgerAccounts.id),
    amount: assetAmount('amount').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check('ledger_entries_amount_non_zero', sql`${t.amount} <> 0`),
    index('ledger_entries_tx_id_idx').on(t.txId),
    index('ledger_entries_account_created_idx').on(t.accountId, t.createdAt),
  ],
);

export type LedgerEntry = typeof ledgerEntries.$inferSelect;
export type NewLedgerEntry = typeof ledgerEntries.$inferInsert;
