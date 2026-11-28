import { sql } from 'drizzle-orm';
import { check, index, pgEnum, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';
import { assetAmount, id, positiveCheck, timestamptz } from '../../../database/columns.js';
import { assetEnum, networkEnum } from '../../../database/enums.js';
import { invoices } from '../../invoices/schema/invoices.js';
import { addressReservations } from '../../pool/schema/address-reservations.js';
import { providerAccounts } from '../../providers/schema/provider-accounts.js';

/**
 * detected — биржа видит депозит, но ещё не зачислила; credited — проведён в ledger;
 * on_hold — санкционное совпадение, карантин; unrecognized — нет закрепления, ручной разбор;
 * rejected — отклонён оператором (возврат/блокировка).
 */
export const depositStatus = pgEnum('deposit_status', [
  'detected',
  'credited',
  'on_hold',
  'unrecognized',
  'rejected',
]);

export const deposits = pgTable(
  'deposits',
  {
    id: id(),
    providerAccountId: uuid('provider_account_id')
      .notNull()
      .references(() => providerAccounts.id),
    // null — платёж на свободный адрес (нераспознанный).
    reservationId: uuid('reservation_id').references(() => addressReservations.id),
    invoiceId: uuid('invoice_id').references(() => invoices.id),
    network: networkEnum('network').notNull(),
    asset: assetEnum('asset').notNull(),
    // Id депозита на бирже — ключ дедупликации: опрос истории отдаёт одни и те же депозиты
    // много раз. Если биржа id не даёт, адаптер строит его сам: `<tx_hash>:<номер перевода>`.
    providerDepositId: text('provider_deposit_id').notNull(),
    // Для показа и поиска; не уникален (одна tx может содержать несколько переводов).
    txHash: text('tx_hash'),
    amount: assetAmount('amount').notNull(),
    fromAddress: text('from_address'),
    // Сырой статус депозита на бирже.
    providerStatus: text('provider_status').notNull(),
    status: depositStatus('status').notNull().default('detected'),
    detectedAt: timestamptz('detected_at').notNull().defaultNow(),
    creditedAt: timestamptz('credited_at'),
  },
  (t) => [
    unique('deposits_account_provider_deposit_uq').on(t.providerAccountId, t.providerDepositId),
    index('deposits_tx_hash_idx').on(t.txHash),
    positiveCheck('deposits_amount_positive', t.amount),
    // Закрепление всегда принадлежит счёту.
    check(
      'deposits_reservation_has_invoice',
      sql`${t.reservationId} is null or ${t.invoiceId} is not null`,
    ),
    // Нераспознанный — без счёта; зачисленный — только на счёт. Привязка оператором
    // меняет status и invoice_id одним UPDATE.
    check(
      'deposits_invoice_by_status',
      sql`(${t.status} <> 'unrecognized' or ${t.invoiceId} is null)
        and (${t.status} <> 'credited' or ${t.invoiceId} is not null)`,
    ),
    index('deposits_invoice_id_idx').on(t.invoiceId),
    index('deposits_pending_idx')
      .on(t.status)
      .where(sql`${t.status} in ('detected', 'on_hold', 'unrecognized')`),
  ],
);

export type Deposit = typeof deposits.$inferSelect;
export type NewDeposit = typeof deposits.$inferInsert;
