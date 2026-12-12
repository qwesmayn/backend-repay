import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { DB, type Database } from '../../database/database.module.js';
import type { Asset, Mode } from '../../database/enums.js';
import { fromUnits, toUnits } from './money.js';
import {
  type AccountRef,
  type DbTransaction,
  InsufficientFundsError,
  InvalidEntriesError,
  LedgerConflictError,
  type PostInput,
  type PostResult,
} from './ledger.types.js';
import {
  ledgerAccounts,
  ledgerEntries,
  ledgerTransactions,
} from './schema/index.js';

type Line = { account: AccountRef; asset: Asset; units: bigint };

@Injectable()
export class LedgerService {
  constructor(@Inject(DB) private readonly db: Database) {}

  /**
   * Провести операцию. Повтор с теми же (type, refType, refId) и теми же строками
   * ничего не пишет и возвращает `duplicate: true`; с другими строками — LedgerConflictError.
   * С `tx` пишет в транзакцию вызывающего кода (откатится вместе с ней), без — открывает свою.
   */
  async post(input: PostInput, tx?: DbTransaction): Promise<PostResult> {
    const lines = validate(input);
    if (tx) {
      return tx.transaction((nested) => this.write(nested, input, lines));
    }
    return this.db.transaction((own) => this.write(own, input, lines));
  }

  /** Баланс кармашка. У custody — сколько лежит на бирже (знак в БД обратный). */
  async getBalance(
    mode: Mode,
    account: AccountRef,
    asset: Asset,
  ): Promise<string> {
    const [row] = await this.db
      .select({ total: sql<string>`coalesce(sum(${ledgerEntries.amount}), 0)` })
      .from(ledgerEntries)
      .innerJoin(ledgerAccounts, eq(ledgerAccounts.id, ledgerEntries.accountId))
      .where(accountMatches(mode, account, asset));
    const units = toUnits(row!.total);
    return fromUnits(account.kind === 'custody' ? -units : units);
  }

  private async write(
    tx: DbTransaction,
    input: PostInput,
    lines: Line[],
  ): Promise<PostResult> {
    // При одновременной вставке того же ref второй запрос ждёт COMMIT первого
    // и затем ничего не вставляет — тогда сверяем с уже проведённой операцией.
    const [created] = await tx
      .insert(ledgerTransactions)
      .values({
        mode: input.mode,
        type: input.type,
        refType: input.refType,
        refId: input.refId,
      })
      .onConflictDoNothing()
      .returning({ id: ledgerTransactions.id });
    if (!created) {
      return this.existing(tx, input, lines);
    }

    const accountIds = await this.resolveAccounts(tx, input.mode, lines);
    const projectIds = [
      ...new Set(
        lines.flatMap((line, i) =>
          line.account.ownerType === 'project' ? [accountIds[i]!] : [],
        ),
      ),
    ].sort();
    await lockAccounts(tx, projectIds);

    await tx.insert(ledgerEntries).values(
      lines.map((line, i) => ({
        txId: created.id,
        accountId: accountIds[i]!,
        amount: fromUnits(line.units),
      })),
    );

    await assertNotNegative(tx, projectIds, input);
    return { transactionId: created.id, duplicate: false };
  }

  private async existing(
    tx: DbTransaction,
    input: PostInput,
    lines: Line[],
  ): Promise<PostResult> {
    const [found] = await tx
      .select()
      .from(ledgerTransactions)
      .where(
        and(
          eq(ledgerTransactions.type, input.type),
          eq(ledgerTransactions.refType, input.refType),
          eq(ledgerTransactions.refId, input.refId),
        ),
      );
    if (!found) {
      throw new Error(
        `Ledger transaction ${input.type}/${input.refId} conflicted but was not found`,
      );
    }
    const ref = `${input.type} ${input.refType}/${input.refId}`;
    if (found.mode !== input.mode) {
      throw new LedgerConflictError(
        `${ref} is already posted in ${found.mode} mode`,
      );
    }

    const stored = await tx
      .select({
        ownerType: ledgerAccounts.ownerType,
        ownerId: ledgerAccounts.ownerId,
        kind: ledgerAccounts.kind,
        asset: ledgerAccounts.asset,
        amount: ledgerEntries.amount,
      })
      .from(ledgerEntries)
      .innerJoin(ledgerAccounts, eq(ledgerAccounts.id, ledgerEntries.accountId))
      .where(eq(ledgerEntries.txId, found.id));

    const storedSignature = stored
      .map((s) =>
        signature(s.ownerType, s.ownerId, s.kind, s.asset, toUnits(s.amount)),
      )
      .sort();
    const inputSignature = lines
      .map((l) =>
        signature(
          l.account.ownerType,
          ownerIdOf(l.account),
          l.account.kind,
          l.asset,
          l.units,
        ),
      )
      .sort();
    if (storedSignature.join('\n') !== inputSignature.join('\n')) {
      throw new LedgerConflictError(
        `${ref} is already posted with different entries`,
      );
    }
    return { transactionId: found.id, duplicate: true };
  }

