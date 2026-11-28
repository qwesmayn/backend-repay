import { Module } from '@nestjs/common';
import { LedgerModule } from '../ledger/ledger.module.js';
import { ProvidersModule } from '../providers/providers.module.js';

/**
 * Transfers — внутренние переводы субаккаунт → мастер после зачисления
 * и ребаланс мастер → мастер на одной бирже; проводки custody.
 * Таблицы: internal_transfers.
 */
@Module({ imports: [ProvidersModule, LedgerModule] })
export class TransfersModule {}
