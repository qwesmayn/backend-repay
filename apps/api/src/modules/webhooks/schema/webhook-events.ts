import { sql } from 'drizzle-orm';
import { index, jsonb, pgEnum, pgTable, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id, timestamptz } from '../../../database/columns.js';
import { modeEnum } from '../../../database/enums.js';
import { projects } from '../../projects/schema/projects.js';

export const webhookEventType = pgEnum('webhook_event_type', [
  'invoice.awaiting_payment',
  'invoice.confirming',
  'invoice.paid',
  'invoice.underpaid',
  'invoice.overpaid',
  'invoice.on_hold',
  'invoice.rejected',
  'invoice.expired',
  'invoice.canceled',
  'invoice.paid_late',
  'payout.completed',
  'payout.failed',
  'conversion.completed',
]);

/**
 * Outbox: событие вставляется в той же транзакции, что и смена статуса/проводка.
 * Relay воркера `webhooks` ставит его в очередь (jobId = id) и выставляет relayed_at.
 */
export const webhookEvents = pgTable(
  'webhook_events',
  {
    id: id(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id),
    mode: modeEnum('mode').notNull(),
    type: webhookEventType('type').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    createdAt: createdAt(),
    relayedAt: timestamptz('relayed_at'),
  },
  (t) => [
    index('webhook_events_unrelayed_idx').on(t.createdAt).where(sql`${t.relayedAt} is null`),
    index('webhook_events_project_created_idx').on(t.projectId, t.createdAt),
  ],
);

export type WebhookEvent = typeof webhookEvents.$inferSelect;
export type NewWebhookEvent = typeof webhookEvents.$inferInsert;
