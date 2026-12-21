import { getTableColumns, sql } from 'drizzle-orm';
import { check, pgTable, text } from 'drizzle-orm/pg-core';
import { createdAt, id, timestamptz } from '../../../database/columns.js';

export const users = pgTable(
  'users',
  {
    id: id(),
    // null — вход только через Telegram. Хранится в lowercase.
    email: text('email').unique(),
    passwordHash: text('password_hash'),
    emailVerifiedAt: timestamptz('email_verified_at'),
    // TOTP-секрет, зашифрованный ключом приложения (не в открытом виде).
    totpSecretEnc: text('totp_secret_enc'),
    totpEnabledAt: timestamptz('totp_enabled_at'),
    createdAt: createdAt(),
  },
  (t) => [
    check('users_email_lowercase', sql`${t.email} = lower(${t.email})`),
    check('users_totp_enabled_has_secret', sql`${t.totpEnabledAt} is null or ${t.totpSecretEnc} is not null`),
  ],
);

export type User = typeof users.$inferSelect;
export type UserOmitPass = Omit<User, 'passwordHash'>
export type NewUser = typeof users.$inferInsert;

const { passwordHash: _passwordHash, ...publicUserColumns } = getTableColumns(users);
export { publicUserColumns };