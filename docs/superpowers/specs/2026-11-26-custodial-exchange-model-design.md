# Кастодиальная модель на субаккаунтах бирж: провайдеры, пул адресов, счета, учёт, обмен, выводы

Дата: 2026-11-26. Уточняет `docs/CUSTODIAL_PLAN.md` (раздел «Архитектура»). Авторизация, 2FA, API-ключи и адресная книга — в `2026-11-25-merchant-auth-api-custodial-design.md`.

## Зачем

Платёжный шлюз принимает крипту для мерчантов (сайты, TG-боты, приложения). Вместо собственных HD-кошельков (ключи, signer, газ, сбор с адресов, холодные мультиподписи) средства принимаются и хранятся **на биржах**: у нас мастер-аккаунты с субаккаунтами, их депозитные адреса — пул для приёма платежей. Мерчант своего аккаунта на бирже не имеет: его баланс — только в нашем учёте (ledger).

## Цели, не-цели, анти-цели

**Цели**
- Принять оплату счёта на адрес биржи, однозначно привязать платёж к счёту, зачислить на баланс проекта за вычетом комиссии.
- Обмен активов и вывод мерчанту на свой кошелёк через биржу.
- Модель не зависит от конкретной биржи: биржа — подключаемый провайдер.

**Не-цели (MVP)**
- Выбор конкретных бирж (решается позже; модель и интерфейс провайдера от них не зависят).
- Собственные кошельки, подпись транзакций, сбор с адресов, холодное хранилище.
- Собственная KYT-проверка через провайдера (AMLBot и т.п.) — полагаемся на AML биржи (решение владельца продукта).
- Субаккаунт на каждого мерчанта (биржи не дают столько субаккаунтов).
- Уникальный «хвост» в сумме для различения платежей — отвергнуто: у покупателя может быть ровно сумма счёта.

**Анти-цели (провал, даже если «работает»)**
- Платёж зачислен не тому счёту/мерчанту.
- Один депозит зачислен дважды; вывод ушёл дважды.
- Сумма обязательств перед мерчантами в ledger больше, чем реально лежит на аккаунтах бирж, и это не обнаружено сверкой.

## Решения

| Решение | Почему |
|---|---|
| Пул адресов = депозитные адреса мастеров и субаккаунтов, **общий для всех мерчантов** (вариант B) | Субаккаунтов мало, на каждого мерчанта не хватит |
| Конфигурация на старте: 2 биржи × 2 мастера × 5 субаккаунтов = **24 аккаунта → до 24 адресов на сеть** | Решение владельца продукта |
| Мастера тоже принимают платежи *(наш выбор)* | +4 адреса в пул на сеть; деньги всё равно стекаются на мастер |
| **Один адрес — один счёт**: адрес закрепляется за счётом на 30 мин, привязка платежа только по адресу, сумма любая | Без «хвоста» в сумме — покупатель платит ровно сумму счёта |
| Адрес закрепляется при **выборе сети** покупателем, а не при создании счёта | Не держать адрес за счетами, которые никто не открыл |
| Закрепление снимается сразу при оплате / отмене / истечении; затем **остывание 30 мин** (настраивается) | Поздний вывод с биржи покупателя должен попасть к прежнему счёту, а не к новому |
| Пул сети исчерпан → сеть на checkout «временно недоступна», алерт операторам | Решение владельца продукта (вариант A). Счёт создаётся, мерчант не видит отказа |
| После зачисления деньги **внутренним переводом** уходят с субаккаунта на его мастер | Баланс консолидирован на мастерах, субаккаунты — только приёмники |
| Баланс мерчанта — **только в нашем ledger** (двойная запись) | Своего аккаунта на бирже у мерчанта нет; нужны история, холды, сверка |
| Своей KYT нет; бесплатная проверка адреса отправителя по санкционным спискам (OFAC и т.п.) по локальной базе → карантин *(наш выбор, можно убрать)* | Решение владельца — полагаться на AML биржи; санкционная проверка ничего не стоит |
| Биржа — провайдер за интерфейсом адаптера | Биржи выбираются позже |
| Test-режим: провайдер `sandbox` (эмулятор), депозит симулируется кнопкой в дашборде *(наш выбор)* | Тестнеты бирж не поддерживают субаккаунты/депозиты |

## Подходы (рассмотренные)

