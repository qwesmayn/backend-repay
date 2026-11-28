import { Module } from '@nestjs/common';

/**
 * Sanctions — локальная база санкционных адресов; проверка отправителя депозита
 * (совпадение → карантин, `on_hold`) и адресов вывода.
 * Таблицы: sanctions_addresses.
 */
@Module({})
export class SanctionsModule {}
