# Ledger Core Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** рабочее ядро ledger: проводки двойной записи, балансы и холды, защищённые базой и тестами на настоящем Postgres.

**Architecture:** гарантии «сумма = 0» и «только добавление» держит Postgres (триггеры). `LedgerService.post()` — единственный путь записи: идемпотентность по `(type, ref_type, ref_id)`, блокировка счетов проекта, запрет минуса. Холды — тонкая обёртка над `post()`.

**Tech Stack:** NestJS, Drizzle, PostgreSQL 17, Vitest, Bun.

**Spec:** `docs/superpowers/specs/2026-11-26-custodial-exchange-model-design.md`, раздел «Учёт (ledger)».

**Время:** 14:00–21:00.

## Решение по знакам (прочитать первым)

В спеке записано: депозит = `custody + amount`, `available + (amount − fee)`, `revenue + fee`. Сумма такой транзакции равна `2 × amount`, а не 0. Правило «сумма = 0» с этими знаками не выполняется.

Решение: **в БД проводки по `custody` хранятся с обратным знаком.**

| Операция (депозит 100 USDT, комиссия 1) | В `ledger_entries.amount` |
|---|---|
| custody субаккаунта | −100 |
| available проекта | +99 |
| revenue | +1 |
| **сумма** | **0** |

`getBalance()` для `custody` возвращает `−SUM(amount)`, то есть положительное «сколько лежит на бирже». Для остальных счетов `SUM(amount)`.

Внутренний перевод суб → мастер на x: custody(суб) `+x`, custody(мастер) `−x`.

## Global Constraints

- Деньги в JS только строками и `bigint`. `number` и `parseFloat` запрещены.
- Колонка сумм: `numeric(38, 18)`. Больше 18 знаков после точки — ошибка, а не округление.
- Проводки append-only. Сумма по `tx_id` в каждом активе = 0.
- `test` и `live` не смешиваются: `mode` участвует в поиске каждого счёта.
- Балансы `available` и `hold` проекта не бывают отрицательными.
- Новых npm-зависимостей нет.
- Импорты с расширением `.js` (ESM).
- Коммиты без атрибуции Claude, по темам.

## Не делаем сегодня

Регистрацию и 2FA, `adjustment` (ручные корректировки), `*_complete` для выводов и обменов, адаптер `sandbox`, GitHub Actions, фронтенд, вторую биржу.

## File Structure

| Файл (от `apps/api/`) | Ответственность |
|---|---|
| `vitest.config.int.ts` | тесты с настоящей БД |
| `test/db-global-setup.ts` | пересоздать БД `repay_test`, накатить миграции |
| `test/test-db.ts` | подключение к `repay_test` |
| `drizzle/0002_ledger_triggers.sql` | триггеры |
| `src/modules/ledger/money.ts` | строка ↔ `bigint` |
| `src/modules/ledger/ledger.types.ts` | типы и ошибки |
| `src/modules/ledger/ledger.service.ts` | `post`, `getBalance`, `hold`, `release` |
| `src/modules/ledger/ledger.module.ts` | регистрация и экспорт сервиса |

## Review Focus

1. Повтор с тем же `(type, refType, refId)`, но другой суммой: ожидается ошибка, а не тихое «уже проведено» (Task 4).
2. `release` после `payout_complete`: деньги нельзя вернуть повторно (Task 6).
3. Комиссия 0: нулевая проводка не передаётся, депозит проводится двумя строками (Task 4).
4. Два параллельных `post` с одним ref: ровно одна транзакция, оба вызова без ошибки (Task 5).
5. Один счёт дважды в одной транзакции: проверка минуса считает итог, а не каждую строку (Task 5).

---

### Task 0: Подготовка (14:00–14:20)

- [ ] `bun run infra:up`; ожидается: `postgres` и `redis` в статусе healthy
- [ ] В `apps/api`: `bun run db:migrate`; без ошибок
- [ ] В корне: `bun run test`, `bun run typecheck`, `bun run lint`; всё зелёное. Если нет, сначала чинить
- [ ] `git diff`: в `provision-accounts.ts` удалены две строки комментария. Если случайно — вернуть, если нарочно — отдельный коммит
- [ ] `git switch -c feat/ledger-core`

