import { jsonb, pgTable, uuid } from 'drizzle-orm/pg-core';
import { updatedAt } from '../../../database/columns.js';
import { type Asset, assetEnum, type Network } from '../../../database/enums.js';
import { projects } from './projects.js';

/** Монета и сети, в которых проект принимает её на checkout. */
export interface AcceptedAsset {
  asset: Asset;
  networks: Network[];
}

/** Правило автовывода: по порогу баланса и/или по расписанию. */
export interface AutoPayoutRule {
  asset: Asset;
  network: Network;
  withdrawalAddressId: string;
  // Выводить, когда баланс ≥ порога (строка-decimal).
  threshold?: string;
  // cron-выражение, например '0 9 * * 1' — по понедельникам в 9:00 UTC.
  schedule?: string;
}

/** Настройки проекта, 1:1 с projects. */
export const projectSettings = pgTable('project_settings', {
  projectId: uuid('project_id')
    .primaryKey()
    .references(() => projects.id, { onDelete: 'cascade' }),
  acceptedAssets: jsonb('accepted_assets').$type<AcceptedAsset[]>().notNull().default([]),
  // null — не конвертировать.
  autoConvertTo: assetEnum('auto_convert_to'),
  autoPayout: jsonb('auto_payout').$type<AutoPayoutRule[]>().notNull().default([]),
  updatedAt: updatedAt(),
});

export type ProjectSettings = typeof projectSettings.$inferSelect;
export type NewProjectSettings = typeof projectSettings.$inferInsert;
