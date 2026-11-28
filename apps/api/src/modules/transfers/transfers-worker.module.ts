import { Module } from '@nestjs/common';
import { TransfersModule } from './transfers.module.js';

/**
 * Роль воркера `transfers`: ставит внутренние переводы субаккаунт → мастер в очередь
 * `provider-<accountId>`, опрашивает статус, проводит custody в ledger.
 */
@Module({ imports: [TransfersModule] })
export class TransfersWorkerModule {}
