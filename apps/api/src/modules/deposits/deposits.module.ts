import { Module } from '@nestjs/common';
import { InvoicesModule } from '../invoices/invoices.module.js';
import { LedgerModule } from '../ledger/ledger.module.js';
import { PoolModule } from '../pool/pool.module.js';
import { ProvidersModule } from '../providers/providers.module.js';
import { SanctionsModule } from '../sanctions/sanctions.module.js';
import { WebhooksModule } from '../webhooks/webhooks.module.js';

/**
 * Deposits — депозиты от бирж (вебхук/опрос), привязка к закреплению по адресу и времени,
 * санкционная проверка отправителя, зачисление в ledger с комиссией проекта.
 * Без закрепления → «нераспознанные».
 * Таблицы: deposits.
 */
@Module({
  imports: [
    ProvidersModule,
    PoolModule,
    InvoicesModule,
    LedgerModule,
    SanctionsModule,
    WebhooksModule,
  ],
})
export class DepositsModule {}
