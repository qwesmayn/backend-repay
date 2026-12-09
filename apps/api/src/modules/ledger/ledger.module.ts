import { Module } from '@nestjs/common';
import { LedgerService } from './ledger.service.js';

/**
 * Ledger — двойная запись: счета (custody по аккаунту биржи, available/hold по проекту,
 * revenue, exchange_fees, quarantine, unrecognized), проводки, балансы, холды.
 *
 * Проводки append-only, сумма по tx_id и активу = 0, идемпотентность по (type, ref_type, ref_id).
 * Таблицы: ledger_accounts, ledger_transactions, ledger_entries.
 */
@Module({
  providers: [LedgerService],
  exports: [LedgerService],
})
export class LedgerModule {}
