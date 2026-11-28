// Единая точка сборки схемы для drizzle({ schema }) и drizzle-kit.
// Таблицы живут в модулях (одна таблица — один файл), связи — в relations.ts.
export * from './enums.js';
export * from '../modules/merchants/schema/index.js';
export * from '../modules/projects/schema/index.js';
export * from '../modules/providers/schema/index.js';
export * from '../modules/invoices/schema/index.js';
export * from '../modules/pool/schema/index.js';
export * from '../modules/deposits/schema/index.js';
export * from '../modules/ledger/schema/index.js';
export * from '../modules/transfers/schema/index.js';
export * from '../modules/exchange/schema/index.js';
export * from '../modules/payouts/schema/index.js';
export * from '../modules/webhooks/schema/index.js';
export * from '../modules/sanctions/schema/index.js';
export * from '../modules/reconciliation/schema/index.js';
export * from './relations.js';
