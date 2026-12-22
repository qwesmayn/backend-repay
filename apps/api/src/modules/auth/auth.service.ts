import { randomBytes } from 'node:crypto';
import {
  ConflictException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import type { Session, SessionMeta, SessionStore } from '../../sessions/session-store.js';
import { MerchantsService } from '../merchants/merchants.service.js';
import type { UserOmitPass } from '../merchants/schema/users.js';
import type { LoginDto } from './dtos/login.dto.js';
import type { RegisterDto } from './dtos/register.dto.js';
import { MERCHANT_SESSIONS } from './merchant-sessions.js';

export type SignedIn = { token: string; session: Session };

const INVALID_CREDENTIALS = 'Invalid email or password';

@Injectable()
export class AuthService {
  /**
   * Хеш случайного пароля. Проверяем пароль против него, когда пользователя нет:
   * иначе «нет такого email» отвечал бы заметно быстрее, чем «неверный пароль»,
   * и по времени ответа можно было бы узнать, какие email зарегистрированы.
   */
  private readonly dummyHash = argon2.hash(randomBytes(32));

  constructor(
    private readonly merchantService: MerchantsService,
    @Inject(MERCHANT_SESSIONS) private readonly sessions: SessionStore,
  ) {}

  async register(dto: RegisterDto, meta: SessionMeta): Promise<SignedIn> {
    if (await this.merchantService.findByEmail(dto.email)) {
      throw new ConflictException('User already exists');
    }

    const passwordHash = await argon2.hash(dto.password);
    const account = await this.merchantService.registerAccount({
      email: dto.email,
      passwordHash,
      name: dto.name,
    });

    if (!account) {
      throw new ConflictException('User already exists');
    }

    return this.sessions.create(account.user.id, meta);
  }

  async login(dto: LoginDto, meta: SessionMeta): Promise<SignedIn> {
    const user = await this.merchantService.findByEmailWithPassword(dto.email);

    const passwordOk = await argon2.verify(
      user?.passwordHash ?? (await this.dummyHash),
      dto.password,
    );
    if (!user?.passwordHash || !passwordOk) {
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    return this.sessions.create(user.id, meta);
  }

  logout(session: Session): Promise<void> {
    return this.sessions.destroy(session);
  }

  async getSessionUser(session: Session): Promise<UserOmitPass> {
    const user = await this.merchantService.findById(session.userId);
    if (!user) {
      await this.sessions.destroy(session);
      throw new UnauthorizedException('Not signed in');
    }
    return user;
  }
}
