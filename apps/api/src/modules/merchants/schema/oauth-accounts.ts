import { index, pgEnum, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id } from '../../../database/columns.js';
import { users } from './users.js';

export const oauthProvider = pgEnum('oauth_provider', ['google', 'telegram']);

/** Внешние способы входа. У пользователя не больше одного аккаунта каждого провайдера. */
export const oauthAccounts = pgTable(
  'oauth_accounts',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: oauthProvider('provider').notNull(),
    // Google `sub` / Telegram `id`.
    providerUserId: text('provider_user_id').notNull(),
    email: text('email'),
    // Telegram @username.
    username: text('username'),
    createdAt: createdAt(),
  },
  (t) => [
    unique('oauth_accounts_provider_user_uq').on(t.provider, t.providerUserId),
    unique('oauth_accounts_user_provider_uq').on(t.userId, t.provider),
    index('oauth_accounts_user_id_idx').on(t.userId),
  ],
);

export type OauthAccount = typeof oauthAccounts.$inferSelect;
export type NewOauthAccount = typeof oauthAccounts.$inferInsert;
