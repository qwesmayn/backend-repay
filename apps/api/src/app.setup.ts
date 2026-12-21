import type { INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import { createValidationPipe } from './common/pipes/validation.js';
import { CSRF_HEADER } from './modules/auth/merchant-sessions.js';

/**
 * Общая настройка HTTP-слоя. Вызывается из main.ts и из тестов — чтобы тесты
 * проверяли ровно то, что работает в проде.
 */
export function setupApp(app: INestApplication, options: { corsOrigins: string[] }): void {
  app.use(cookieParser());

  app.enableCors({
    origin: options.corsOrigins,
    credentials: true,
    allowedHeaders: ['Content-Type', CSRF_HEADER],
  });

  app.useGlobalPipes(createValidationPipe());
}
