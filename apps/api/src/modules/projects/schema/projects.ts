import { sql } from 'drizzle-orm';
import { check, index, integer, pgEnum, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { bpsCheck, createdAt, id, timestamptz, updatedAt, usdAmount } from '../../../database/columns.js';
import { merchants } from '../../merchants/schema/merchants.js';

export const projectType = pgEnum('project_type', ['website', 'telegram_bot', 'mobile_app', 'other']);

/**
 * draft → pending_review → approved | rejected (можно исправить и отправить снова);
 * suspended — блокировка одобренного. Смена ссылки/типа у approved → снова pending_review.
 */
export const projectStatus = pgEnum('project_status', [
  'draft',
  'pending_review',
  'approved',
  'rejected',
  'suspended',
]);

/** Проект — единица модерации, учёта, баланса и API-ключей. */
export const projects = pgTable(
  'projects',
  {
    id: id(),
    merchantId: uuid('merchant_id')
      .notNull()
      .references(() => merchants.id),
    type: projectType('type').notNull(),
    name: text('name').notNull(),
    // Сайт / @бот / ссылка на App Store или Google Play.
    businessUrl: text('business_url').notNull(),
    // ISO 3166-1 alpha-2.
    country: text('country'),
    expectedMonthlyVolumeUsd: usdAmount('expected_monthly_volume_usd'),
    description: text('description'),
    status: projectStatus('status').notNull().default('draft'),
    // Причина отказа/блокировки — видна мерчанту.
    reviewNote: text('review_note'),
    reviewedAt: timestamptz('reviewed_at'),
    // Комиссия с платежа: 100 = 1%.
    feeBps: integer('fee_bps').notNull().default(100),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    bpsCheck('projects_fee_bps_range', t.feeBps),
    check('projects_country_format', sql`${t.country} ~ '^[A-Z]{2}$'`),
    index('projects_merchant_id_idx').on(t.merchantId),
    index('projects_status_idx').on(t.status),
  ],
);

export type Project = typeof projects.$inferSelect;
export type NewProject = typeof projects.$inferInsert;
