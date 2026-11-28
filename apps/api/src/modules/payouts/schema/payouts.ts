import { sql } from 'drizzle-orm';
import { index, pgEnum, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import {
  assetAmount,
  createdAt,
  id,
  nonNegativeCheck,
  positiveCheck,
  timestamptz,
} from '../../../database/columns.js';
import { assetEnum, modeEnum, networkEnum } from '../../../database/enums.js';
import { withdrawalAddresses } from '../../merchants/schema/withdrawal-addresses.js';
import { projects } from '../../projects/schema/projects.js';
import { providerAccounts } from '../../providers/schema/provider-accounts.js';

/** manual — мерчант из дашборда (2FA); auto — автовывод по порогу/расписанию. */
export const payoutSource = pgEnum('payout_source', ['manual', 'auto']);

/**
 * Выводы автоматические, без ручного одобрения.
 * queued — сумма в холде, ждёт очереди мастера; submitted — отправлен на биржу;
 * completed / failed — итог по статусу биржи (failed — холд снят, деньги вернулись в available).
 */
export const payoutStatus = pgEnum('payout_status', ['queued', 'submitted', 'completed', 'failed']);

/** Вывод мерчанту с мастер-аккаунта. id — idempotency key вызова биржи. */
export const payouts = pgTable(
  'payouts',
  {
    id: id(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id),
    mode: modeEnum('mode').notNull(),
    withdrawalAddressId: uuid('withdrawal_address_id')
      .notNull()
      .references(() => withdrawalAddresses.id),
    network: networkEnum('network').notNull(),
    asset: assetEnum('asset').notNull(),
    // Сколько уходит на адрес мерчанта.
    amount: assetAmount('amount').notNull(),
    // Наша фиксированная комиссия сети (списывается с баланса сверх amount).
    fee: assetAmount('fee').notNull(),
    source: payoutSource('source').notNull(),
    // Мастер, с которого выводим; выбирается при постановке в очередь.
    providerAccountId: uuid('provider_account_id').references(() => providerAccounts.id),
    providerWithdrawalId: text('provider_withdrawal_id'),
    txHash: text('tx_hash'),
    status: payoutStatus('status').notNull().default('queued'),
    error: text('error'),
    createdAt: createdAt(),
    completedAt: timestamptz('completed_at'),
  },
  (t) => [
    positiveCheck('payouts_amount_positive', t.amount),
    nonNegativeCheck('payouts_fee_non_negative', t.fee),
    index('payouts_project_created_idx').on(t.projectId, t.createdAt),
    index('payouts_active_idx')
      .on(t.status)
      .where(sql`${t.status} in ('queued', 'submitted')`),
  ],
);

export type Payout = typeof payouts.$inferSelect;
export type NewPayout = typeof payouts.$inferInsert;
