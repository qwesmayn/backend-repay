import { index, jsonb, pgEnum, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';
import {
  createdAt,
  id,
  nonNegativeCheck,
  positiveCheck,
  timestamptz,
  updatedAt,
  usdAmount,
} from '../../../database/columns.js';
import { modeEnum } from '../../../database/enums.js';
import { projects } from '../../projects/schema/projects.js';
import { paymentLinks } from './payment-links.js';

/**
 * pending → awaiting_payment → confirming → paid | underpaid | overpaid;
 * awaiting_payment → pending (закрепление истекло, счёт жив);
 * pending | awaiting_payment → expired → paid_late; pending | awaiting_payment → canceled;
 * confirming → on_hold → paid | rejected.
 */
export const invoiceStatus = pgEnum('invoice_status', [
  'pending',
  'awaiting_payment',
  'confirming',
  'paid',
  'underpaid',
  'overpaid',
  'expired',
  'paid_late',
  'canceled',
  'on_hold',
  'rejected',
]);

export const invoices = pgTable(
  'invoices',
  {
    id: id(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id),
    mode: modeEnum('mode').notNull(),
    // Счёт создан по платёжной ссылке.
    paymentLinkId: uuid('payment_link_id').references(() => paymentLinks.id),
    // Номер заказа мерчанта; null у счетов из платёжных ссылок.
    orderId: text('order_id'),
    amountUsd: usdAmount('amount_usd').notNull(),
    paidAmountUsd: usdAmount('paid_amount_usd').notNull().default('0'),
    status: invoiceStatus('status').notNull().default('pending'),
    expiresAt: timestamptz('expires_at').notNull(),
    successUrl: text('success_url'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // mode в ключе: test- и live-заказы мерчанта могут иметь одинаковые номера.
    unique('invoices_project_mode_order_uq').on(t.projectId, t.mode, t.orderId),
    positiveCheck('invoices_amount_positive', t.amountUsd),
    nonNegativeCheck('invoices_paid_amount_non_negative', t.paidAmountUsd),
    index('invoices_project_created_idx').on(t.projectId, t.createdAt),
    index('invoices_status_expires_idx').on(t.status, t.expiresAt),
  ],
);

export type Invoice = typeof invoices.$inferSelect;
export type NewInvoice = typeof invoices.$inferInsert;
