import { Module } from '@nestjs/common';
import { ReconciliationModule } from './reconciliation.module.js';

/**
 * Роль воркера `reconciliation`: ежедневный прогон сверки по всем аккаунтам и активам,
 * запись reconciliation_runs, алерт и стоп автовыводов при расхождении.
 */
@Module({ imports: [ReconciliationModule] })
export class ReconciliationWorkerModule {}
