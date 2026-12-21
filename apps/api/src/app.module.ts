import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { configModuleOptions } from './config/config.options.js';
import { DatabaseModule } from './database/database.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { DepositsModule } from './modules/deposits/deposits.module.js';
import { ExchangeModule } from './modules/exchange/exchange.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { InvoicesModule } from './modules/invoices/invoices.module.js';
import { LedgerModule } from './modules/ledger/ledger.module.js';
import { MerchantsModule } from './modules/merchants/merchants.module.js';
import { PayoutsModule } from './modules/payouts/payouts.module.js';
import { PoolModule } from './modules/pool/pool.module.js';
import { ProjectsModule } from './modules/projects/projects.module.js';
import { ProvidersModule } from './modules/providers/providers.module.js';
import { RatesModule } from './modules/rates/rates.module.js';
import { ReconciliationModule } from './modules/reconciliation/reconciliation.module.js';
import { SanctionsModule } from './modules/sanctions/sanctions.module.js';
import { TransfersModule } from './modules/transfers/transfers.module.js';
import { WebhooksModule } from './modules/webhooks/webhooks.module.js';
import { RedisModule } from './redis/redis.module.js';

@Module({
  imports: [
    ConfigModule.forRoot(configModuleOptions),
    DatabaseModule,
    RedisModule,
    HealthModule,
    // Домен (API)
    AuthModule,
    MerchantsModule,
    ProjectsModule,
    InvoicesModule,
    LedgerModule,
    WebhooksModule,
    // Домен + worker-роль
    PayoutsModule,
    ExchangeModule,
    RatesModule,
    // Инфраструктура денег
    ProvidersModule,
    PoolModule,
    TransfersModule,
    SanctionsModule,
    // Админка: карантин/нераспознанные, сверка
    DepositsModule,
    ReconciliationModule,
  ],
})
export class AppModule {}
