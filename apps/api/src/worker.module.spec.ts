import { WORKER_ROLES } from './config/env.validation.js';
import { DepositsWorkerModule } from './modules/deposits/deposits-worker.module.js';
import { PoolWorkerModule } from './modules/pool/pool-worker.module.js';
import { ROLE_MODULES, roleModules } from './worker.module.js';

describe('WorkerModule roles', () => {
  it('has a module for every declared role', () => {
    for (const role of WORKER_ROLES) {
      expect(ROLE_MODULES[role]).toBeDefined();
    }
  });

  it('maps only the requested roles to modules', () => {
    expect(roleModules(['deposit-watcher', 'pool'])).toEqual([
      DepositsWorkerModule,
      PoolWorkerModule,
    ]);
  });
});
