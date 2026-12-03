import 'reflect-metadata';
import { readFile, rm } from 'node:fs/promises';
import { Logger, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { configModuleOptions } from '../config/config.options.js';
import { DatabaseModule } from '../database/database.module.js';
import { ProviderAccountsService } from '../modules/providers/accounts/provider-accounts.service.js';
import {
  provisionAccounts,
  provisionInputSchema,
} from '../modules/providers/accounts/provision-accounts.js';
import { BybitAccountsService } from '../modules/providers/bybit/bybit-accounts.service.js';
import { ProvidersModule } from '../modules/providers/providers.module.js';

/**
 * Заводит мастер-аккаунты из JSON-файла и досоздаёт под ними субаккаунты.
 *
 *   bun run accounts:provision ./accounts.json
 *
 * Формат файла — accounts.example.json. После успешного запуска файл удаляется
 * (ключи уже зашифрованы в БД); при ошибке остаётся для повторного запуска.
 */
@Module({ imports: [ConfigModule.forRoot(configModuleOptions), DatabaseModule, ProvidersModule] })
class ProvisionCliModule {}

async function main(): Promise<void> {
  const logger = new Logger('ProvisionAccounts');
  const path = process.argv[2];
  if (!path) {
    throw new Error('Usage: provision-accounts <path-to-accounts.json>');
  }
  // Проверяем файл до подключения к БД: опечатка в JSON видна сразу.
  const input = provisionInputSchema.parse(JSON.parse(await readFile(path, 'utf8')));

  const app = await NestFactory.createApplicationContext(ProvisionCliModule, {
    logger: ['error', 'warn', 'log'],
  });
  try {
    const results = await provisionAccounts(
      { accounts: app.get(ProviderAccountsService), bybit: app.get(BybitAccountsService) },
      input,
      (message) => logger.log(message),
    );
    console.table(
      results.flatMap(({ master, subs }) =>
        [master, ...subs].map((a) => ({
          id: a.id,
          kind: a.kind,
          uid: a.externalId,
          label: a.label,
          parent: a.parentId ?? '',
        })),
      ),
    );
    const created = results.reduce((sum, r) => sum + r.created, 0);
    logger.log(`Done: ${results.length} master(s), ${created} new sub-account(s)`);
  } catch (error) {
    // Файл оставляем: скрипт идемпотентен, после исправления его можно запустить ещё раз.
    logger.warn(`${path} NOT deleted (run failed) — it contains API keys, delete it when done`);
    throw error;
  } finally {
    await app.close();
  }

  await rm(path);
  logger.log(`${path} deleted`);
}

/** Ошибка и вся цепочка `cause`; у ошибок Bybit — ответ биржи (retCode, retMsg, лимиты). */
function describeError(error: unknown): string {
  const lines: string[] = [];
  let current: unknown = error;
  for (let depth = 0; current !== undefined && depth < 5; depth++) {
    const prefix = depth === 0 ? '' : 'caused by: ';
    if (!(current instanceof Error)) {
      lines.push(`${prefix}${String(current)}`);
      break;
    }
    lines.push(`${prefix}${current.name}: ${current.message}`);
    const details = Object.fromEntries(
      ['retCode', 'retMsg', 'status', 'retryAfterMs', 'context']
        .map((key) => [key, (current as unknown as Record<string, unknown>)[key]])
        .filter(([, value]) => value !== undefined),
    );
    if (Object.keys(details).length > 0) {
      lines.push(`  ${JSON.stringify(details)}`);
    }
    current = current.cause;
  }
  return lines.join('\n');
}

main().catch((error: unknown) => {
  new Logger('ProvisionAccounts').error(describeError(error));
  process.exitCode = 1;
});
