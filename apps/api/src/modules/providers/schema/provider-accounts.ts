import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  check,
  index,
  jsonb,
  pgEnum,
  pgTable,
  text,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, id } from '../../../database/columns.js';
import { providers } from './providers.js';

/** Зашифрованные по отдельности apiKey и apiSecret (формат CredentialsCipher). Других полей нет. */
export type CredentialsEnc = { apiKey: string; apiSecret: string };

export const providerAccountKind = pgEnum('provider_account_kind', ['master', 'sub']);

export const providerAccountStatus = pgEnum('provider_account_status', [
  'active',
  'disabled',
  'frozen',
]);

/** Аккаунт на бирже. Новый аккаунт — строкой в БД, не кодом. */
export const providerAccounts = pgTable(
  'provider_accounts',
  {
    id: id(),
    providerId: uuid('provider_id')
      .notNull()
      .references(() => providers.id),
    // У субаккаунта — его мастер; у мастера — null.
    parentId: uuid('parent_id').references((): AnyPgColumn => providerAccounts.id),
    kind: providerAccountKind('kind').notNull(),
    // Идентификатор аккаунта на стороне биржи.
    externalId: text('external_id').notNull(),
    label: text('label').notNull(),
    // API-ключи биржи, envelope encryption (ключ шифрования — вне БД).
    credentialsEnc: jsonb('credentials_enc').$type<CredentialsEnc>(),
    status: providerAccountStatus('status').notNull().default('active'),
    createdAt: createdAt(),
  },
  (t) => [
    unique('provider_accounts_provider_external_uq').on(t.providerId, t.externalId),
    check(
      'provider_accounts_parent_by_kind',
      sql`(${t.kind} = 'master' and ${t.parentId} is null) or (${t.kind} = 'sub' and ${t.parentId} is not null)`,
    ),
    check(
      'provider_accounts_credentials_shape',
      sql`${t.credentialsEnc} is null or (jsonb_typeof(${t.credentialsEnc}) = 'object' and ${t.credentialsEnc} ?& array['apiKey', 'apiSecret'] and ${t.credentialsEnc} - 'apiKey' - 'apiSecret' = '{}'::jsonb)`,
    ),
    index('provider_accounts_parent_id_idx').on(t.parentId),
  ],
);

export type ProviderAccount = typeof providerAccounts.$inferSelect;
export type NewProviderAccount = typeof providerAccounts.$inferInsert;
