import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import type { Request, Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import authConfig from '../../config/auth.config.js';
import type { SessionMeta } from '../../sessions/session-store.js';
import { AuthService, type SignedIn } from './auth.service.js';
import { CreateUserDto } from './dtos/create-user-dto.js';
import { SESSION_COOKIE, sessionCookieOptions } from './merchant-sessions.js';
import { type AuthUser, SessionGuard } from './session.guard.js';

type CsrfResponse = { csrfToken: string };

type SessionResponse = CsrfResponse & {
  user: { id: string; email: string | null; emailVerified: boolean };
};

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    @Inject(authConfig.KEY) private readonly config: ConfigType<typeof authConfig>,
  ) {}

  @Post('register')
  async register(
    @Body() dto: CreateUserDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CsrfResponse> {
    return this.startSession(res, await this.authService.register(dto, metaOf(req)));
  }

  // Вход ничего не создаёт в смысле REST, поэтому 200, а не 201 (Nest ставит 201 для POST по умолчанию).
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: CreateUserDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CsrfResponse> {
    return this.startSession(res, await this.authService.login(dto, metaOf(req)));
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(SessionGuard)
  async logout(
    @CurrentUser() user: AuthUser,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.authService.logout(user.session);
    const { maxAge: _, ...cookie } = sessionCookieOptions(this.config.session.cookieSecure);
    res.clearCookie(SESSION_COOKIE, cookie);
  }

  /**
   * Кто вошёл + CSRF-токен. Фронт вызывает при загрузке страницы: CSRF-токен живёт
   * в памяти JS и после перезагрузки страницы теряется, а cookie остаётся.
   */
  @Get('session')
  @UseGuards(SessionGuard)
  async session(@CurrentUser() user: AuthUser): Promise<SessionResponse> {
    const { id, email, emailVerifiedAt } = await this.authService.getSessionUser(user.session);
    return {
      user: { id, email, emailVerified: emailVerifiedAt !== null },
      csrfToken: user.session.csrfToken,
    };
  }

  private startSession(res: Response, { token, session }: SignedIn): CsrfResponse {
    res.cookie(SESSION_COOKIE, token, sessionCookieOptions(this.config.session.cookieSecure));
    return { csrfToken: session.csrfToken };
  }
}

function metaOf(req: Request): SessionMeta {
  return { ip: req.ip, userAgent: req.header('user-agent') };
}
