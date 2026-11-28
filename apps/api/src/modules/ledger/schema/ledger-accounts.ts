import { sql } from 'drizzle-orm';
import { check, pgEnum, pgTable, unique, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id } from '../../../database/columns.js';
import { assetEnum, modeEnum } from '../../../database/enums.js';

export const ledgerOwnerType = pgEnum('ledger_owner_type', ['project', 'provider_account', 'system']);

/**
 * custody (provider_account) — сколько актива должно лежать на аккаунте биржи;
 * available / hold (project) — доступный и заблокированный под вывод/обмен баланс проекта;
 * revenue, exchange_fees, quarantine, unrecognized (system) — доход, результат обменов,
 * санкционный карантин, поступления без счёта.
 */
export const ledgerAccountKind = pgEnum('ledger_account_kind', [
  'custody',
  'available',
  'hold',
  'revenue',
  'exchange_fees',
  'quarantine',
  'unrecognized',
]);

/**
 * Счёт ledger. Владелец полиморфный (owner_type + owner_id), поэтому без FK —
 * целостность обеспечивает сервис ledger, создающий счета.
 */
export const ledgerAccounts = pgTable(
  'ledger_accounts',
  {
    id: id(),
    // test-ledger полностью отделён от live.
    mode: modeEnum('mode').notNull(),
    ownerType: ledgerOwnerType('owner_type').notNull(),
    // null у system-счетов.
    ownerId: uuid('owner_id'),
    asset: assetEnum('asset').notNull(),
    kind: ledgerAccountKind('kind').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique('ledger_accounts_owner_asset_kind_uq')
      .on(t.mode, t.ownerType, t.ownerId, t.asset, t.kind)
      .nullsNotDistinct(),
    check(
      'ledger_accounts_owner_id_by_type',
      sql`(${t.ownerType} = 'system') = (${t.ownerId} is null)`,
    ),
    check(
      'ledger_accounts_kind_by_owner',
      sql`case ${t.ownerType}
        when 'project' then ${t.kind} in ('available', 'hold')
        when 'provider_account' then ${t.kind} = 'custody'
        else ${t.kind} in ('revenue', 'exchange_fees', 'quarantine', 'unrecognized')
      end`,
    ),
  ],
);

export type LedgerAccount = typeof ledgerAccounts.$inferSelect;
export type NewLedgerAccount = typeof ledgerAccounts.$inferInsert;
