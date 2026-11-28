import { sql } from 'drizzle-orm';
import { check, index, pgEnum, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id } from '../../../database/columns.js';
import { modeEnum } from '../../../database/enums.js';
import { users } from '../../merchants/schema/users.js';

/**
 * Шаг бизнес-операции. Одна сущность (депозит, вывод, обмен) проходит несколько шагов,
 * каждый — отдельная ledger-транзакция:
 * - deposit_credit — зачисление (проекту за вычетом комиссии + комиссия в revenue;
 *   либо в quarantine / unrecognized);
 * - deposit_release — из карантина/нераспознанных на баланс проекта (решение оператора);
 * - deposit_refund — возврат клиенту из карантина/нераспознанных;
 * - transfer — внутренний перевод между аккаунтами биржи (custody → custody);
 * - conversion_hold / _complete / _release — блокировка под обмен, исполнение, отмена;
 * - payout_hold / _complete / _release — блокировка под вывод, отправка, отказ;
 * - adjustment — ручная корректировка оператором (с причиной).
 */
export const ledgerTransactionType = pgEnum('ledger_transaction_type', [
  'deposit_credit',
  'deposit_release',
  'deposit_refund',
  'transfer',
  'conversion_hold',
  'conversion_complete',
  'conversion_release',
  'payout_hold',
  'payout_complete',
  'payout_release',
  'adjustment',
]);

/** К какой сущности относится операция (таблица, на строку которой указывает ref_id). */
export const ledgerRefType = pgEnum('ledger_ref_type', [
  'deposit',
  'internal_transfer',
  'conversion',
  'payout',
  'reconciliation_run',
]);

/**
 * Бизнес-операция ledger; её проводки — ledger_entries.
 * Идемпотентность: каждый шаг по сущности проводится ровно один раз —
 * повторная обработка того же депозита/вывода не задвоит баланс.
 */
export const ledgerTransactions = pgTable(
  'ledger_transactions',
  {
    id: id(),
    mode: modeEnum('mode').notNull(),
    type: ledgerTransactionType('type').notNull(),
    refType: ledgerRefType('ref_type').notNull(),
    refId: uuid('ref_id').notNull(),
    // Обязательна у ручных корректировок.
    description: text('description'),
    // Оператор, проведший корректировку.
    createdBy: uuid('created_by').references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    // Корректировок по одной сущности может быть несколько — их не ограничиваем.
    uniqueIndex('ledger_transactions_step_ref_uq')
      .on(t.type, t.refType, t.refId)
      .where(sql`${t.type} <> 'adjustment'`),
    // Шаг соответствует сущности: payout_* → payout и т.д.; adjustment — к любой.
    check(
      'ledger_transactions_type_matches_ref',
      sql`case
        when ${t.type} in ('deposit_credit', 'deposit_release', 'deposit_refund') then ${t.refType} = 'deposit'
        when ${t.type} = 'transfer' then ${t.refType} = 'internal_transfer'
        when ${t.type} in ('conversion_hold', 'conversion_complete', 'conversion_release') then ${t.refType} = 'conversion'
        when ${t.type} in ('payout_hold', 'payout_complete', 'payout_release') then ${t.refType} = 'payout'
        else true
      end`,
    ),
    check(
      'ledger_transactions_adjustment_has_reason',
      sql`${t.type} <> 'adjustment' or (${t.description} is not null and ${t.createdBy} is not null)`,
    ),
    index('ledger_transactions_ref_idx').on(t.refType, t.refId),
  ],
);

export type LedgerTransaction = typeof ledgerTransactions.$inferSelect;
export type NewLedgerTransaction = typeof ledgerTransactions.$inferInsert;
