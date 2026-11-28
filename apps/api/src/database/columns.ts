import { sql } from 'drizzle-orm';
import { type AnyPgColumn, check, numeric, timestamp, uuid } from 'drizzle-orm/pg-core';

/** uuid PK c gen_random_uuid() на стороне БД. */
export const id = () => uuid('id').primaryKey().defaultRandom();

/** timestamptz: не зависим от TZ сервера. */
export const timestamptz = (name: string) => timestamp(name, { withTimezone: true });

export const createdAt = () => timestamptz('created_at').notNull().defaultNow();

export const updatedAt = () =>
  timestamptz('updated_at')
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

/**
 * Сумма в активе. numeric, в JS — строка: никаких float для денег.
 * 18 знаков после запятой покрывают ETH/BNB (wei), остальным хватает с запасом.
 */
export const assetAmount = (name: string) => numeric(name, { precision: 38, scale: 18 });

/** Сумма в USD (счета, платёжные ссылки). */
export const usdAmount = (name: string) => numeric(name, { precision: 20, scale: 2 });

/** Курс (USD за единицу актива или актив за актив). */
export const rate = (name: string) => numeric(name, { precision: 38, scale: 18 });

/** CHECK: значение строго больше нуля. */
export const positiveCheck = (name: string, column: AnyPgColumn) =>
  check(name, sql`${column} > 0`);

/** CHECK: значение не меньше нуля. */
export const nonNegativeCheck = (name: string, column: AnyPgColumn) =>
  check(name, sql`${column} >= 0`);

/** CHECK: базисные пункты в диапазоне 0..10000 (100 = 1%). */
export const bpsCheck = (name: string, column: AnyPgColumn) =>
  check(name, sql`${column} between 0 and 10000`);
