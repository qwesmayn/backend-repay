import { index, pgTable, uuid } from 'drizzle-orm/pg-core';
import {
  assetAmount,
  createdAt,
  id,
  positiveCheck,
  rate,
  timestamptz,
} from '../../../database/columns.js';
import { assetEnum, networkEnum } from '../../../database/enums.js';
import { invoices } from './invoices.js';

/** Сумма счёта в выбранной монете. Стейблкоины 1:1, волатильные — фиксируются на 15 мин. */
export const invoiceQuotes = pgTable(
  'invoice_quotes',
  {
    id: id(),
    invoiceId: uuid('invoice_id')
      .notNull()
      .references(() => invoices.id, { onDelete: 'cascade' }),
    network: networkEnum('network').notNull(),
    asset: assetEnum('asset').notNull(),
    rateUsd: rate('rate_usd').notNull(),
    amountAsset: assetAmount('amount_asset').notNull(),
    expiresAt: timestamptz('expires_at').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    positiveCheck('invoice_quotes_rate_positive', t.rateUsd),
    positiveCheck('invoice_quotes_amount_positive', t.amountAsset),
    index('invoice_quotes_invoice_id_idx').on(t.invoiceId, t.createdAt),
  ],
);

export type InvoiceQuote = typeof invoiceQuotes.$inferSelect;
export type NewInvoiceQuote = typeof invoiceQuotes.$inferInsert;
