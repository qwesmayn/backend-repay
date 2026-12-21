import type { CookieOptions } from 'express';

/** DI-токен SessionStore мерчантов (дашборд). У админки будет свой — с другим namespace и сроком. */
export const MERCHANT_SESSIONS = Symbol('MERCHANT_SESSIONS');

export const SESSION_COOKIE = 'repay_sid';
export const CSRF_HEADER = 'x-csrf-token';

/** 30 дней, скользящий: активный пользователь не разлогинивается, брошенная сессия умирает сама. */
export const MERCHANT_SESSION_TTL_SECONDS = 30 * 24 * 3600;

export function sessionCookieOptions(secure: boolean): CookieOptions {
  return {
    httpOnly: true, 
    secure, 
    sameSite: 'lax',
    path: '/',
    maxAge: MERCHANT_SESSION_TTL_SECONDS * 1000,
  };
}
