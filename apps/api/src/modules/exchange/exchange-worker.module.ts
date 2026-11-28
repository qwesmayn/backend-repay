import { Module } from '@nestjs/common';
import { ExchangeModule } from './exchange.module.js';

/**
 * Роль воркера `exchange`: исполнение конвертаций (ордер на мастере через очередь
 * `provider-<accountId>`), опрос ордера, проводка по фактическому курсу; автоконвертация.
 */
@Module({ imports: [ExchangeModule] })
export class ExchangeWorkerModule {}
