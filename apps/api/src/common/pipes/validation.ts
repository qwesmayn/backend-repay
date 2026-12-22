import { ValidationPipe } from '@nestjs/common';

/**
 * Проверяет тело запроса по декораторам DTO (@IsEmail, @MinLength...).
 * whitelist — выкидывает поля, которых нет в DTO; forbidNonWhitelisted — отвечает 400, если они пришли.
 * transform — в метод приходит экземпляр DTO с применёнными @Transform (например, trim),
 * а не исходный JSON: иначе проверялось бы одно значение, а в базу шло другое.
 * Используется и в main.ts, и в тестах — чтобы проверка была одинаковой.
 */
export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
}
