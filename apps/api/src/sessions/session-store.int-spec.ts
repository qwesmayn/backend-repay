import { randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';
import '../../test/test-db.js'; // подхватывает .env (REDIS_PORT) локально
import { createTestRedis } from '../../test/test-redis.js';
import { SessionStore } from './session-store.js';

describe('SessionStore (integration, real Redis)', () => {
  let redis: Redis;
  let cleanup: () => Promise<void>;
  let store: SessionStore;

  const TTL = 1000;
  const meta = { ip: '203.0.113.7', userAgent: 'vitest' };

  beforeAll(() => {
    ({ redis, cleanup } = createTestRedis());
    store = new SessionStore(redis, { namespace: 'merchant', ttlSeconds: TTL });
  });

  afterAll(async () => {
    await cleanup();
  });

  it('creates a session that can be found by its token', async () => {
    const userId = randomUUID();
    const { token, session } = await store.create(userId, meta);

    const found = await store.findByToken(token);
    expect(found).toEqual(session);
    expect(found).toMatchObject({ userId, ip: meta.ip, userAgent: meta.userAgent });
    expect(found!.csrfToken).toHaveLength(43); // 32 байта в base64url
  });

  it('stores only a hash of the token: Redis contents do not reveal it', async () => {
    const { token, session } = await store.create(randomUUID(), meta);

    expect(session.id).not.toBe(token);
    expect(await redis.exists(`sess:merchant:${session.id}`)).toBe(1);
    expect(await redis.exists(`sess:merchant:${token}`)).toBe(0);
  });

  it('unknown token → null', async () => {
    expect(await store.findByToken('does-not-exist')).toBeNull();
  });

  it('is sliding: each lookup resets the TTL', async () => {
    const { token, session } = await store.create(randomUUID(), meta);
    await redis.expire(`sess:merchant:${session.id}`, 5); // будто сессия почти истекла

    await store.findByToken(token);
    expect(await redis.ttl(`sess:merchant:${session.id}`)).toBeGreaterThan(TTL - 5);
  });

  // Регрессия: список сессий пользователя продлевался только при входе. Активная сессия
  // переживала его, и destroyAllForUser (сброс пароля) её не находил.
  it('lookup extends the user session list too, so destroyAllForUser still finds a long-lived session', async () => {
    const userId = randomUUID();
    const { token } = await store.create(userId, meta);
    await redis.pexpire(`sess-user:merchant:${userId}`, 50); // список вот-вот истечёт

    await store.findByToken(token);
    expect(await redis.ttl(`sess-user:merchant:${userId}`)).toBeGreaterThan(TTL - 5);

    await new Promise((resolve) => setTimeout(resolve, 100)); // старый TTL списка прошёл бы
    await store.destroyAllForUser(userId);
    expect(await store.findByToken(token)).toBeNull();
  });

  it('destroy() removes the session', async () => {
    const { token, session } = await store.create(randomUUID(), meta);
    await store.destroy(session);
    expect(await store.findByToken(token)).toBeNull();
  });

  it('destroyAllForUser() removes every session of the user except the given one', async () => {
    const userId = randomUUID();
    const a = await store.create(userId, meta);
    const b = await store.create(userId, meta);
    const keep = await store.create(userId, meta);
    const otherUser = await store.create(randomUUID(), meta);

    await store.destroyAllForUser(userId, keep.session.id);

    expect(await store.findByToken(a.token)).toBeNull();
    expect(await store.findByToken(b.token)).toBeNull();
    expect(await store.findByToken(keep.token)).not.toBeNull();
    expect(await store.findByToken(otherUser.token)).not.toBeNull();
  });

  it('namespaces are isolated: an admin store does not accept a merchant token', async () => {
    const admin = new SessionStore(redis, { namespace: 'admin', ttlSeconds: TTL });
    const { token } = await store.create(randomUUID(), meta);
    expect(await admin.findByToken(token)).toBeNull();
  });
});
