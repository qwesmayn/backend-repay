import { registerAs } from '@nestjs/config';
import { loadEnv } from './env.validation.js';

/** Ключи мастеров Bybit — не здесь, а в provider_accounts (см. cli/provision-accounts). */
export default registerAs('bybit', () => {
  const env = loadEnv();
  return { testnet: env.BYBIT_TESTNET };
});
