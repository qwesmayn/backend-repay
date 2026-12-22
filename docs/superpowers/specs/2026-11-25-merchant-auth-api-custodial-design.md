# Merchant API (кастодиальный план): авторизация, 2FA, API-ключи, адресная книга вывода

Дата: 2026-11-25. Вариант для `docs/CUSTODIAL_PLAN.md`; для non-custodial плана — `2026-11-24-merchant-auth-api-design.md`.

## Зачем и что решено

Мерчант входит в дашборд обычным способом (email + пароль, Google или Telegram), выпускает API-ключи проекта для своего бэкенда и ведёт адресную книгу, на которую выводит деньги с баланса.

| Решение | Почему |
|---|---|
| Email + пароль, Google, Telegram вместо SIWE | Решение владельца продукта: привычный вход, кошелёк не нужен для логина. Telegram — потому что основная аудитория (TG-боты и каналы) там |
| Google — OAuth 2.0 / OIDC (authorization code + PKCE) | Даёт подтверждённый email → автопривязка к существующему аккаунту |
| Telegram — Login Widget (подпись HMAC-SHA256 от бота), не OAuth | Так устроен вход через Telegram. **Email не даёт** → по email не привязываем, у такого пользователя email может отсутствовать |
| **Email обязателен для live-ключей и адресной книги** *(предложение)* | Коды подтверждения новых адресов вывода приходят на email. Telegram-пользователь сначала добавляет и подтверждает email. Альтернатива — слать коды через Telegram-бота (см. «Открытый вопрос») |
| Сессии в Redis + httpOnly cookie, не JWT | Сессию можно отозвать сразу (logout, смена пароля, взлом) |
| Один пользователь = один мерчант | Команды и роли — v1.1 |
| **2FA (TOTP) обязательна для выводов** | Кастодиальная модель: деньги на балансе у нас, вывод — главная цель атаки |
| Адресная книга вывода: адрес на сеть, новый адрес — email-код + 2FA + задержка 24 ч + отмена по ссылке | Взлом аккаунта не должен давать мгновенный вывод на адрес атакующего |
| API-ключи принадлежат проекту, live — только у одобренного проекта | Проект — единица модерации и учёта (MVP_PLAN 3.1) |

Не делаем в MVP: команды и роли, смена уже подтверждённого email, GitHub и другие провайдеры, выводы через публичный API.

**Открытый вопрос:** коды подтверждения (новые адреса вывода) — только на email (как сейчас в документе) или пользователям, вошедшим через Telegram, слать их сообщением от бота? Второе удобнее для СНГ-аудитории, но это ещё один канал доставки и бот, которому пользователь должен разрешить писать.

## Изменения схемы БД

- **`users`** (новая): `id`, `email` (nullable — вход только через Telegram; unique, lowercase), `password_hash` (nullable — вход только через провайдера), `email_verified_at`, `totp_secret_enc`, `totp_enabled_at`, `created_at`.
- **`oauth_accounts`** (новая, внешние способы входа): `id`, `user_id`, `provider` (`google` | `telegram`), `provider_user_id` (Google `sub` / Telegram `id`), `email` (nullable), `username` (nullable, Telegram), `created_at`. UNIQUE (`provider`, `provider_user_id`), UNIQUE (`user_id`, `provider`).
- **`merchants`**: убрать `wallet_address` и `fee_bps` (комиссия — у проекта), добавить `user_id` (unique, FK → users), `onboarding_tier`.
- **`payout_addresses`** → заменяется на **`withdrawal_addresses`**: `id`, `merchant_id`, `network`, `address`, `label`, `status` (`awaiting_code` | `pending` | `active` | `cancelled` | `removed`), `code_hash`, `cancel_token_hash`, `activates_at`, `created_at`. UNIQUE (`merchant_id`, `network`, `address`) среди не удалённых.
- **`api_keys`**: `merchant_id` заменить на `project_id`, добавить `name` (опциональная подпись, «prod backend»).
- В Redis (не в Postgres): сессии, токены подтверждения email и сброса пароля, Google `state` + PKCE verifier. Все с TTL.

## API