### Task 1: Тесты на настоящем Postgres (14:20–14:50)

**Files:** Create `vitest.config.int.ts`, `test/db-global-setup.ts`, `test/test-db.ts`, `src/modules/ledger/ledger.int-spec.ts`; Modify `package.json`.

**Produces:** `createTestDb(): { db: Database; pool: pg.Pool }`; команда `bun run test:int`.

- [ ] Тест:

```ts
it('connects to a migrated test database', async () => {
  const { rows } = await db.execute(sql`select current_database() as name`);
  expect(rows[0]?.name).toBe('repay_test');
  await expect(db.select().from(ledgerAccounts)).resolves.toEqual([]);
});
```

- [ ] `vitest.config.int.ts`: копия `vitest.config.ts`, `include: ['src/**/*.int-spec.ts']`, `globalSetup: ['test/db-global-setup.ts']`, `fileParallelism: false`
- [ ] `db-global-setup.ts`: подключиться к БД `repay`, выполнить `drop database if exists repay_test with (force)` и `create database repay_test`, затем `migrate()` из `drizzle-orm/node-postgres/migrator` с `migrationsFolder: 'drizzle'`. Имя `repay_test` задано константой, из env не берётся: скрипт удаляет базу
- [ ] `test-db.ts`: `pg.Pool` с `max: 10`, `drizzle({ client: pool, casing: 'snake_case', schema })`
- [ ] Скрипт `"test:int": "vitest run --config ./vitest.config.int.ts"`
- [ ] `bun run test:int` → PASS
- [ ] Commit: `test(api): add integration test setup with real postgres`

### Task 2: Триггеры (14:50–15:40)

**Files:** Create `drizzle/0002_ledger_triggers.sql`; Modify `ledger.int-spec.ts`, спеку (раздел «Учёт»), комментарий в `schema/ledger-entries.ts`.

- [ ] Тесты (вставка напрямую через `db`, без сервиса):
  - `rejects unbalanced transaction`: проводки `-100` и `+99` → commit падает с `/unbalanced/`
  - `accepts balanced transaction`: `-100`, `+99`, `+1` → успех
  - `balances each asset separately`: `-5 USDT` и `+5 TRX` → `/unbalanced/`
  - `forbids update and delete`: `update`/`delete` на `ledger_entries` и `ledger_transactions` → `/append-only/`
  - Drizzle оборачивает ошибки: текст Postgres искать в `error.cause.message` (при ошибке на `COMMIT` — проверить и сам `error.message`)
- [ ] `bun run test:int` → новые тесты FAIL
- [ ] `bunx drizzle-kit generate --custom --name=ledger_triggers` и вписать:

```sql
CREATE FUNCTION ledger_check_balanced() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM ledger_entries e
    JOIN ledger_accounts a ON a.id = e.account_id
    WHERE e.tx_id = NEW.tx_id
    GROUP BY a.asset
    HAVING SUM(e.amount) <> 0
  ) THEN
    RAISE EXCEPTION 'ledger transaction % is unbalanced', NEW.tx_id;
  END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint
-- DEFERRED: проверка в момент COMMIT, когда все строки транзакции уже вставлены.
CREATE CONSTRAINT TRIGGER ledger_entries_balanced
  AFTER INSERT ON ledger_entries
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION ledger_check_balanced();
--> statement-breakpoint
CREATE FUNCTION ledger_forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END $$;
--> statement-breakpoint
CREATE TRIGGER ledger_entries_append_only
  BEFORE UPDATE OR DELETE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION ledger_forbid_change();
--> statement-breakpoint
CREATE TRIGGER ledger_transactions_append_only
  BEFORE UPDATE OR DELETE ON ledger_transactions
  FOR EACH ROW EXECUTE FUNCTION ledger_forbid_change();
```

