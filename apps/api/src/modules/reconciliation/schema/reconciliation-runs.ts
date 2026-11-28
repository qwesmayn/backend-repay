import { date, pgEnum, pgTable, unique, uuid } from 'drizzle-orm/pg-core';
import { assetAmount, createdAt, id } from '../../../database/columns.js';
import { assetEnum } from '../../../database/enums.js';
import { providerAccounts } from '../../providers/schema/provider-accounts.js';

export const reconciliationStatus = pgEnum('reconciliation_status', ['ok', 'mismatch']);

/** Результат ежедневной сверки по аккаунту и активу: ledger custody ↔ баланс на бирже. */
export const reconciliationRuns = pgTable(
  'reconciliation_runs',
  {
    id: id(),
    date: date('date').notNull(),
    providerAccountId: uuid('provider_account_id')
      .notNull()
      .references(() => providerAccounts.id),
    asset: assetEnum('asset').notNull(),
    ledgerTotal: assetAmount('ledger_total').notNull(),
    actualTotal: assetAmount('actual_total').notNull(),
    // actual_total − ledger_total.
    diff: assetAmount('diff').notNull(),
    status: reconciliationStatus('status').notNull(),
    createdAt: createdAt(),
  },
  (t) => [unique('reconciliation_runs_date_account_asset_uq').on(t.date, t.providerAccountId, t.asset)],
);

export type ReconciliationRun = typeof reconciliationRuns.$inferSelect;
export type NewReconciliationRun = typeof reconciliationRuns.$inferInsert;
