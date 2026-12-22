import {
  Global,
  Inject,
  Injectable,
  Logger,
  Module,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { Redis } from 'ioredis';
import redisConfig from '../config/redis.config.js';

export const REDIS = Symbol('REDIS');

const STARTUP_TIMEOUT_MS = 5_000;

/**
 * Fail fast: без Redis в API не работает вход (сессии). Из-за lazyConnect клиент сам
 * не подключается при старте, поэтому проверяем PING один раз и падаем с понятной ошибкой —
 * сломанный деплой (неверный порт/пароль) виден сразу, а не по жалобам «не могу войти».
 */
@Injectable()
export class RedisClientStartupCheck implements OnApplicationBootstrap {
  /** Открыто для тестов, чтобы не ждать 5 секунд. */
  timeoutMs = STARTUP_TIMEOUT_MS;

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(redisConfig.KEY) private readonly config: ConfigType<typeof redisConfig>,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    // Если хост молча теряет пакеты, ioredis ждёт connectTimeout на каждую попытку — не висим.
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`no answer within ${this.timeoutMs} ms`)),
        this.timeoutMs,
      );
    });
    try {
      await Promise.race([this.redis.ping(), timeout]);
    } catch (error) {
      const { host, port } = this.config;
      throw new Error(`Redis is unreachable at ${host}:${port}: ${(error as Error).message}`, {
        cause: error,
      });
    } finally {
      clearTimeout(timer);
    }
  }
}

@Injectable()
class RedisShutdown implements OnApplicationShutdown {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async onApplicationShutdown(): Promise<void> {
    if (this.redis.status === 'ready') {
      await this.redis.quit();
    } else {
      this.redis.disconnect();
    }
  }
}

/**
 * Один клиент Redis на всё API-приложение (сессии, позже — rate limit, одноразовые токены).
 * lazyConnect: подключаемся при первой команде, а не при старте, — приложение и тесты,
 * которым Redis не нужен (health), не шумят ошибками подключения.
 */
@Global()
@Module({
  providers: [
    {
      provide: REDIS,
      inject: [redisConfig.KEY],
      useFactory: (config: ConfigType<typeof redisConfig>): Redis => {
        const logger = new Logger('Redis');
        const client = new Redis({
          host: config.host,
          port: config.port,
          password: config.password,
          lazyConnect: true,
          maxRetriesPerRequest: 2,
        });
        client.on('error', (error) => logger.error(error.message));
        return client;
      },
    },
    RedisShutdown,
    RedisClientStartupCheck,
  ],
  exports: [REDIS],
})
export class RedisModule {}
