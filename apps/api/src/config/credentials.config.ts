import { registerAs } from '@nestjs/config';
import { loadEnv } from './env.validation.js';

export default registerAs('credentials', () => {
  const env = loadEnv();
  return { kek: env.CREDENTIALS_KEK };
});