1. **Субаккаунт на мерчанта** — изоляция балансов на бирже, но число субаккаунтов ограничено → отвергнуто.
2. **Гибрид: приём через общий пул → перевод в личный субаккаунт мерчанта** — тот же лимит субаккаунтов → отвергнуто.
3. **Общий пул, консолидация на мастере, баланс в нашем ledger** — **выбрано**. Масштабируется числом субаккаунтов-приёмников, не мерчантов.

Различение одновременных счетов на одном адресе: «хвост» вверх (ломает оплату ровной суммой), «хвост» вниз, гибрид «ровная сумма, пока есть свободные адреса» — **отвергнуты**, выбрано строгое «один адрес — один счёт» с ёмкостью 24 одновременных счёта на сеть.

## Ёмкость пула

Один адрес занят ≤ 30 мин (ожидание) + 30 мин (остывание) ≈ 1 ч → **~24 счёта в час на сеть** при 24 аккаунтах, если все аккаунты поддерживают сеть. Быстро оплаченный счёт освобождает адрес раньше. Рост — добавлением субаккаунтов (строки в `provider_accounts`, без изменения кода). Алерт при загрузке пула сети > 70% и при исчерпании.

**EVM:** если биржа выдаёт аккаунту один адрес на все EVM-сети (это свойство провайдера, см. `provider_networks.address_group`), адрес закрепляется на всю группу сразу: платёж «не в ту EVM-сеть» попадёт к своему счёту. Тогда ёмкость EVM — 24 счёта на всю группу сетей.

## Поток платежа

1. Мерчант: `POST /v1/invoices {amount, currency: "USD", orderId, successUrl, expiresIn?, metadata}`. Статус `pending`, `expires_at` = now + `expiresIn` (по умолчанию 30 мин, макс. — решает исполнитель, предложение 24 ч).
2. Покупатель на checkout выбирает монету и сеть (показываются только разрешённые проектом и поддерживаемые хотя бы одним активным аккаунтом). Сеть без свободных адресов — «временно недоступна».
3. Закрепление: свободный адрес сети (`SELECT … FOR UPDATE SKIP LOCKED`, равномерно по аккаунтам — round-robin / наименее использованный) → `address_reservations` на 30 мин, но не дольше `expires_at`. Счёт → `awaiting_payment`. Для волатильной монеты — котировка на 15 мин, пересчёт в пределах закрепления (адрес не меняется).
4. `deposit-watcher` получает депозиты провайдера (вебхук или опрос `listDeposits(since)` по аккаунтам) → `deposits` (UNIQUE по провайдеру + tx + индекс) → поиск закрепления по (адрес, сеть/группа, время поступления в окне `reserved_at … cooldown_until`).
5. Депозит виден, но биржа его ещё не зачислила → счёт `confirming`.
6. Биржа зачислила → санкционная проверка адреса отправителя (если есть в данных провайдера) → проводка: баланс проекта + сумма в USD-эквиваленте актива по котировке/фактическому активу (см. «Учёт»), − комиссия проекта → `paid` / `underpaid` / `overpaid`, закрепление снято → остывание. Вебхук мерчанту.
7. Внутренний перевод субаккаунт → мастер (по депозиту или пачкой раз в N минут — решает исполнитель).

**Статусы счёта:** `pending → awaiting_payment → confirming → paid | underpaid | overpaid`; `awaiting_payment → pending` (закрепление истекло, счёт ещё жив — покупатель выбирает сеть заново); `pending|awaiting_payment → expired`; `expired → paid_late` (платёж в период остывания); `pending|awaiting_payment → canceled`; `confirming → on_hold → paid | rejected` (санкционное совпадение, ручное решение).

**Доплата:** на `underpaid` счёт можно доплатить на тот же адрес, пока он закреплён/остывает; закрепление `underpaid` счёта не снимается до конца 30 мин.

**Платёж без закрепления** (адрес свободен, остывание прошло) → счёт ledger «нераспознанные», админка: привязать к счёту / вернуть.

## Учёт (ledger)

Двойная запись, append-only, сумма проводок по транзакции = 0 **по каждому активу**. Счета:

| Счёт | Владелец | Смысл |
|---|---|---|
| `custody` | provider_account × asset | сколько актива должно лежать на этом аккаунте биржи (актив) |
| `available`, `hold` | project × asset | баланс мерчанта (обязательство) |
| `revenue` | system × asset | наши комиссии и спред |
| `exchange_fees` | system × asset | комиссии биржи (обмен, вывод), если не перекладываются на мерчанта |
| `quarantine`, `unrecognized` | system × asset | карантин и нераспознанные поступления |

