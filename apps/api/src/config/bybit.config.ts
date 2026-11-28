import { registerAs } from '@nestjs/config';
import { loadEnv } from './env.validation.js';

export default registerAs('bybit', () => {
  const env = loadEnv();
  return {
    apiKey: env.BYBIT_API_KEY,
    apiSecret: env.BYBIT_SECRET_KEY,
    testnet: env.BYBIT_TESTNET,
  };
});
