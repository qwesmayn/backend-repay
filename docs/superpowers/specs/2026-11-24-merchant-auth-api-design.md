# Merchant API: авторизация, API-ключи, payout-адрес

Дата: 2026-11-24. Заменяет SIWE-логин из `docs/MVP_PLAN.md`.

## Зачем и что решено

Мерчант входит в дашборд обычным способом (email + пароль, Google или Telegram), выпускает API-ключи для своего бэкенда и указывает адрес, на который смарт-контракты отправляют деньги.

| Решение | Почему |
|---|---|
| Email + пароль, Google, Telegram вместо SIWE | Решение владельца продукта: привычный вход, кошелёк не нужен для логина. Telegram — потому что основная аудитория (TG-боты и каналы) там |
| Google — OAuth 2.0 / OIDC (authorization code + PKCE) | Даёт подтверждённый email → автопривязка к существующему аккаунту |
| Telegram — Login Widget (подпись HMAC-SHA256 от бота), не OAuth | Так устроен вход через Telegram. **Email не даёт** → по email не привязываем, у такого пользователя email может отсутствовать |
| **Email обязателен для live-ключей и payout-адреса** *(предложение)* | Коды подтверждения смены payout-адреса приходят на email. Telegram-пользователь сначала добавляет и подтверждает email. Альтернатива — слать коды через Telegram-бота (см. «Открытый вопрос») |
| Сессии в Redis + httpOnly cookie, не JWT | Сессию можно отозвать сразу (logout, смена пароля, взлом) |
| Один пользователь = один мерчант | Команды и роли — v1.1 |
| **Два payout-адреса: один EVM на все EVM-сети + один TRON** | Payee входит в salt deposit-адреса. Разные payee по EVM-сетям ⇒ разные адреса инвойса ⇒ теряется «оплата в другой поддерживаемой сети всё равно доходит» (MVP_PLAN 0.2). TRON — другой формат адреса и своя фабрика (MVP_PLAN 0.5) |
| Смена payout-адреса: код из письма + задержка 24 ч + отмена по ссылке | Без SIWE подпись кошелька больше не подтверждает смену; это самая ценная цель атаки (MVP_PLAN 4.4) |

Не делаем в MVP: 2FA/TOTP (первое в v1.1), команды, смена уже подтверждённого email, адреса по сетям, GitHub и другие провайдеры.

**Открытый вопрос:** коды подтверждения (смена payout-адреса) — только на email (как сейчас в документе) или пользователям, вошедшим через Telegram, слать их сообщением от бота? Второе удобнее для СНГ-аудитории, но это ещё один канал доставки и бот, которому пользователь должен разрешить писать.

## Изменения схемы БД

- **`users`** (новая): `id`, `email` (nullable — вход только через Telegram; unique, lowercase), `password_hash` (nullable — вход только через провайдера), `email_verified_at`, `created_at`.
- **`oauth_accounts`** (новая, внешние способы входа): `id`, `user_id`, `provider` (`google` | `telegram`), `provider_user_id` (Google `sub` / Telegram `id`), `email` (nullable), `username` (nullable, Telegram), `created_at`. UNIQUE (`provider`, `provider_user_id`), UNIQUE (`user_id`, `provider`).
- **`merchants`**: убрать `wallet_address`, добавить `user_id` (unique, FK → users).
- **`payout_addresses`**: `chain_id` заменить на `family` (`evm` | `tron`), UNIQUE (`merchant_id`, `family`), добавить `updated_at`. Проверка формата зависит от `family`: EVM — `0x` + 40 hex в lowercase, TRON — base58check `T…`.
- **`payout_address_changes`** (новая, история и ожидающие смены): `id`, `merchant_id`, `family`, `old_address`, `new_address`, `status` (`awaiting_code` | `pending` | `applied` | `cancelled`), `code_hash`, `cancel_token_hash`, `activates_at`, `created_at`. Не больше одной смены в статусе `awaiting_code`/`pending` на мерчанта (partial unique index).
- **`api_keys`**: добавить `name` (опциональная подпись, «prod backend»).
- В Redis (не в Postgres): сессии, токены подтверждения email и сброса пароля, Google `state` + PKCE verifier. Все с TTL.

## API

Два способа аутентификации:
- **Дашборд** (`/auth/*`, `/dashboard/*`) — cookie сессии `repay_sid` (httpOnly, Secure, SameSite=Lax). Изменяющие запросы требуют заголовок `X-CSRF-Token` (double submit).
- **Публичный API** (`/v1/*`) — `Authorization: Bearer sk_live_…` / `sk_test_…`.

Формат ошибок везде: `{"error": {"code": "invalid_credentials", "message": "..."}}`.

### Аутентификация — `/auth`

| Метод | Путь | Тело / параметры | Ответ |
|---|---|---|---|
| POST | `/auth/register` | `{email, password, name}` | 201 + cookie. Создаёт user + merchant, шлёт письмо подтверждения. 409 `email_taken` |
| POST | `/auth/verify-email` | `{token}` | 204 |
| POST | `/auth/verify-email/resend` | — (сессия) | 204, не чаще 1 раза в минуту |
| POST | `/auth/login` | `{email, password}` | 204 + cookie. 401 `invalid_credentials` (одинаково для «нет юзера» и «неверный пароль») |
| POST | `/auth/logout` | — | 204, сессия удаляется |
| POST | `/auth/password/forgot` | `{email}` | всегда 204 (не раскрываем наличие email) |
| POST | `/auth/password/reset` | `{token, password}` | 204, **все сессии пользователя отзываются** |
| GET | `/auth/google` | `?link=1` — привязать к текущему аккаунту | 302 на Google (state + PKCE) |
| GET | `/auth/google/callback` | `code`, `state` | 302 в дашборд + cookie |
| POST | `/auth/telegram` | `{id, first_name, last_name?, username?, photo_url?, auth_date, hash}` от Login Widget; `?link=1` — привязать | 204 + cookie. 401 `invalid_telegram_auth` |