- [ ] `bun run test:int` → PASS; `bun run db:migrate` на рабочей БД
- [ ] Записать решение по знакам в спеку и в комментарий `ledger-entries.ts`
- [ ] Commit: `feat(ledger): enforce balanced append-only entries in postgres`

### Task 3: Деньги без float (15:40–16:00)

**Files:** Create `money.ts`, `money.spec.ts`.

**Produces:** `toUnits(value: string): bigint` (масштаб 10^18), `fromUnits(units: bigint): string` (без лишних нулей).

- [ ] Тесты:

```ts
expect(toUnits('1')).toBe(10n ** 18n);
expect(toUnits('-0.000000000000000001')).toBe(-1n);
expect(fromUnits(toUnits('0.1') + toUnits('0.2'))).toBe('0.3');
expect(fromUnits(toUnits('99.500000000000000000'))).toBe('99.5');
expect(fromUnits(0n)).toBe('0');
for (const bad of ['', 'abc', '1e5', '1,5', ' 1', '0.0000000000000000001', '100000000000000000000'])
  expect(() => toUnits(bad)).toThrow();
```

- [ ] FAIL → реализовать (разбор регуляркой, максимум 20 цифр до точки) → PASS
- [ ] Commit: `feat(ledger): add exact decimal amounts`

### Task 4: `post()` (16:00–17:30)

**Files:** Create `ledger.types.ts`, `ledger.service.ts`; Modify `ledger.module.ts` (provider и export), `ledger.int-spec.ts`.

**Produces:**

```ts
type AccountRef =
  | { ownerType: 'project'; ownerId: string; kind: 'available' | 'hold' }
  | { ownerType: 'provider_account'; ownerId: string; kind: 'custody' }
  | { ownerType: 'system'; kind: 'revenue' | 'exchange_fees' | 'quarantine' | 'unrecognized' };

type PostInput = {
  mode: Mode;
  type: Exclude<LedgerTransactionType, 'adjustment'>;
  refType: LedgerRefType;
  refId: string;
  entries: { account: AccountRef; asset: Asset; amount: string }[]; // знак как в БД
};

class LedgerService {
  post(input: PostInput, tx?: DbTransaction): Promise<{ transactionId: string; duplicate: boolean }>;
  getBalance(mode: Mode, account: AccountRef, asset: Asset): Promise<string>;
}
// ошибки: UnbalancedError, LedgerConflictError, InsufficientFundsError
```

Параметр `tx` нужен, чтобы депозит позже менял свой статус и проводил деньги в одной транзакции БД.

- [ ] Тесты (в каждом новые `randomUUID()` для проекта, аккаунта и ref; системные счета общие, поэтому по ним проверять прирост):
  - `credits a deposit with fee`: `-100/+99/+1` → custody `'100'`, available `'99'`, прирост revenue `'1'`
  - `credits a deposit without fee`: две строки `-100/+100`
  - `is idempotent`: повтор → `duplicate: true`, тот же `transactionId`, available не изменился
  - `rejects same ref with different entries`: повтор с `-200/+200` → `LedgerConflictError`
  - `rejects unbalanced and zero entries`: `UnbalancedError`; в БД ни одной строки
  - `keeps test and live apart`: проводка в `test` не видна в `live`
- [ ] FAIL
- [ ] Реализовать. Порядок внутри одной транзакции БД:
  1. Проверить вход: минимум 2 строки, нет нулей, сумма по каждому активу = 0 (через `toUnits`).
  2. Вставить `ledger_transactions` с `onConflictDoNothing()`. Строки не вернулось → прочитать существующую, сравнить набор (счёт, актив, `bigint`-сумма): совпал → `duplicate: true`, иначе `LedgerConflictError`.
  3. Счета: `insert … onConflictDoNothing()`, затем `select` (у `system` условие `owner_id is null`). Обходить в отсортированном порядке ключей, чтобы не ловить deadlock.
  4. Вставить проводки.
- [ ] `getBalance`: `coalesce(sum(amount), 0)`, для `custody` сменить знак, вернуть через `fromUnits`. Несуществующий счёт → `'0'`
- [ ] PASS, `bun run typecheck`
- [ ] Commit: `feat(ledger): post idempotent double-entry transactions`

