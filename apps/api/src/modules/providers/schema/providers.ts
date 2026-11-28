import { boolean, pgTable, text } from 'drizzle-orm/pg-core';
import { createdAt, id } from '../../../database/columns.js';
import { modeEnum } from '../../../database/enums.js';

/** Биржа (или эмулятор `sandbox` для test-режима). */
export const providers = pgTable('providers', {
  id: id(),
  // Стабильный код: 'sandbox', 'binance', …
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  // Имя адаптера ExchangeProvider в коде.
  adapter: text('adapter').notNull(),
  mode: modeEnum('mode').notNull(),
  enabled: boolean('enabled').notNull().default(true),
  createdAt: createdAt(),
});

export type Provider = typeof providers.$inferSelect;
export type NewProvider = typeof providers.$inferInsert;