Проверка Telegram: `secret = SHA256(bot_token)`, `hash == HMAC_SHA256(secret, data_check_string)` (поля кроме `hash`, отсортированы, `key=value` через `\n`), сравнение за константное время; `auth_date` не старше 10 минут (защита от повторного использования). Нужен бот (BotFather → `/setdomain` на домен дашборда); `TELEGRAM_BOT_TOKEN` в env.

Правила входа через провайдера (Google и Telegram):
1. Есть `oauth_accounts` с этим `provider_user_id` → вход.
2. Иначе, если `link=1` и есть сессия → привязать к текущему пользователю.
3. Иначе (только Google): email у Google подтверждён и есть пользователь с этим email → привязать и войти. Неподтверждённый email → 409 `email_exists_login_first` (защита от захвата аккаунта).
4. Иначе → создать user + merchant (имя от провайдера) + запись в `oauth_accounts`. Google: email сразу подтверждён. Telegram: user без email.

Безопасность: пароли — argon2id, минимум 10 символов; rate limit на `/auth/login`, `/auth/register`, `/auth/password/*` по IP и по email; ротация id сессии при входе; срок сессии 30 дней скользящий.

### Аккаунт — `/dashboard/me`

| Метод | Путь | Тело | Ответ |
|---|---|---|---|
| GET | `/dashboard/me` | — | `{user: {id, email \| null, emailVerified, hasPassword}, merchant: {id, name, feeBps}, providers: [{provider: "telegram", username}]}` |
| PATCH | `/dashboard/me` | `{name}` | 200 |
| PUT | `/dashboard/me/email` | `{email}` | 202, шлёт письмо подтверждения. Только если email ещё не подтверждён (пользователь из Telegram). 409 `email_taken` |
| PUT | `/dashboard/me/password` | `{currentPassword?, newPassword}` | 204. `currentPassword` не нужен, если пароля ещё нет. Пароль можно задать только при наличии email. Отзывает остальные сессии |
| DELETE | `/dashboard/me/providers/:provider` | — | 204. 409 `last_login_method`, если это единственный способ входа |

### API-ключи — `/dashboard/api-keys`

| Метод | Путь | Тело | Ответ |
|---|---|---|---|
| GET | `/dashboard/api-keys` | `?mode=test\|live` | `[{id, name, prefix, mode, createdAt, lastUsedAt}]` (отозванные не показываем) |
| POST | `/dashboard/api-keys` | `{mode, name?}` | 201 `{id, key, prefix, mode, name}` — **`key` показывается один раз** |
| DELETE | `/dashboard/api-keys/:id` | — | 204, ставит `revoked_at` |

- Формат: `sk_live_` / `sk_test_` + 32 случайных байта в base62. `prefix` = первые 12 символов (для отображения). В БД — только sha256 (у ключа высокая энтропия, соль не нужна).
- `live`-ключ можно создать только с подтверждённым email (иначе 403 `email_required`); `test`-ключи — сразу, в том числе пользователю из Telegram без email. Лимит: 10 активных ключей на режим.
- `ApiKeyGuard` для `/v1/*`: sha256 → поиск → не отозван → в запрос кладутся `merchant` и `mode`. `last_used_at` обновляется не чаще раза в минуту. Ошибка → 401 `invalid_api_key`.
- `test` → тестнеты, `live` → мейннеты.

### Payout-адреса — `/dashboard/payout-addresses`

`:family` = `evm` | `tron`. Каждый адрес меняется независимо, по одной активной смене на `family`.

| Метод | Путь | Тело | Ответ |
|---|---|---|---|
| GET | `/dashboard/payout-addresses` | — | `{evm: {address \| null, pendingChange \| null}, tron: {...}}`, где `pendingChange = {id, newAddress, status, activatesAt}` |
| PUT | `/dashboard/payout-addresses/:family` | `{address}` | Адреса ещё нет → 200, применяется сразу (средств под угрозой нет). Адрес есть → 202, создаётся смена `awaiting_code`, на email уходит 6-значный код |
| POST | `/dashboard/payout-addresses/:family/confirm` | `{code}` | 200, смена → `pending`, `activatesAt = now + 24h`, письмо со ссылкой отмены |
| DELETE | `/dashboard/payout-addresses/:family/pending` | — | 204, смена → `cancelled` |
| POST | `/payout-address/cancel` | `{token}` (из письма, без сессии) | 204, смена → `cancelled` |

- Требуется подтверждённый email (иначе 403 `email_required`).
- Валидация: формат по `family` (EVM: 0x + 40 hex, хранится в lowercase, как требует `evmAddressCheck`; TRON: base58check с префиксом `T`), не нулевой адрес, не адреса наших контрактов и treasury.
- Код: 5 попыток, срок 15 минут. Повторный PUT при активной смене → 409 `change_in_progress` (сначала отменить).
- Применение `pending` → `applied` по наступлении `activates_at` (cron воркера или при чтении — решает исполнитель), после применения — письмо «адрес изменён».
- Инвойсы и подписки фиксируют payee в момент создания; смена адреса на них не влияет.

### Влияние на публичный API

- `POST /v1/invoices`, `POST /v1/payment-links`, `POST /v1/checkout-sessions` без EVM payout-адреса → 409 `payout_address_required`. Без TRON-адреса инвойс создаётся, но TRON в checkout не показывается.

## Остаётся исполнителю

Отправка писем (провайдер, шаблоны), выбор библиотек (passport-стратегии, argon2, CSRF), cron или ленивое применение смены адреса, точные значения rate limit.
