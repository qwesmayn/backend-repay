import { index, pgEnum, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id, timestamptz } from '../../../database/columns.js';
import { providerAccounts } from '../../providers/schema/provider-accounts.js';

/** free — можно выдавать; reserved — закреплён за счётом; cooldown — остывает после снятия. */
export const depositAddressStatus = pgEnum('deposit_address_status', ['free', 'reserved', 'cooldown']);

/**
 * Депозитный адрес аккаунта биржи. Один адрес на группу сетей (`evm` — все EVM-сети сразу),
 * поэтому закрепление занимает всю группу.
 */
export const depositAddresses = pgTable(
  'deposit_addresses',
  {
    id: id(),
    providerAccountId: uuid('provider_account_id')
      .notNull()
      .references(() => providerAccounts.id),
    addressGroup: text('address_group').notNull(),
    address: text('address').notNull(),
    memo: text('memo'),
    status: depositAddressStatus('status').notNull().default('free'),
    cooldownUntil: timestamptz('cooldown_until'),
    // Для равномерного выбора: берём адрес, который дольше всех не выдавался.
    lastReservedAt: timestamptz('last_reserved_at'),
    createdAt: createdAt(),
  },
  (t) => [
    unique('deposit_addresses_account_group_uq').on(t.providerAccountId, t.addressGroup),
    index('deposit_addresses_pick_idx').on(t.addressGroup, t.status, t.lastReservedAt),
    index('deposit_addresses_address_idx').on(t.address),
  ],
);

export type DepositAddress = typeof depositAddresses.$inferSelect;
export type NewDepositAddress = typeof depositAddresses.$inferInsert;