Два способа аутентификации:
- **Дашборд** (`/auth/*`, `/dashboard/*`) — cookie сессии `repay_sid` (httpOnly, Secure, SameSite=Lax). Изменяющие запросы (всё, кроме GET/HEAD/OPTIONS) требуют заголовок `X-CSRF-Token`, иначе 403.
  - CSRF — **synchronizer token**: свой случайный токен у каждой сессии, хранится в сессии на сервере, сравнивается за константное время. Фронт получает его в ответе на вход/регистрацию и из `GET /auth/session` (после перезагрузки страницы или редиректа от Google). Не double submit cookie: дашборд и админка — отдельные фронты на поддоменах (`app.`, `admin.`), а cookie, поставленную `api.`, их JavaScript прочитать не может.
  - Фронты, которым можно ходить в API с cookie, перечислены в `CORS_ORIGINS`.
- **Публичный API** (`/v1/*`) — `Authorization: Bearer sk_live_…` / `sk_test_…`.

Формат ошибок везде: `{"error": {"code": "invalid_credentials", "message": "..."}}`.

### Аутентификация — `/auth`

| Метод | Путь | Тело / параметры | Ответ |
|---|---|---|---|
| POST | `/auth/register` | `{email, password, name}` | 201 + cookie + `{csrfToken}`. Создаёт user + merchant, шлёт письмо подтверждения. 409 `email_taken` |
| POST | `/auth/verify-email` | `{token}` | 204 |
| POST | `/auth/verify-email/resend` | — (сессия) | 204, не чаще 1 раза в минуту |
| POST | `/auth/login` | `{email, password}` | 200 + cookie + `{csrfToken}`. 401 `invalid_credentials` (одинаково для «нет юзера» и «неверный пароль») |
| POST | `/auth/logout` | — | 204, сессия удаляется |
| GET | `/auth/session` | — (сессия) | `{user: {id, email \| null, emailVerified}, csrfToken}`. 401 без сессии. Лёгкая проверка «кто вошёл» для фронта; полный профиль — `GET /dashboard/me` |
| POST | `/auth/password/forgot` | `{email}` | всегда 204 (не раскрываем наличие email) |
| POST | `/auth/password/reset` | `{token, password}` | 204, **все сессии пользователя отзываются** |
| GET | `/auth/google` | `?link=1` — привязать к текущему аккаунту | 302 на Google (state + PKCE) |
| GET | `/auth/google/callback` | `code`, `state` | 302 в дашборд + cookie |
| POST | `/auth/telegram` | `{id, first_name, last_name?, username?, photo_url?, auth_date, hash}` от Login Widget; `?link=1` — привязать | 200 + cookie + `{csrfToken}`. 401 `invalid_telegram_auth` |

Проверка Telegram: `secret = SHA256(bot_token)`, `hash == HMAC_SHA256(secret, data_check_string)` (поля кроме `hash`, отсортированы, `key=value` через `\n`), сравнение за константное время; `auth_date` не старше 10 минут (защита от повторного использования). Нужен бот (BotFather → `/setdomain` на домен дашборда); `TELEGRAM_BOT_TOKEN` в env.

Правила входа через провайдера (Google и Telegram):
1. Есть `oauth_accounts` с этим `provider_user_id` → вход.
2. Иначе, если `link=1` и есть сессия → привязать к текущему пользователю.
3. Иначе (только Google): email у Google подтверждён и есть пользователь с этим email → привязать и войти. Неподтверждённый email → 409 `email_exists_login_first` (защита от захвата аккаунта).
4. Иначе → создать user + merchant (имя от провайдера) + запись в `oauth_accounts`. Google: email сразу подтверждён. Telegram: user без email.

Безопасность: пароли — argon2id, от 12 до 128 символов; rate limit на `/auth/login`, `/auth/register`, `/auth/password/*` по IP и по email; ротация id сессии при входе; срок сессии 30 дней скользящий.

### Аккаунт — `/dashboard/me`

| Метод | Путь | Тело | Ответ |
|---|---|---|---|
| GET | `/dashboard/me` | — | `{user: {id, email \| null, emailVerified, hasPassword, twoFactorEnabled}, merchant: {id, name, onboardingTier}, providers: [{provider: "telegram", username}]}` |
| PATCH | `/dashboard/me` | `{name}` | 200 |
| PUT | `/dashboard/me/email` | `{email}` | 202, шлёт письмо подтверждения. Только если email ещё не подтверждён (пользователь из Telegram). 409 `email_taken` |
| PUT | `/dashboard/me/password` | `{currentPassword?, newPassword}` | 204. `currentPassword` не нужен, если пароля ещё нет. Пароль можно задать только при наличии email. Отзывает остальные сессии |
| DELETE | `/dashboard/me/providers/:provider` | — | 204. 409 `last_login_method`, если это единственный способ входа |

