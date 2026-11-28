import { Module } from '@nestjs/common';
import { PoolModule } from './pool.module.js';

/**
 * Роль воркера `pool`: истечение закреплений и остывания адресов, пополнение пула
 * (`getDepositAddress` по новым аккаунтам/сетям), метрика загрузки и алерты.
 */
@Module({ imports: [PoolModule] })
export class PoolWorkerModule {}
