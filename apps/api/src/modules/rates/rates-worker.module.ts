import { Module } from '@nestjs/common';
import { RatesModule } from './rates.module.js';

/**
 * Роль воркера `rates`: периодическое обновление курсов с бирж и резервного источника.
 */
@Module({ imports: [RatesModule] })
export class RatesWorkerModule {}
