import { sql } from 'drizzle-orm';
import { check, index, pgEnum, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { assetAmount, createdAt, id, positiveCheck, timestamptz } from '../../../database/columns.js';
import { assetEnum } from '../../../database/enums.js';
import { providerAccounts } from '../../providers/schema/provider-accounts.js';

/** sweep — субаккаунт → его мастер; rebalance — мастер → мастер на одной бирже. */
export const internalTransferReason = pgEnum('internal_transfer_reason', ['sweep', 'rebalance']);

/**
 * pending — создан, ждёт очереди; submitted — отправлен на биржу (есть provider_transfer_id
 * или запрос ушёл); completed / failed — итог по статусу биржи.
 */
export const internalTransferStatus = pgEnum('internal_transfer_status', [
  'pending',
  'submitted',
  'completed',
  'failed',
]);

/** Перевод между аккаунтами одной биржи. id — idempotency key вызова биржи. */
export const internalTransfers = pgTable(
  'internal_transfers',
  {
    id: id(),
    fromAccountId: uuid('from_account_id')
      .notNull()
      .references(() => providerAccounts.id),
    toAccountId: uuid('to_account_id')
      .notNull()
      .references(() => providerAccounts.id),
    asset: assetEnum('asset').notNull(),
    amount: assetAmount('amount').notNull(),
    reason: internalTransferReason('reason').notNull(),
    providerTransferId: text('provider_transfer_id'),
    status: internalTransferStatus('status').notNull().default('pending'),
    error: text('error'),
    createdAt: createdAt(),
    completedAt: timestamptz('completed_at'),
  },
  (t) => [
    check('internal_transfers_distinct_accounts', sql`${t.fromAccountId} <> ${t.toAccountId}`),
    positiveCheck('internal_transfers_amount_positive', t.amount),
    index('internal_transfers_active_idx')
      .on(t.status)
      .where(sql`${t.status} in ('pending', 'submitted')`),
  ],
);

export type InternalTransfer = typeof internalTransfers.$inferSelect;
export type NewInternalTransfer = typeof internalTransfers.$inferInsert;
