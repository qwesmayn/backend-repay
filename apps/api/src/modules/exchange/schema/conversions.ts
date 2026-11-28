import { sql } from 'drizzle-orm';
import { check, index, integer, pgEnum, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import {
  assetAmount,
  bpsCheck,
  createdAt,
  id,
  positiveCheck,
  rate,
  timestamptz,
} from '../../../database/columns.js';
import { assetEnum, modeEnum } from '../../../database/enums.js';
import { projects } from '../../projects/schema/projects.js';
import { providerAccounts } from '../../providers/schema/provider-accounts.js';

/**
 * pending — мерчант принял котировку, сумма в холде; submitted — ордер отправлен на мастер;
 * completed — ордер исполнен, проводка по факту; failed — ордер не прошёл, холд снят.
 */
export const conversionStatus = pgEnum('conversion_status', [
  'pending',
  'submitted',
  'completed',
  'failed',
]);

/**
 * Конвертация мерчанта. Мерчант получает amount_to по котировке; разница с фактическим
 * курсом ордера — наш доход/расход (ledger-счёт exchange_fees).
 */
export const conversions = pgTable(
  'conversions',
  {
    id: id(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id),
    mode: modeEnum('mode').notNull(),
    fromAsset: assetEnum('from_asset').notNull(),
    toAsset: assetEnum('to_asset').notNull(),
    amountFrom: assetAmount('amount_from').notNull(),
    amountTo: assetAmount('amount_to').notNull(),
    quotedRate: rate('quoted_rate').notNull(),
    // Фактический курс исполнения; известен после completed.
    factRate: rate('fact_rate'),
    spreadBps: integer('spread_bps').notNull(),
    providerAccountId: uuid('provider_account_id').references(() => providerAccounts.id),
    providerOrderId: text('provider_order_id'),
    status: conversionStatus('status').notNull().default('pending'),
    error: text('error'),
    createdAt: createdAt(),
    completedAt: timestamptz('completed_at'),
  },
  (t) => [
    check('conversions_distinct_assets', sql`${t.fromAsset} <> ${t.toAsset}`),
    positiveCheck('conversions_amount_from_positive', t.amountFrom),
    positiveCheck('conversions_amount_to_positive', t.amountTo),
    bpsCheck('conversions_spread_bps_range', t.spreadBps),
    index('conversions_project_created_idx').on(t.projectId, t.createdAt),
  ],
);

export type Conversion = typeof conversions.$inferSelect;
export type NewConversion = typeof conversions.$inferInsert;
