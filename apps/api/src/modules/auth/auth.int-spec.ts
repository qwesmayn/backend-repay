import { randomUUID } from 'node:crypto';
import { Global, type INestApplication, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { eq } from 'drizzle-orm';
import type { Redis } from 'ioredis';
import type pg from 'pg';
import request from 'supertest';
import { createTestDb } from '../../../test/test-db.js';
import { createTestRedis } from '../../../test/test-redis.js';
import { setupApp } from '../../app.setup.js';
import authConfig from '../../config/auth.config.js';
import { DB, type Database } from '../../database/database.module.js';
import { REDIS } from '../../redis/redis.module.js';
import type { SessionStore } from '../../sessions/session-store.js';
import { MerchantsService } from '../merchants/merchants.service.js';
import { merchants } from '../merchants/schema/merchants.js';
import { users } from '../merchants/schema/users.js';
import { AuthModule } from './auth.module.js';
import { MERCHANT_SESSIONS } from './merchant-sessions.js';

const ALLOWED_ORIGIN = 'https://app.repay.io';

/**
 * Авторизация целиком: HTTP → контроллер → сервис → настоящие Postgres (repay_test) и Redis.
 * Собираем только AuthModule, а не весь AppModule: остальным модулям тут нечего делать.
 */
describe('Auth (integration)', () => {
  let app: INestApplication;
  let db: Database;
  let pool: pg.Pool;
  let redis: Redis;
  let cleanupRedis: () => Promise<void>;
  let sessions: SessionStore;
  let merchantsService: MerchantsService;

  // Уникальный email на каждый тест: тесты не мешают друг другу и повторным запускам.
  const newEmail = () => `user-${randomUUID()}@example.com`;
  const PASSWORD = 'correct-horse-battery';
  const NAME = 'Acme Shop';

  beforeAll(async () => {
    ({ db, pool } = createTestDb());
    ({ redis, cleanup: cleanupRedis } = createTestRedis());

    @Global()
    @Module({
      providers: [
        { provide: DB, useValue: db },
        { provide: REDIS, useValue: redis },
      ],
      exports: [DB, REDIS],
    })
    class TestInfraModule {}

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [authConfig] }),
        TestInfraModule,
        AuthModule,
      ],
    })
      .overrideProvider(authConfig.KEY)
      .useValue({ session: { cookieSecure: true } })
      .compile();

    app = moduleRef.createNestApplication();
    setupApp(app, { corsOrigins: [ALLOWED_ORIGIN] });
    await app.init();
    sessions = moduleRef.get(MERCHANT_SESSIONS);
    merchantsService = moduleRef.get(MerchantsService);
  });

  afterAll(async () => {
    await app.close();
    await pool.end();
    await cleanupRedis();
  });

  const http = () => request(app.getHttpServer());
  const register = (body: object) => http().post('/auth/register').send(body);
  const login = (body: object) => http().post('/auth/login').send(body);

  /** `repay_sid=...; Path=/; HttpOnly; ...` из ответа → строка для заголовка Cookie. */
  function sessionCookie(res: request.Response): string {
    const header = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
    const cookie = header.find((c) => c.startsWith('repay_sid='));
    expect(cookie).toBeDefined();
    return cookie!.split(';')[0]!;
  }

  /** Регистрирует нового пользователя и возвращает всё, что нужно браузеру. */
  async function signUp(email = newEmail()) {
    const res = await register({ email, password: PASSWORD, name: NAME }).expect(201);
    return { email, cookie: sessionCookie(res), csrfToken: res.body.csrfToken as string };
  }

  const getSession = (cookie: string) => http().get('/auth/session').set('Cookie', cookie);

  describe('register', () => {
    it('creates user (lowercase email, argon2id hash), sets a hardened session cookie', async () => {
      const email = newEmail().replace('user', 'MiXeD');
      const res = await register({ email, password: PASSWORD, name: NAME }).expect(201);

      expect(res.body).toEqual({ csrfToken: expect.any(String) });
      const setCookie = ([] as string[]).concat(res.headers['set-cookie'] ?? []).join('\n');
      expect(setCookie).toMatch(/repay_sid=[\w-]{43};/);
      expect(setCookie).toMatch(/HttpOnly/);
      expect(setCookie).toMatch(/Secure/);
      expect(setCookie).toMatch(/SameSite=Lax/);

      const [row] = await db.select().from(users).where(eq(users.email, email.toLowerCase()));
      expect(row!.passwordHash).toMatch(/^\$argon2id\$/);
    });

    it('rejects duplicate email regardless of case → 409', async () => {
      const { email } = await signUp();
      await register({ email: email.toUpperCase(), password: PASSWORD, name: NAME }).expect(409);
    });

    it('two parallel registrations of one email → exactly one wins, the other gets 409', async () => {
      const email = newEmail();
      const results = await Promise.all([
        register({ email, password: PASSWORD, name: NAME }),
        register({ email, password: PASSWORD, name: NAME }),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    });

    it('creates the merchant in the same request, with the name trimmed', async () => {
      const email = newEmail();
      await register({ email, password: PASSWORD, name: '  Acme Shop  ' }).expect(201);

      const [row] = await db
        .select({ userId: users.id, name: merchants.name, tier: merchants.onboardingTier })
        .from(users)
        .innerJoin(merchants, eq(merchants.userId, users.id))
        .where(eq(users.email, email));
      expect(row).toMatchObject({ name: 'Acme Shop', tier: 0 });
    });

    it('if the merchant cannot be created, the user is not created either (one transaction)', async () => {
      const email = newEmail();
      const spy = vi
        .spyOn(merchantsService, 'createMerchant')
        .mockRejectedValueOnce(new Error('boom'));

      await register({ email, password: PASSWORD, name: NAME }).expect(500);

      expect(spy).toHaveBeenCalledOnce();
      expect(await db.select().from(users).where(eq(users.email, email))).toEqual([]);
      spy.mockRestore();
    });

    it.each([
      ['invalid email', { email: 'not-an-email', password: PASSWORD, name: NAME }],
      ['password shorter than 12', { email: 'a@b.com', password: 'x'.repeat(11), name: NAME }],
      ['password over 128 chars', { email: 'a@b.com', password: 'x'.repeat(129), name: NAME }],
      ['missing password', { email: 'a@b.com', name: NAME }],
      ['missing name', { email: 'a@b.com', password: PASSWORD }],
      ['blank name', { email: 'a@b.com', password: PASSWORD, name: '   ' }],
      ['name over 100 chars', { email: 'a@b.com', password: PASSWORD, name: 'x'.repeat(101) }],
      ['unknown field', { email: 'a@b.com', password: PASSWORD, name: NAME, isAdmin: true }],
    ])('%s → 400', async (_name, body) => {
      await register(body).expect(400);
    });
  });

  describe('login', () => {
    it('correct credentials → 200, new session (different from the registration one)', async () => {
      const { email, cookie: registrationCookie } = await signUp();

      const res = await login({ email, password: PASSWORD }).expect(200);
      expect(res.body).toEqual({ csrfToken: expect.any(String) });
      const loginCookie = sessionCookie(res);
      expect(loginCookie).not.toBe(registrationCookie);
      await getSession(loginCookie).expect(200);
    });

    it('wrong password and unknown email look the same → 401', async () => {
      const { email } = await signUp();

      const wrong = await login({ email, password: 'wrong-password-123' }).expect(401);
      const unknown = await login({ email: newEmail(), password: PASSWORD }).expect(401);
      expect(wrong.body.message).toBe(unknown.body.message);
      expect(wrong.headers['set-cookie']).toBeUndefined();
    });

    it('login does not accept registration-only fields → 400', async () => {
      const { email } = await signUp();
      await login({ email, password: PASSWORD, name: NAME }).expect(400);
    });

    it('user without a password (Telegram/Google sign-up) cannot log in by password → 401', async () => {
      const email = newEmail();
      await db.insert(users).values({ email, passwordHash: null });
      await login({ email, password: PASSWORD }).expect(401);
    });
  });

  describe('GET /auth/session', () => {
    it('returns fresh user data from the DB and the CSRF token of this session', async () => {
      const { email, cookie, csrfToken } = await signUp();

      const res = await getSession(cookie).expect(200);

      const [row] = await db.select().from(users).where(eq(users.email, email));
      expect(res.body).toEqual({
        user: { id: row!.id, email, emailVerified: false },
        csrfToken,
      });
    });

    it('no cookie → 401', async () => {
      await http().get('/auth/session').expect(401);
    });

    it('made-up cookie → 401', async () => {
      await getSession('repay_sid=made-up-session-token').expect(401);
    });

    it('user deleted from the DB → 401, the session stops working', async () => {
      const { email, cookie } = await signUp();
      const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
      await db.delete(merchants).where(eq(merchants.userId, user!.id)); // merchants.user_id → users.id
      await db.delete(users).where(eq(users.id, user!.id));
      await getSession(cookie).expect(401);
    });
  });

  describe('logout and revocation', () => {
    it('without CSRF header → 403, session stays alive', async () => {
      const { cookie } = await signUp();
      await http().post('/auth/logout').set('Cookie', cookie).expect(403);
      await getSession(cookie).expect(200);
    });

    it('with a wrong CSRF token → 403', async () => {
      const { cookie } = await signUp();
      const other = await signUp(); // CSRF-токен чужой сессии не подходит
      await http()
        .post('/auth/logout')
        .set('Cookie', cookie)
        .set('X-CSRF-Token', other.csrfToken)
        .expect(403);
    });

    it('with the right CSRF token → 204, cookie cleared, the old cookie is dead immediately', async () => {
      const { cookie, csrfToken } = await signUp();

      const res = await http()
        .post('/auth/logout')
        .set('Cookie', cookie)
        .set('X-CSRF-Token', csrfToken)
        .expect(204);
      expect(([] as string[]).concat(res.headers['set-cookie'] ?? []).join()).toMatch(/repay_sid=;/);

      // Даже если кто-то сохранил копию cookie — она больше ничего не открывает.
      await getSession(cookie).expect(401);
    });

    it('revoking all sessions of a user kills every device at once (password change, hack)', async () => {
      const { email, cookie: laptop } = await signUp();
      const phone = sessionCookie(await login({ email, password: PASSWORD }).expect(200));
      const [row] = await db.select().from(users).where(eq(users.email, email));

      await sessions.destroyAllForUser(row!.id);

      await getSession(laptop).expect(401);
      await getSession(phone).expect(401);
    });
  });

  describe('CORS', () => {
    it('allowed frontend may send cookies and the CSRF header', async () => {
      const res = await http()
        .options('/auth/logout')
        .set('Origin', ALLOWED_ORIGIN)
        .set('Access-Control-Request-Method', 'POST')
        .set('Access-Control-Request-Headers', 'content-type,x-csrf-token')
        .expect(204);
      expect(res.headers['access-control-allow-origin']).toBe(ALLOWED_ORIGIN);
      expect(res.headers['access-control-allow-credentials']).toBe('true');
      expect(res.headers['access-control-allow-headers']).toMatch(/x-csrf-token/i);
    });

    it('foreign site gets no CORS permission', async () => {
      const res = await http()
        .options('/auth/logout')
        .set('Origin', 'https://evil.example')
        .set('Access-Control-Request-Method', 'POST');
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    });
  });
});