**Знаки в БД.** Ниже «+» и «−» — изменение баланса счёта. В `ledger_entries.amount` у `custody` знак обратный (−100 = на бирже прибавилось 100), у остальных счетов совпадает: тогда «где лежит» и «чьё» дают в сумме 0. Депозит 100 с комиссией 1: custody −100, available +99, revenue +1. Баланс `custody` = −SUM(amount), остальных = SUM(amount). Сумму 0, наличие проводок и запрет UPDATE/DELETE/TRUNCATE проверяют триггеры (миграция `0002_ledger_triggers`).

Проводки (по типу транзакции, идемпотентность — UNIQUE (type, ref_type, ref_id)):
- **deposit**: custody(суб) + amount; project.available + (amount − fee); revenue + fee.
- **internal_transfer**: custody(мастер) + x; custody(суб) − x (комиссия биржи, если есть, → exchange_fees).
- **conversion**: project.available(from) → hold при создании; по факту: hold(from) − a, custody(мастер, from) − a; custody(мастер, to) + b_fact; project.available(to) + b_client; revenue(to) + (b_fact − b_client).
- **payout**: available → hold при создании; по факту: hold − (amount + fee), custody(мастер) − (amount + exchange_fee), revenue ± разница fee.
- **adjustment**: только админка, с причиной и двойным подтверждением.

Баланс мерчанта хранится по активу (USDT на TRON и на BNB Chain — один актив `USDT`), сеть выбирается при выводе.

**Сверка (ежедневно и после инцидентов):** по каждому provider_account × asset: ledger `custody` vs `getBalances()`; по каждому активу: Σ обязательств (available + hold) ≤ Σ custody. Расхождение → алерт, стоп автовыводов.

## Обмен

Мерчант (или автоконвертация проекта) запрашивает котировку: курс провайдера ± спред проекта, фиксируется на ~30 с. Подтверждение → холд → рыночный ордер на мастере, где лежит `from`-актив (если на одном мастере не хватает — несколько ордеров или ребаланс; решает исполнитель) → проводка по факту. Выигрыш/потеря против котировки — в `revenue`. Вебхук `conversion.completed`.

## Выводы

Адрес — только из адресной книги (правила в auth-спеке: email-код + 2FA + 24 ч, первый вывод на адрес — ручное одобрение). Холд → лимиты → выбор мастера, где есть актив и сеть и хватает баланса → `withdraw` провайдера → опрос статуса → проводка. Комиссия вывода мерчанту — фиксированная по сети (покрывает комиссию биржи). Не хватает на одном мастере → внутренний перевод мастер → мастер в пределах биржи; между биржами — ручной ребаланс операторами в MVP. Крупные выводы (> порога) — ручное одобрение. Автовывод по порогу/расписанию — настройка проекта.

## Интерфейс провайдера

```ts
interface ExchangeProvider {
  getDepositAddress(account, network, asset): Promise<{ address; memo? }>;
  listDeposits(account, since): Promise<ProviderDeposit[]>;  // txHash, index, network, asset, amount, fromAddress?, status pending|credited|failed, creditedAt
  parseWebhook?(headers, body): ProviderEvent[];             // если биржа шлёт события
  internalTransfer(from, to, asset, amount, idempotencyKey): Promise<{ transferId }>;
  getBalances(account): Promise<Record<Asset, string>>;
  getTicker(base, quote): Promise<{ bid; ask }>;
  placeMarketOrder(account, side, base, quote, amount, idempotencyKey): Promise<Order>;
  getOrder(account, orderId): Promise<Order>;
  withdraw(account, network, asset, address, amount, idempotencyKey): Promise<{ withdrawalId }>;
  getWithdrawal(account, withdrawalId): Promise<Withdrawal>;
}
```
Реализации: `sandbox` (MVP, для test-режима и тестов), конкретные биржи — когда выбраны. Все изменяющие вызовы — с idempotency key (client order id и т.п.); при таймауте — проверка статуса, не повтор.

## Схема БД (новое и изменённое)

**Провайдеры**
- `providers` (id, code UNIQUE, name, adapter, mode test/live, enabled, created_at)
- `provider_accounts` (id, provider_id, parent_id nullable — мастер, kind master/sub, external_id, label, credentials_enc, status active/disabled/frozen, created_at)
- `provider_networks` (provider_id, network, asset, address_group — напр. `evm` если адрес общий, deposit_enabled, withdraw_enabled, withdraw_fee, min_deposit) — UNIQUE (provider_id, network, asset)

