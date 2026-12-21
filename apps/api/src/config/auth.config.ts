import { registerAs } from '@nestjs/config';
import { loadEnv } from './env.validation.js';

export default registerAs('auth', () => {
  const env = loadEnv();
  return {
    session: {
      cookieSecure: env.SESSION_COOKIE_SECURE,
    },
  };
});
