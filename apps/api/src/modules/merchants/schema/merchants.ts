import { sql } from 'drizzle-orm';
import { check, pgTable, smallint, text, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id } from '../../../database/columns.js';
import { users } from './users.js';

/** Один пользователь = один мерчант (команды и роли — v1.1). Комиссия — у проекта. */
export const merchants = pgTable(
  'merchants',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .unique()
      .references(() => users.id),
    name: text('name').notNull(),
    // Уровень онбординга (CUSTODIAL_PLAN §3.2): 0 — email + проект, 1 — упрощённая KYB, 2 — полная KYB.
    onboardingTier: smallint('onboarding_tier').notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [check('merchants_onboarding_tier_range', sql`${t.onboardingTier} between 0 and 2`)],
);

export type Merchant = typeof merchants.$inferSelect;
export type NewMerchant = typeof merchants.$inferInsert;
