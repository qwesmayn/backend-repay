import { sql } from 'drizzle-orm';
import { index, pgEnum, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id, timestamptz } from '../../../database/columns.js';
import { networkEnum } from '../../../database/enums.js';
import { merchants } from './merchants.js';

/**
 * awaiting_code — ждём 6-значный код с email;
 * pending — код подтверждён, адрес активируется через 24 ч (activates_at), можно отменить по ссылке;
 * active — можно выводить; cancelled — отменён по ссылке из письма; removed — удалён мерчантом.
 */
export const withdrawalAddressStatus = pgEnum('withdrawal_address_status', [
  'awaiting_code',
  'pending',
  'active',
  'cancelled',
  'removed',
]);

/** Адресная книга вывода: выводить можно только на адрес отсюда. */
export const withdrawalAddresses = pgTable(
  'withdrawal_addresses',
  {
    id: id(),
    merchantId: uuid('merchant_id')
      .notNull()
      .references(() => merchants.id),
    network: networkEnum('network').notNull(),
    address: text('address').notNull(),
    // Тег/memo, если сеть или биржа получателя его требует.
    memo: text('memo'),
    label: text('label'),
    status: withdrawalAddressStatus('status').notNull().default('awaiting_code'),
    codeHash: text('code_hash'),
    cancelTokenHash: text('cancel_token_hash').unique(),
    activatesAt: timestamptz('activates_at'),
    createdAt: createdAt(),
  },
  (t) => [
    // Повторно добавить можно только отменённый или удалённый адрес.
    uniqueIndex('withdrawal_addresses_merchant_network_address_uq')
      .on(t.merchantId, t.network, t.address)
      .where(sql`${t.status} not in ('cancelled', 'removed')`),
    index('withdrawal_addresses_merchant_id_idx').on(t.merchantId),
  ],
);

export type WithdrawalAddress = typeof withdrawalAddresses.$inferSelect;
export type NewWithdrawalAddress = typeof withdrawalAddresses.$inferInsert;
