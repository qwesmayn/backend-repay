import { index, integer, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id } from '../../../database/columns.js';
import { webhookEndpoints } from './webhook-endpoints.js';
import { webhookEvents } from './webhook-events.js';

/** Лог попыток доставки: одна строка на попытку (для лога в дашборде и ретраев). */
export const webhookDeliveries = pgTable(
  'webhook_deliveries',
  {
    id: id(),
    eventId: uuid('event_id')
      .notNull()
      .references(() => webhookEvents.id),
    endpointId: uuid('endpoint_id')
      .notNull()
      .references(() => webhookEndpoints.id, { onDelete: 'cascade' }),
    attempt: integer('attempt').notNull(),
    // null — таймаут/сетевая ошибка, ответа не было.
    responseStatus: integer('response_status'),
    // Обрезанное начало тела ответа или текст ошибки.
    responseBody: text('response_body'),
    error: text('error'),
    durationMs: integer('duration_ms'),
    createdAt: createdAt(),
  },
  (t) => [
    unique('webhook_deliveries_event_endpoint_attempt_uq').on(t.eventId, t.endpointId, t.attempt),
    index('webhook_deliveries_endpoint_created_idx').on(t.endpointId, t.createdAt),
  ],
);

export type WebhookDelivery = typeof webhookDeliveries.$inferSelect;
export type NewWebhookDelivery = typeof webhookDeliveries.$inferInsert;
