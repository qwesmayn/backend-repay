import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import bybitConfig from '../../config/bybit.config.js';
import { BYBIT_CLIENT, createBybitClient } from './bybit/bybit.client.js';

/**
 * Providers — реестр бирж, мастер- и субаккаунтов, поддерживаемых сетей/монет.
 * Адаптеры бирж за интерфейсом `ExchangeProvider` (`sandbox` + реальные), API-ключи бирж
 * зашифрованы (envelope encryption, ключ вне БД).
 *
 * Изменяющие вызовы бирж (переводы, ордера, выводы) — только через очередь
 * `provider-<accountId>` с concurrency = 1 и idempotency key.
 * Таблицы: providers, provider_accounts, provider_networks, provider_events.
 */
@Module({
  imports: [ConfigModule.forFeature(bybitConfig)],
  providers: [
    {
      provide: BYBIT_CLIENT,
      inject: [bybitConfig.KEY],
      useFactory: createBybitClient,
    },
  ],
  exports: [BYBIT_CLIENT],
})
export class ProvidersModule {}
