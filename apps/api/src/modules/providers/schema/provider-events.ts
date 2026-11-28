import { sql } from 'drizzle-orm';
import { index, jsonb, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id, timestamptz } from '../../../database/columns.js';
import { providers } from './providers.js';

/** Входящие события бирж (если биржа шлёт вебхуки). Дедупликация по id события биржи. */
export const providerEvents = pgTable(
  'provider_events',
  {
    id: id(),
    providerId: uuid('provider_id')
      .notNull()
      .references(() => providers.id),
    externalId: text('external_id').notNull(),
    payload: jsonb('payload').notNull(),
    createdAt: createdAt(),
    processedAt: timestamptz('processed_at'),
  },
  (t) => [
    unique('provider_events_provider_external_uq').on(t.providerId, t.externalId),
    index('provider_events_unprocessed_idx').on(t.createdAt).where(sql`${t.processedAt} is null`),
  ],
);

export type ProviderEvent = typeof providerEvents.$inferSelect;
export type NewProviderEvent = typeof providerEvents.$inferInsert;