### API-ключи проекта — `/dashboard/projects/:projectId/api-keys`

| Метод | Путь | Тело | Ответ |
|---|---|---|---|
| GET | `/dashboard/projects/:projectId/api-keys` | `?mode=test\|live` | `[{id, name, prefix, mode, createdAt, lastUsedAt}]` (отозванные не показываем) |
| POST | `/dashboard/projects/:projectId/api-keys` | `{mode, name?}` | 201 `{id, key, prefix, mode, name}` — **`key` показывается один раз** |
| DELETE | `/dashboard/projects/:projectId/api-keys/:id` | — | 204, ставит `revoked_at` |

- Формат: `sk_live_` / `sk_test_` + 32 случайных байта в base62. `prefix` = первые 12 символов (для отображения). В БД — только sha256 (у ключа высокая энтропия, соль не нужна).
- `live`-ключ можно создать только у проекта в статусе `approved` (иначе 403 `project_not_approved`) и с подтверждённым email (иначе 403 `email_required`); `test`-ключи — сразу, в том числе пользователю из Telegram без email. Лимит: 10 активных ключей на режим.
- `ApiKeyGuard` для `/v1/*`: sha256 → поиск → не отозван → в запрос кладутся `project`, `merchant` и `mode`; проект в статусе `suspended` → 403 `project_suspended`. `last_used_at` обновляется не чаще раза в минуту. Ошибка → 401 `invalid_api_key`.
- `test` → тестнеты, `live` → мейннеты.

### 2FA (TOTP) — `/dashboard/me/2fa`

Обязательна для выводов и изменения адресной книги (кастодиальная модель: баланс — главная цель атаки).

| Метод | Путь | Тело | Ответ |
|---|---|---|---|
| POST | `/dashboard/me/2fa/setup` | — | `{otpauthUrl, secret}` (секрет хранится зашифрованным, ещё не активен) |
| POST | `/dashboard/me/2fa/confirm` | `{code}` | 200 `{recoveryCodes}` — показываются один раз |
| POST | `/dashboard/me/2fa/disable` | `{code}` | 204, выводы блокируются на 24 ч |

### Адресная книга вывода — `/dashboard/withdrawal-addresses`

Деньги мерчанта хранятся на балансе проекта; выводить можно только на адреса из книги.

| Метод | Путь | Тело | Ответ |
|---|---|---|---|
| GET | `/dashboard/withdrawal-addresses` | — | `[{id, network, address, label, status, activatesAt}]` |
| POST | `/dashboard/withdrawal-addresses` | `{network, address, label?, totpCode}` | 202, статус `awaiting_code`, на email уходит 6-значный код |
| POST | `/dashboard/withdrawal-addresses/:id/confirm` | `{code}` | 200, статус `pending`, `activatesAt = now + 24h`, письмо со ссылкой отмены |
| DELETE | `/dashboard/withdrawal-addresses/:id` | — | 204 (удаление или отмена ожидающего) |
| POST | `/withdrawal-addresses/cancel` | `{token}` (из письма, без сессии) | 204, статус `cancelled` |

- Требуются подтверждённый email и включённая 2FA (иначе 403 `email_required` / `2fa_required`).
- Валидация формата по сети (EVM: 0x + 40 hex; TRON: base58check `T…`; BTC/LTC/DOGE: bech32 / legacy соответствующей сети), не наши собственные адреса (депозитные адреса пула). Проверка адреса по локальной базе санкционных адресов при добавлении (своей KYT нет — см. `2026-11-26-custodial-exchange-model-design.md`).
- Код: 5 попыток, срок 15 минут. По наступлении `activates_at` → `active` (cron воркера или при чтении — решает исполнитель), письмо «адрес добавлен».
- Первый вывод на новый адрес — ручное одобрение оператором.

### Влияние на публичный API

- Выводы через публичный API в MVP не делаются (только дашборд с 2FA). Массовые выплаты по API — v1.1.

## Остаётся исполнителю

Отправка писем (провайдер, шаблоны), cron или ленивая активация адресов вывода, точные значения rate limit.

Уже выбрано: argon2id — пакет `argon2`; сессии и CSRF — свой `SessionStore` поверх ioredis и `SessionGuard` (без passport); cookie — `cookie-parser`.
