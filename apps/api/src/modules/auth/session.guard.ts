import { timingSafeEqual } from 'node:crypto';
import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import type { Session, SessionStore } from '../../sessions/session-store.js';
import { CSRF_HEADER, MERCHANT_SESSIONS, SESSION_COOKIE } from './merchant-sessions.js';

/** То, что SessionGuard кладёт в req.user. */
export type AuthUser = { id: string; session: Session };

// Безопасные методы ничего не меняют — для них CSRF-проверка не нужна.
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Пускает дальше, только если cookie `repay_sid` указывает на живую сессию в Redis.
 * Для изменяющих запросов (POST/PUT/PATCH/DELETE) дополнительно требует заголовок
 * `X-CSRF-Token`, совпадающий с токеном этой сессии.
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(@Inject(MERCHANT_SESSIONS) private readonly sessions: SessionStore) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthUser }>();

    const token: unknown = request.cookies?.[SESSION_COOKIE];
    const session = typeof token === 'string' ? await this.sessions.findByToken(token) : null;
    if (!session) {
      throw new UnauthorizedException('Not signed in');
    }

    if (!SAFE_METHODS.has(request.method) && !csrfMatches(request.header(CSRF_HEADER), session.csrfToken)) {
      throw new ForbiddenException('Invalid CSRF token');
    }

    request.user = { id: session.userId, session };
    return true;
  }
}

/** Сравнение за постоянное время: по скорости ответа нельзя угадывать токен посимвольно. */
function csrfMatches(received: string | undefined, expected: string): boolean {
  if (!received) {
    return false;
  }
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
