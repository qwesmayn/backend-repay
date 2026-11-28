import { type DynamicModule, Module, type Type } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { configModuleOptions } from './config/config.options.js';
import type { WorkerRole } from './config/env.validation.js';
import workerConfig from './config/worker.config.js';
import { DatabaseModule } from './database/database.module.js';
import { DepositsWorkerModule } from './modules/deposits/deposits-worker.module.js';
import { ExchangeWorkerModule } from './modules/exchange/exchange-worker.module.js';
import { PayoutsWorkerModule } from './modules/payouts/payouts-worker.module.js';
import { PoolWorkerModule } from './modules/pool/pool-worker.module.js';
import { RatesWorkerModule } from './modules/rates/rates-worker.module.js';
import { ReconciliationWorkerModule } from './modules/reconciliation/reconciliation-worker.module.js';
import { TransfersWorkerModule } from './modules/transfers/transfers-worker.module.js';
import { WebhooksWorkerModule } from './modules/webhooks/webhooks-worker.module.js';
import { QueueModule } from './queue/queue.module.js';

export const ROLE_MODULES: Record<WorkerRole, Type> = {
  'deposit-watcher': DepositsWorkerModule,
  pool: PoolWorkerModule,
  transfers: TransfersWorkerModule,
  payouts: PayoutsWorkerModule,
  exchange: ExchangeWorkerModule,
  rates: RatesWorkerModule,
  reconciliation: ReconciliationWorkerModule,
  webhooks: WebhooksWorkerModule,
};

export function roleModules(roles: readonly WorkerRole[]): Type[] {
  return roles.map((role) => ROLE_MODULES[role]);
}

/**
 * Без HTTP: воркер обрабатывает очереди и таймеры. Набор ролей задаёт WORKER_ROLES:
 * в разработке — все в одном процессе, в проде — можно разнести по контейнерам.
 */
@Module({})
export class WorkerModule {
  static async forRoot(): Promise<DynamicModule> {
    // forRoot загружает .env и валидирует окружение — только после этого роли можно читать.
    const configModule = await ConfigModule.forRoot(configModuleOptions);
    const { roles } = workerConfig();

    return {
      module: WorkerModule,
      imports: [configModule, DatabaseModule, QueueModule, ...roleModules(roles)],
    };
  }
}
