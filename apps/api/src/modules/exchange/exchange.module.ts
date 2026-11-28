import { Module } from '@nestjs/common';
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
  imports: [ProvidersModule, RatesModule, LedgerModule, ProjectsModule, WebhooksModule],
})
export class ExchangeModule {}
