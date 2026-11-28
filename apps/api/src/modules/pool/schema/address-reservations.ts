import { sql } from 'drizzle-orm';
import { check, index, pgEnum, pgTable, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { id, timestamptz } from '../../../database/columns.js';
import { assetEnum, networkEnum } from '../../../database/enums.js';
import { invoices } from '../../invoices/schema/invoices.js';
import { depositAddresses } from './deposit-addresses.js';

/**
 * paid — счёт оплачен; canceled — счёт отменён; expired — истекло закрепление или счёт;
 * reselected — покупатель выбрал другую сеть.
 */
export const reservationReleaseReason = pgEnum('reservation_release_reason', [
  'paid',
  'canceled',
  'expired',
  'reselected',
]);

/**
 * Закрепление адреса за счётом на 30 мин (не дольше invoices.expires_at).
 * После снятия — остывание до cooldown_until: платёж в это время засчитывается этому счёту.
 */
export const addressReservations = pgTable(
  'address_reservations',
  {
    id: id(),
    depositAddressId: uuid('deposit_address_id')
      .notNull()
      .references(() => depositAddresses.id),
    invoiceId: uuid('invoice_id')
      .notNull()
      .references(() => invoices.id),
    network: networkEnum('network').notNull(),
    asset: assetEnum('asset').notNull(),
    reservedAt: timestamptz('reserved_at').notNull().defaultNow(),
    expiresAt: timestamptz('expires_at').notNull(),
    releasedAt: timestamptz('released_at'),
    releaseReason: reservationReleaseReason('release_reason'),
    cooldownUntil: timestamptz('cooldown_until'),
  },
  (t) => [
    // Одно активное закрепление на адрес — защита от гонок в дополнение к SKIP LOCKED.
    uniqueIndex('address_reservations_active_address_uq')
      .on(t.depositAddressId)
      .where(sql`${t.releasedAt} is null`),
    check(
      'address_reservations_release_consistent',
      sql`(${t.releasedAt} is null) = (${t.releaseReason} is null)`,
    ),
    check('address_reservations_expires_after_reserved', sql`${t.expiresAt} > ${t.reservedAt}`),
    index('address_reservations_invoice_id_idx').on(t.invoiceId),
    // Привязка депозита: последнее закрепление адреса на момент платежа.
    index('address_reservations_address_time_idx').on(t.depositAddressId, t.reservedAt),
    index('address_reservations_active_expires_idx')
      .on(t.expiresAt)
      .where(sql`${t.releasedAt} is null`),
  ],
);

export type AddressReservation = typeof addressReservations.$inferSelect;
export type NewAddressReservation = typeof addressReservations.$inferInsert;
