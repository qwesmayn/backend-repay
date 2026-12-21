import { createHash, randomBytes } from 'node:crypto';
import type { Redis } from 'ioredis';

export type SessionMeta = {
  ip: string | undefined;
  userAgent: string | undefined;
};

export type Session = {
  /** sha256 от токена из cookie. Сам токен нигде не хранится. */
  id: string;
  userId: string;
  csrfToken: string;
  createdAt: string;
  ip: string | null;
  userAgent: string | null;
};

type StoredSession = Omit<Session, 'id'>;

export type SessionStoreOptions = {
  /** Разделяет сессии разных типов пользователей: 'merchant', позже 'admin'. */
  namespace: string;
  /** Срок жизни. Скользящий: каждое обращение продлевает сессию на этот срок. */
  ttlSeconds: number;
};

const USER_AGENT_MAX = 256;

/**
 * Серверные сессии в Redis.
 *
 *   sess:<ns>:<sha256(token)>  → JSON StoredSession, TTL = ttlSeconds
 *   sess-user:<ns>:<userId>    → SET id сессий пользователя (для «выйти на всех устройствах»)
 *
 * В Redis лежит хеш токена, а не токен: утёкший дамп Redis не даёт войти ни в одну сессию.
 */
export class SessionStore {
  constructor(
    private readonly redis: Redis,
    private readonly options: SessionStoreOptions,
  ) {}

  get ttlSeconds(): number {
    return this.options.ttlSeconds;
  }

  /** Новая сессия. Возвращает токен для cookie (показывается один раз) и CSRF-токен. */
  async create(
    userId: string,
    meta: SessionMeta,
  ): Promise<{ token: string; session: Session }> {
    const token = randomBytes(32).toString('base64url');
    const id = hashToken(token);
    const stored: StoredSession = {
      userId,
      csrfToken: randomBytes(32).toString('base64url'),
      createdAt: new Date().toISOString(),
      ip: meta.ip ?? null,
      userAgent: meta.userAgent?.slice(0, USER_AGENT_MAX) ?? null,
    };

    const { ttlSeconds } = this.options;
    await this.redis
      .multi()
      .set(this.sessionKey(id), JSON.stringify(stored), 'EX', ttlSeconds)
      .sadd(this.userKey(userId), id)
      .expire(this.userKey(userId), ttlSeconds)
      .exec();

    return { token, session: { id, ...stored } };
  }

  /** Сессия по токену из cookie или null. Заодно продлевает её срок (GETEX — одной командой). */
  async findByToken(token: string): Promise<Session | null> {
    const id = hashToken(token);
    const { ttlSeconds } = this.options;
    const raw = await this.redis.getex(this.sessionKey(id), 'EX', ttlSeconds);
    if (!raw) {
      return null;
    }
    const stored = JSON.parse(raw) as StoredSession;
    // Список сессий пользователя должен жить не меньше любой его сессии, иначе
    // destroyAllForUser (сброс пароля) не найдёт активную сессию, пережившую список.
    // userId известен только из JSON, поэтому это второй запрос.
    await this.redis.expire(this.userKey(stored.userId), ttlSeconds);
    return { id, ...stored };
  }

  async destroy(session: Pick<Session, 'id' | 'userId'>): Promise<void> {
    await this.redis
      .multi()
      .del(this.sessionKey(session.id))
      .srem(this.userKey(session.userId), session.id)
      .exec();
  }

  /** Удаляет все сессии пользователя (смена/сброс пароля, взлом). exceptId — оставить текущую. */
  async destroyAllForUser(userId: string, exceptId?: string): Promise<void> {
    const ids = await this.redis.smembers(this.userKey(userId));
    const toDelete = ids.filter((id) => id !== exceptId);
    if (toDelete.length === 0) {
      return;
    }
    await this.redis
      .multi()
      .del(...toDelete.map((id) => this.sessionKey(id)))
      .srem(this.userKey(userId), ...toDelete)
      .exec();
  }

  private sessionKey(id: string): string {
    return `sess:${this.options.namespace}:${id}`;
  }

  private userKey(userId: string): string {
    return `sess-user:${this.options.namespace}:${userId}`;
  }
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