**17:30–18:00 перерыв.** Отправить вопрос или заявку в Bybit про корпоративный аккаунт с субаккаунтами.

### Task 5: Запрет минуса и гонки (18:00–19:15)

**Files:** Modify `ledger.service.ts`, `ledger.int-spec.ts`.

- [ ] Тесты:
  - `rejects overdraft`: available `100`, списание `100.000000000000000001` → `InsufficientFundsError`; баланс `'100'`; повтор того же ref с суммой `100` проходит
  - `allows one of two concurrent spends`: available `100`, два `Promise.allSettled` по `80` с разными ref → один fulfilled, один `InsufficientFundsError`, остаток `'20'`
  - `posts once under concurrent duplicates`: два одинаковых `post` параллельно → оба fulfilled, ровно один `duplicate: true`
  - `nets repeated account lines`: один счёт дважды в транзакции, итог в плюс → успех
  - прогнать гонку в цикле 20 раз
- [ ] FAIL
- [ ] Добавить в `post()`: между шагами 3 и 4 заблокировать счета проекта `.for('update')` в порядке `id`; после вставки проводок посчитать `SUM` по каждому такому счёту, при отрицательном бросить `InsufficientFundsError` (транзакция откатится целиком)
- [ ] `bun run test:int` три раза подряд → PASS
- [ ] Commit: `feat(ledger): prevent negative project balances`

### Task 6: Холды (19:15–20:30)

**Files:** Modify `ledger.types.ts`, `ledger.service.ts`, `ledger.int-spec.ts`.

**Produces:**

```ts
type HoldKind = 'payout' | 'conversion';
hold(input: { mode: Mode; kind: HoldKind; refId: string; projectId: string; asset: Asset; amount: string }, tx?): ReturnType<LedgerService['post']>;
release(input: { mode: Mode; kind: HoldKind; refId: string }, tx?): ReturnType<LedgerService['post']>;
```

- [ ] Тесты:
  - `moves available to hold`: `100`, холд `30` → available `'70'`, hold `'30'`
  - `rejects hold above available`
  - `rejects non-positive hold amount`: `'0'`, `'-5'`
  - `releases exactly the held amount once`: повторный `release` → `duplicate: true`, available `'100'`
  - `rejects release of unknown hold`
  - `rejects release after completion`: вручную провести `payout_complete` с тем же ref, затем `release` → `LedgerConflictError`
- [ ] FAIL
- [ ] `hold` = `post` типа `<kind>_hold`: available `−amount`, hold `+amount`
- [ ] `release`: найти транзакцию `<kind>_hold` и взять её `for update`; если есть `<kind>_complete` → `LedgerConflictError`; провести `<kind>_release` с зеркальными суммами. Сумму от вызывающего не принимать
- [ ] PASS
- [ ] Commit: `feat(ledger): add holds and releases`

> Будущий `*_complete` обязан так же брать `for update` строку холда и проверять отсутствие `*_release`.

### Task 7: Закрытие дня (20:30–21:00)

- [ ] `bun run test`, `bun run test:int`, `bun run typecheck`, `bun run lint`
- [ ] `docs/CUSTODIAL_PLAN.md`: отметить только реально готовое
- [ ] Записать, с чего начать завтра: `*_complete`, property-тесты, GitHub Actions
- [ ] Commit: `docs: update ledger progress`

---

## Что должно быть в конце дня

- [ ] База сама отклоняет несбалансированные и изменённые проводки
- [ ] Депозит с комиссией проводится ровно один раз
- [ ] Баланс проекта не уходит в минус даже при параллельных запросах
- [ ] Холд и отмена холда работают
- [ ] Все четыре проверки зелёные, работа закоммичена

## Если не успеваете

| Когда | Условие | Что урезать |
|---|---|---|
| 15:40 | триггеры не готовы | оставить только проверку суммы |
| 18:00 | `post()` не зелёный | Task 6 на завтра |
| 20:00 | холды не готовы | не коммитить сломанное, перейти к Task 7 |

Гонки (Task 5) не вырезать.
