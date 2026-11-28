import { Module } from '@nestjs/common';
import { PoolModule } from '../pool/pool.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { RatesModule } from '../rates/rates.module.js';
import { WebhooksModule } from '../webhooks/webhooks.module.js';

/**
 * Invoices — счета, платёжные ссылки, котировки, статусы; API v1 и checkout.
 *
 * Статусы: pending → awaiting_payment → confirming → paid | underpaid | overpaid;
 * expired → paid_late; canceled; confirming → on_hold → paid | rejected.
 * Таблицы: invoices, invoice_quotes, payment_links.
 */
@Module({ imports: [ProjectsModule, PoolModule, RatesModule, WebhooksModule] })
export class InvoicesModule {}