  /**
   * id кармашков для строк; отсутствующие создаются. Порядок обхода фиксирован (по ключу),
   * чтобы две транзакции не ждали друг друга по кругу (deadlock).
   */
  private async resolveAccounts(
    tx: DbTransaction,
    mode: Mode,
    lines: Line[],
  ): Promise<string[]> {
    const keyOf = (l: Line) =>
      [
        l.account.ownerType,
        ownerIdOf(l.account) ?? '',
        l.account.kind,
        l.asset,
      ].join('|');

    const unique = new Map<string, Line>();
    for (const line of lines) unique.set(keyOf(line), line);

    const ids = new Map<string, string>();
    for (const key of [...unique.keys()].sort()) {
      const { account, asset } = unique.get(key)!;
      const [inserted] = await tx
        .insert(ledgerAccounts)
        .values({
          mode,
          ownerType: account.ownerType,
          ownerId: ownerIdOf(account),
          asset,
          kind: account.kind,
        })
        .onConflictDoNothing()
        .returning({ id: ledgerAccounts.id });
      if (inserted) {
        ids.set(key, inserted.id);
        continue;
      }
      const [found] = await tx
        .select({ id: ledgerAccounts.id })
        .from(ledgerAccounts)
        .where(accountMatches(mode, account, asset));
      ids.set(key, found!.id);
    }
    return lines.map((line) => ids.get(keyOf(line))!);
  }
}

function validate(input: PostInput): Line[] {
  const ref = `${input.type} ${input.refType}/${input.refId}`;
  if (input.entries.length < 2) {
    throw new InvalidEntriesError(`${ref}: at least two entries are required`);
  }

  const totals = new Map<Asset, bigint>();
  const lines = input.entries.map((entry) => {
    let units: bigint;
    try {
      units = toUnits(entry.amount);
    } catch (error) {
      throw new InvalidEntriesError(`${ref}: ${(error as Error).message}`);
    }
    if (units === 0n) {
      throw new InvalidEntriesError(
        `${ref}: zero entry for ${entry.account.kind}`,
      );
    }
    totals.set(entry.asset, (totals.get(entry.asset) ?? 0n) + units);
    return { account: entry.account, asset: entry.asset, units };
  });

  for (const [asset, total] of totals) {
    if (total !== 0n) {
      throw new InvalidEntriesError(
        `${ref}: ${asset} entries sum to ${fromUnits(total)}, not 0`,
      );
    }
  }
  return lines;
}

/**
 * Блокировка счетов проекта до конца транзакции. Параллельное списание с того же счёта
 * ждёт здесь и потом видит уже закоммиченный остаток. Порядок по id — против deadlock.
 */
async function lockAccounts(tx: DbTransaction, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await tx
    .select({ id: ledgerAccounts.id })
    .from(ledgerAccounts)
    .where(inArray(ledgerAccounts.id, ids))
    .orderBy(ledgerAccounts.id)
    .for('update');
}

/** Итог по каждому счёту проекта после наших проводок; минус — откат всей операции. */
async function assertNotNegative(
  tx: DbTransaction,
  ids: string[],
  input: PostInput,
): Promise<void> {
  if (ids.length === 0) return;
  const negative = await tx
    .select({
      kind: ledgerAccounts.kind,
      asset: ledgerAccounts.asset,
      total: sql<string>`sum(${ledgerEntries.amount})`,
    })
    .from(ledgerEntries)
    .innerJoin(ledgerAccounts, eq(ledgerAccounts.id, ledgerEntries.accountId))
    .where(inArray(ledgerEntries.accountId, ids))
    .groupBy(ledgerAccounts.id, ledgerAccounts.kind, ledgerAccounts.asset)
    .having(sql`sum(${ledgerEntries.amount}) < 0`);
  const [first] = negative;
  if (first) {
    throw new InsufficientFundsError(
      `${input.type} ${input.refType}/${input.refId}: ${first.kind} ${first.asset} would be ${fromUnits(toUnits(first.total))}`,
    );
  }
}

function ownerIdOf(account: AccountRef): string | null {
  return account.ownerType === 'system' ? null : account.ownerId;
}

function accountMatches(mode: Mode, account: AccountRef, asset: Asset) {
  const ownerId = ownerIdOf(account);
  return and(
    eq(ledgerAccounts.mode, mode),
    eq(ledgerAccounts.ownerType, account.ownerType),
    ownerId === null
      ? isNull(ledgerAccounts.ownerId)
      : eq(ledgerAccounts.ownerId, ownerId),
    eq(ledgerAccounts.kind, account.kind),
    eq(ledgerAccounts.asset, asset),
  );
}

function signature(
  ownerType: string,
  ownerId: string | null,
  kind: string,
  asset: string,
  units: bigint,
): string {
  return [ownerType, ownerId ?? '', kind, asset, units.toString()].join('|');
}
