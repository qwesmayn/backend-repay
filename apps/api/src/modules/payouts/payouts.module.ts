import { Module } from '@nestjs/common';
import { LedgerModule } from '../ledger/ledger.module.js';
import { MerchantsModule } from '../merchants/merchants.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { ProvidersModule } from '../providers/providers.module.js';
import { SanctionsModule } from '../sanctions/sanctions.module.js';
import { WebhooksModule } from '../webhooks/webhooks.module.js';

/**
 * Payouts — выводы мерчантам с мастера: ручные (2FA) и авто по порогу/расписанию.
 * Адрес только из адресной книги; холд → лимиты → выбор мастера → withdraw →
 * опрос статуса → проводка. Крупные и первые на новый адрес — ручное одобрение.
 * Таблицы: payouts.
 */
@Module({
  imports: [
    ProvidersModule,
    LedgerModule,
    MerchantsModule,
    ProjectsModule,
    SanctionsModule,
    WebhooksModule,
  ],
})
export class PayoutsModule {}
