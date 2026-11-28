import { Module } from '@nestjs/common';

/**
 * Providers — реестр бирж, мастер- и субаккаунтов, поддерживаемых сетей/монет.
 * Адаптеры бирж за интерфейсом `ExchangeProvider` (`sandbox` + реальные), API-ключи бирж
 * зашифрованы (envelope encryption, ключ вне БД).
 *
 * Изменяющие вызовы бирж (переводы, ордера, выводы) — только через очередь
 * `provider-<accountId>` с concurrency = 1 и idempotency key.
 * Таблицы: providers, provider_accounts, provider_networks, provider_events.
 */
@Module({})
export class ProvidersModule {}
