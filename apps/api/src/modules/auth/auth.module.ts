import { Module } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { REDIS } from '../../redis/redis.module.js';
import { SessionStore } from '../../sessions/session-store.js';
import { MerchantsModule } from '../merchants/merchants.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { MERCHANT_SESSION_TTL_SECONDS, MERCHANT_SESSIONS } from './merchant-sessions.js';
import { SessionGuard } from './session.guard.js';

@Module({
  imports: [MerchantsModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    SessionGuard,
    {
      provide: MERCHANT_SESSIONS,
      inject: [REDIS],
      useFactory: (redis: Redis) =>
        new SessionStore(redis, {
          namespace: 'merchant',
          ttlSeconds: MERCHANT_SESSION_TTL_SECONDS,
        }),
    },
  ],
  exports: [SessionGuard, MERCHANT_SESSIONS],
})
export class AuthModule {}
