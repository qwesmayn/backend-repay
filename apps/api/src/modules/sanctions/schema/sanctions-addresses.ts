import { pgTable, text, unique } from 'drizzle-orm/pg-core';
import { createdAt, id } from '../../../database/columns.js';
import { networkEnum } from '../../../database/enums.js';

/**
 * Локальная база санкционных адресов (OFAC и т.п.). EVM-адреса хранятся в lowercase,
 * сравнение — после нормализации адреса.
 */
export const sanctionsAddresses = pgTable(
  'sanctions_addresses',
  {
    id: id(),
    network: networkEnum('network').notNull(),
    address: text('address').notNull(),
    // Откуда адрес: 'ofac', …
    source: text('source').notNull(),
    createdAt: createdAt(),
  },
  (t) => [unique('sanctions_addresses_network_address_uq').on(t.network, t.address)],
);

export type SanctionsAddress = typeof sanctionsAddresses.$inferSelect;
export type NewSanctionsAddress = typeof sanctionsAddresses.$inferInsert;
