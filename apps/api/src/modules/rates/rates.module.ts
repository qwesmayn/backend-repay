import { Module } from '@nestjs/common';
import { ProvidersModule } from '../providers/providers.module.js';

/**
 * Rates — курсы (тикеры бирж + резервный источник), котировки для счетов и обмена.
 */
@Module({ imports: [ProvidersModule] })
export class RatesModule {}
