import { Module } from '@nestjs/common';
import { LedgerModule } from '../ledger/ledger.module.js';
import { ProvidersModule } from '../providers/providers.module.js';

/**
 * Reconciliation — ежедневная сверка ledger custody ↔ `getBalances()` по каждому аккаунту
 * биржи; обязательства ≤ активы. Расхождение → алерт и стоп автовыводов.
 * Таблицы: reconciliation_runs.
 */
@Module({ imports: [ProvidersModule, LedgerModule] })
export class ReconciliationModule {}