**Пул и платежи**
- `deposit_addresses` (id, provider_account_id, address_group / network, address, memo, status free/reserved/cooldown, cooldown_until) — UNIQUE (provider_account_id, address_group)
- `address_reservations` (id, deposit_address_id, invoice_id, network, asset, reserved_at, expires_at, released_at, release_reason, cooldown_until) — partial UNIQUE (deposit_address_id) WHERE released_at IS NULL
- `invoices` (id, project_id, mode, order_id, amount_usd, status, expires_at, success_url, metadata, paid_amount_usd) — UNIQUE (project_id, order_id)
- `invoice_quotes` (invoice_id, network, asset, rate_usd, amount_asset, expires_at)
- `deposits` (id, provider_account_id, reservation_id nullable, invoice_id nullable, network, asset, tx_hash, tx_index, amount, from_address, provider_status, status detected/credited/on_hold/unrecognized/rejected, credited_at) — UNIQUE (provider_account_id, network, tx_hash, tx_index)
- `internal_transfers` (id, from_account_id, to_account_id, asset, amount, reason sweep/rebalance, provider_transfer_id, status) — idempotency по id
- `payment_links` — как в плане

**Учёт и движения**
- `ledger_accounts` (id, owner_type project/provider_account/system, owner_id, asset, kind custody/available/hold/revenue/exchange_fees/quarantine/unrecognized) — UNIQUE (owner_type, owner_id, asset, kind)
- `ledger_transactions`, `ledger_entries` — как в плане (+ CHECK суммы по активу)
- `conversions` (project_id, from_asset, to_asset, amount_from, amount_to, quoted_rate, fact_rate, spread_bps, provider_account_id, provider_order_id, status)
- `payouts` (project_id, withdrawal_address_id, network, asset, amount, fee, provider_account_id, provider_withdrawal_id, tx_hash, status, approved_by)

**Общее**
- `webhook_endpoints`, `webhook_events` (outbox), `webhook_deliveries` — исходящие мерчантам
- `provider_events` (provider_id, external_id UNIQUE, payload, processed_at) — входящие от бирж, если есть
- `sanctions_addresses` (network, address) — локальная база, обновление по расписанию
- `reconciliation_runs` (date, provider_account_id, asset, ledger, actual, diff, status)

**Удаляется из плана:** `wallet_indexes`, HD-деривация, `sweeps`, `exchange_transfers`, `screening_checks`.

## Модули и воркеры

`providers` (реестр + адаптеры), `pool` (адреса и закрепления), `invoices`, `deposits` (worker-роль `deposit-watcher`), `ledger`, `transfers` (`sweeps` суб → мастер, ребаланс), `exchange` (конвертации), `payouts`, `rates` (тикеры провайдеров + резервный источник), `reconciliation`, `webhooks`, `sanctions`. Изменяющие вызовы бирж — через очередь на аккаунт (`provider-<accountId>`, concurrency 1), чтобы не упираться в rate limit и не гоняться.

## Риски

- **Заморозка мастера биржей** (грязный платёж, комплаенс-вопросы) → недоступны средства всех мерчантов на нём. Митигация: 4 мастера на 2 биржах, консолидация по мастерам равномерно, корпоративные аккаунты, сверка; ToS мерчанта описывает риск. Своей KYT нет — осознанное решение.
- **Утечка API-ключей биржи** — ключи только с нужными правами, вывод — только на whitelisted-адреса там, где биржа это позволяет *(учесть: whitelist биржи конфликтует с произвольными адресами мерчантов — решить при выборе бирж)*, IP-whitelist, шифрование `credentials_enc`.
- **Исчерпание пула** в пике → сеть недоступна, потеря конверсии. Митигация: алерты по загрузке, добавление субаккаунтов.
- **Задержка истории депозитов у биржи** → покупатель видит «ожидание» дольше; поздние платежи после остывания → нераспознанные.

## Остаётся исполнителю

Опрос vs вебхуки по конкретной бирже; интервалы опроса; пачечный или поштучный перевод суб → мастер; алгоритм выбора адреса и мастера для вывода/обмена; максимальный `expiresIn`; пороги алертов; формат хранения `credentials_enc` (envelope encryption с ключом вне БД).
