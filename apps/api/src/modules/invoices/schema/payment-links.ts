import { boolean, index, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id, positiveCheck, usdAmount } from '../../../database/columns.js';
import { modeEnum } from '../../../database/enums.js';
import { projects } from '../../projects/schema/projects.js';

/** Многоразовая ссылка на оплату: каждый переход создаёт новый счёт. */
export const paymentLinks = pgTable(
  'payment_links',
  {
    id: id(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id),
    mode: modeEnum('mode').notNull(),
    slug: text('slug').notNull().unique(),
    // null — сумму вводит покупатель.
    amountUsd: usdAmount('amount_usd'),
    title: text('title').notNull(),
    active: boolean('active').notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    positiveCheck('payment_links_amount_positive', t.amountUsd),
    index('payment_links_project_id_idx').on(t.projectId),
  ],
);

export type PaymentLink = typeof paymentLinks.$inferSelect;
export type NewPaymentLink = typeof paymentLinks.$inferInsert;
