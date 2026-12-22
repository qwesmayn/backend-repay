import type { ConfigType } from '@nestjs/config';
import type { Redis } from 'ioredis';
import type redisConfig from '../config/redis.config.js';
import { RedisClientStartupCheck } from './redis.module.js';

const config = {
  host: 'redis.local',
  port: 6380,
  password: 'secret',
} satisfies ConfigType<typeof redisConfig>;

function checkWith(ping: ReturnType<typeof vi.fn>, timeoutMs?: number): RedisClientStartupCheck {
  const check = new RedisClientStartupCheck({ ping } as unknown as Redis, config);
  if (timeoutMs !== undefined) {
    check.timeoutMs = timeoutMs;
  }
  return check;
}

describe('RedisClientStartupCheck', () => {
  it('passes when Redis answers PING', async () => {
    const ping = vi.fn().mockResolvedValue('PONG');
    await expect(checkWith(ping).onApplicationBootstrap()).resolves.toBeUndefined();
    expect(ping).toHaveBeenCalledOnce();
  });

  it('fails fast with host and port in the message, without the password', async () => {
    const cause = new Error('connect ECONNREFUSED');
    const ping = vi.fn().mockRejectedValue(cause);
    const error = await checkWith(ping)
      .onApplicationBootstrap()
      .catch((e: unknown) => e as Error);

    expect(error).toBeInstanceOf(Error);
    expect(error?.message).toBe('Redis is unreachable at redis.local:6380: connect ECONNREFUSED');
    expect(error?.cause).toBe(cause);
    expect(error?.message).not.toContain('secret');
  });

  it('does not hang when Redis never answers (e.g. host silently drops packets)', async () => {
    const ping = vi.fn().mockReturnValue(new Promise(() => undefined));
    const error = await checkWith(ping, 20)
      .onApplicationBootstrap()
      .catch((e: unknown) => e as Error);

    expect(error?.message).toBe('Redis is unreachable at redis.local:6380: no answer within 20 ms');
  });
});
