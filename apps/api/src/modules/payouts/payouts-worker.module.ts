import { Module } from '@nestjs/common';
import { PayoutsModule } from './payouts.module.js';

/**
 * Роль воркера `payouts`: исполнение одобренных выводов через очередь мастера
 * `provider-<accountId>`, опрос статуса вывода, автовывод по порогу/расписанию.
 */
@Module({ imports: [PayoutsModule] })
export class PayoutsWorkerModule {}
