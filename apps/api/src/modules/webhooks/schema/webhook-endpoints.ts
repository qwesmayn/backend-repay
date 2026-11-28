import { boolean, index, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id } from '../../../database/columns.js';
import { modeEnum } from '../../../database/enums.js';
import { projects } from '../../projects/schema/projects.js';

/** URL мерчанта для исходящих вебхуков. Отдельно для test и live. */
export const webhookEndpoints = pgTable(
  'webhook_endpoints',
  {
    id: id(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    mode: modeEnum('mode').notNull(),
    url: text('url').notNull(),
    // HMAC-секрет нужен в открытом виде для подписи, поэтому шифруем, а не хэшируем.
    secretEnc: text('secret_enc').notNull(),
    active: boolean('active').notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [index('webhook_endpoints_project_mode_idx').on(t.projectId, t.mode)],
);

export type WebhookEndpoint = typeof webhookEndpoints.$inferSelect;
export type NewWebhookEndpoint = typeof webhookEndpoints.$inferInsert;
