import { index, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id, timestamptz } from '../../../database/columns.js';
import { modeEnum } from '../../../database/enums.js';
import { projects } from './projects.js';

/** Ключ = проект. Храним только sha256; live — только у approved проекта. */
export const apiKeys = pgTable(
  'api_keys',
  {
    id: id(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    // Подпись для мерчанта, например «prod backend».
    name: text('name'),
    // Видимая часть ключа (`sk_live_ab12…`) для списка в дашборде.
    prefix: text('prefix').notNull(),
    sha256Hash: text('sha256_hash').notNull().unique(),
    mode: modeEnum('mode').notNull(),
    createdAt: createdAt(),
    lastUsedAt: timestamptz('last_used_at'),
    revokedAt: timestamptz('revoked_at'),
  },
  (t) => [index('api_keys_project_id_idx').on(t.projectId)],
);

export type ApiKey = typeof apiKeys.$inferSelect;
export type NewApiKey = typeof apiKeys.$inferInsert;
