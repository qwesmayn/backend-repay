import { boolean, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';
import { assetAmount, id } from '../../../database/columns.js';
import { assetEnum, networkEnum } from '../../../database/enums.js';
import { providers } from './providers.js';

/** Какие сети и монеты поддерживает биржа. На checkout видно только то, что есть здесь. */
export const providerNetworks = pgTable(
  'provider_networks',
  {
    id: id(),
    providerId: uuid('provider_id')
      .notNull()
      .references(() => providers.id),
    network: networkEnum('network').notNull(),
    asset: assetEnum('asset').notNull(),
    // Сети с общим депозитным адресом у аккаунта: 'evm' для всех EVM-сетей, иначе = network.
    addressGroup: text('address_group').notNull(),
    depositEnabled: boolean('deposit_enabled').notNull().default(true),
    withdrawEnabled: boolean('withdraw_enabled').notNull().default(true),
    // Комиссия биржи за вывод (в активе).
    withdrawFee: assetAmount('withdraw_fee').notNull().default('0'),
    // Депозиты ниже минимума биржа не зачисляет.
    minDeposit: assetAmount('min_deposit').notNull().default('0'),
  },
  (t) => [unique('provider_networks_provider_network_asset_uq').on(t.providerId, t.network, t.asset)],
);

export type ProviderNetwork = typeof providerNetworks.$inferSelect;
export type NewProviderNetwork = typeof providerNetworks.$inferInsert;
