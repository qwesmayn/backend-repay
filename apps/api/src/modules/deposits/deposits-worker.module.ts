import { Module } from '@nestjs/common';
import { DepositsModule } from './deposits.module.js';

/**
 * Роль воркера `deposit-watcher`: опрос истории депозитов по всем аккаунтам бирж
 * (и/или обработка provider_events), запись в deposits (UNIQUE по tx), зачисление.
 */
@Module({ imports: [DepositsModule] })
export class DepositsWorkerModule {}
