import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import bybitConfig from '../../config/bybit.config.js';
import credentialsConfig from '../../config/credentials.config.js';
import { ProviderAccountsService } from './accounts/provider-accounts.service.js';
import { BybitAccountsService } from './bybit/bybit-accounts.service.js';
import { CredentialsCipher } from './credentials/credentials-cipher.js';

/**
 * Providers — реестр бирж, мастер- и субаккаунтов, поддерживаемых сетей/монет.
 * Адаптеры бирж за интерфейсом `ExchangeProvider` (`sandbox` + реальные), API-ключи бирж
 * зашифрованы (envelope encryption, ключ вне БД) и лежат только в provider_accounts.
 *
 * Изменяющие вызовы бирж (переводы, ордера, выводы) — только через очередь
 * `provider-<accountId>` с concurrency = 1 и idempotency key.
 * Таблицы: providers, provider_accounts, provider_networks, provider_events.
 */
@Module({
  imports: [ConfigModule.forFeature(bybitConfig), ConfigModule.forFeature(credentialsConfig)],
  providers: [CredentialsCipher, ProviderAccountsService, BybitAccountsService],
  exports: [CredentialsCipher, ProviderAccountsService, BybitAccountsService],
})
export class ProvidersModule {}
