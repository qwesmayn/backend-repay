import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { DB, type Database } from '../../../database/database.module.js';
import { CredentialsCipher } from '../credentials/credentials-cipher.js';
import type { Credentials } from '../credentials/credentials.js';
import {
  type NewProvider,
  type Provider,
  type ProviderAccount,
  providerAccounts,
  providers,
} from '../schema/index.js';

/** Записи провайдеров и их аккаунтов в БД. Ничего не знает о конкретной бирже. */
@Injectable()
export class ProviderAccountsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly cipher: CredentialsCipher,
  ) {}

  /** Строка в `providers` по коду: создать, если её нет. */
  async ensureProvider(
    input: Omit<NewProvider, 'id' | 'createdAt'>,
  ): Promise<Provider> {
    await this.db
      .insert(providers)
      .values(input)
      .onConflictDoNothing({ target: providers.code });
    const [row] = await this.db
      .select()
      .from(providers)
      .where(eq(providers.code, input.code));
    return row!;
  }

  /**
   * Мастер по (провайдер, externalId): создать или обновить ключи и метку.
   * Повторный запуск с новыми ключами = ротация ключей.
   */
  async upsertMaster(input: {
    providerId: string;
    externalId: string;
    label: string;
    credentials: Credentials;
  }): Promise<ProviderAccount> {
    const existing = await this.findByExternalId(
      input.providerId,
      input.externalId,
    );
    if (existing) {
      if (existing.kind !== 'master') {
        throw new Error(
          `Account ${input.externalId} already exists as ${existing.kind}`,
        );
      }
      const [row] = await this.db
        .update(providerAccounts)
        .set({
          label: input.label,
          credentialsEnc: this.cipher.encrypt(existing.id, input.credentials),
        })
        .where(eq(providerAccounts.id, existing.id))
        .returning();
      return row!;
    }

    // id генерируем заранее: к нему привязан шифротекст ключей.
    const id = randomUUID();
    const [row] = await this.db
      .insert(providerAccounts)
      .values({
        id,
        providerId: input.providerId,
        kind: 'master',
        externalId: input.externalId,
        label: input.label,
        credentialsEnc: this.cipher.encrypt(id, input.credentials),
      })
      .returning();
    return row!;
  }

  async insertSub(input: {
    master: ProviderAccount;
    externalId: string;
    label: string;
    credentials: Credentials;
  }): Promise<ProviderAccount> {
    const id = randomUUID();
    const [row] = await this.db
      .insert(providerAccounts)
      .values({
        id,
        providerId: input.master.providerId,
        parentId: input.master.id,
        kind: 'sub',
        externalId: input.externalId,
        label: input.label,
        credentialsEnc: this.cipher.encrypt(id, input.credentials),
      })
      .returning();
    return row!;
  }

  async listSubs(masterId: string): Promise<ProviderAccount[]> {
    return this.db
      .select()
      .from(providerAccounts)
      .where(
        and(
          eq(providerAccounts.parentId, masterId),
          eq(providerAccounts.kind, 'sub'),
        ),
      );
  }

  async getAccount(accountId: string): Promise<ProviderAccount> {
    const [account] = await this.db
      .select()
      .from(providerAccounts)
      .where(eq(providerAccounts.id, accountId));
    if (!account) {
      throw new Error(`Provider account ${accountId} not found`);
    }
    return account;
  }

  /** Расшифрованные ключи аккаунта. */
  async credentialsOf(accountId: string): Promise<Credentials> {
    const account = await this.getAccount(accountId);
    if (!account.credentialsEnc) {
      throw new Error(`Account ${accountId} has no credentials`);
    }
    return this.cipher.decrypt(account.id, account.credentialsEnc);
  }

  private async findByExternalId(
    providerId: string,
    externalId: string,
  ): Promise<ProviderAccount | undefined> {
    const [row] = await this.db
      .select()
      .from(providerAccounts)
      .where(
        and(
          eq(providerAccounts.providerId, providerId),
          eq(providerAccounts.externalId, externalId),
        ),
      );
    return row;
  }
}
