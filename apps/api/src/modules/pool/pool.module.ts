import { Module } from '@nestjs/common';
import { ProvidersModule } from '../providers/providers.module.js';

/**
 * Pool — пул депозитных адресов всех аккаунтов бирж. Закрепление адреса за счётом
 * на 30 мин (`SELECT … FOR UPDATE SKIP LOCKED`), снятие, остывание 30 мин,
 * выбор наименее использованного аккаунта, загрузка пула и алерты (> 70%).
 * Таблицы: deposit_addresses, address_reservations.
 */
@Module({ imports: [ProvidersModule] })
export class PoolModule {}
