import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import bybitConfig from '../../config/bybit.config.js';
import { BYBIT_CLIENT, createBybitClient } from './bybit.client.js';
import { LedgerModule } from '../ledger/ledger.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { ProvidersModule } from '../providers/providers.module.js';
import { RatesModule } from '../rates/rates.module.js';
import { WebhooksModule } from '../webhooks/webhooks.module.js';

/**
 * Exchange — конвертации мерчантов: котировка со спредом (~30 с) → холд →
 * рыночный ордер на мастере → проводка по факту; разница с котировкой — доход/расход.
 * Таблицы: conversions.
 */
@Module({
  imports: [
    ConfigModule.forFeature(bybitConfig),
    ProvidersModule,
    RatesModule,
    LedgerModule,
    ProjectsModule,
    WebhooksModule,
  ],
  providers: [
    {
      provide: BYBIT_CLIENT,
      inject: [bybitConfig.KEY],
      useFactory: createBybitClient,
    },
  ],
  exports: [BYBIT_CLIENT],
})
export class ExchangeModule {}
