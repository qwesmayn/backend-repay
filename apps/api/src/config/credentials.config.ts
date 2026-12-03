import { registerAs } from '@nestjs/config';
import { loadEnv } from './env.validation.js';

export default registerAs('credentials', () => {
  const { CREDENTIALS_KEK } = loadEnv();
  return { kek: CREDENTIALS_KEK ? Buffer.from(CREDENTIALS_KEK, 'base64') : undefined };
});
