import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { BybitClient } from 'bybit-official-ts-sdk';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import bybitConfig from '../../../config/bybit.config.js';
import { DB, type Database } from '../../../database/database.module.js';
import { CredentialsCipher } from '../credentials/credentials-cipher.js';
import type { Credentials } from '../credentials/credentials.js';
import { type ProviderAccount, providerAccounts } from '../schema/index.js';

const subMemberResult = z.object({ uid: z.coerce.number().int().positive() });
const subApiKeyResult = z.object({ apiKey: z.string().min(1), secret: z.string().min(1) });

/** Права ключа субаккаунта по умолчанию: только внутренние переводы (вывода и торговли нет). */
const DEFAULT_SUB_PERMISSIONS = { Wallet: ['AccountTransfer', 'SubMemberTransfer'] };

@Injectable()
export class BybitAccountsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(bybitConfig.KEY) private readonly config: ConfigType<typeof bybitConfig>,
    private readonly cipher: CredentialsCipher,
  ) {}

  /** Сохранить ключи мастера (шифруются), если аккаунта ещё нет — вернуть существующий. */
  async saveMaster(input: {
    providerId: string;
    externalId: string;
    label: string;
    credentials: Credentials;
  }): Promise<ProviderAccount> {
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

  async clientFor(accountId: string): Promise<BybitClient> {
    const account = await this.getAccount(accountId);
    if (!account.credentialsEnc) {
      throw new Error(`Account ${accountId} has no credentials`);
    }
    const { apiKey, apiSecret } = this.cipher.decrypt(account.id, account.credentialsEnc);
    return new BybitClient({ apiKey, apiSecret, testnet: this.config.testnet });
  }

  /**
   * Создать субаккаунт под мастером, выпустить ему API-ключ и сохранить зашифрованным.
   * Если ключ выпустить не удалось — строка не создаётся, uid остаётся на бирже (его вернёт ошибка).
   */
  async createSubAccount(input: {
    masterAccountId: string;
    username: string;
    permissions?: Record<string, unknown>;
  }): Promise<ProviderAccount> {
    const master = await this.getAccount(input.masterAccountId);
    if (master.kind !== 'master') {
      throw new Error(`Account ${master.id} is not a master`);
    }
    const client = await this.clientFor(master.id);

    // memberType 1 = обычный субаккаунт, switch 1 = быстрый перевод между аккаунтами.
    const member = await client.user.createSubMember({
      username: input.username,
      memberType: 1,
      switch: 1,
      isUta: true,
    });
    const { uid } = subMemberResult.parse(member.result);

    let credentials: Credentials;
    try {
      const key = await client.user.createSubApiKey({
        subuid: uid,
        readOnly: 0,
        permissions: input.permissions ?? DEFAULT_SUB_PERMISSIONS,
        note: 'repay',
      });
      const parsed = subApiKeyResult.parse(key.result);
      credentials = { apiKey: parsed.apiKey, apiSecret: parsed.secret };
    } catch (error) {
      throw new Error(`Sub UID ${uid} created, but API key issuing failed`, { cause: error });
    }

    const id = randomUUID();
    const [row] = await this.db
      .insert(providerAccounts)
      .values({
        id,
        providerId: master.providerId,
        parentId: master.id,
        kind: 'sub',
        externalId: String(uid),
        label: input.username,
        credentialsEnc: this.cipher.encrypt(id, credentials),
      })
      .returning();
    return row!;
  }

  private async getAccount(accountId: string): Promise<ProviderAccount> {
    const [account] = await this.db
      .select()
      .from(providerAccounts)
      .where(eq(providerAccounts.id, accountId));
    if (!account) {
      throw new Error(`Provider account ${accountId} not found`);
    }
    return account;
  }
}
