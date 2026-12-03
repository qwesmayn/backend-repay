import { randomInt } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { BybitClient } from 'bybit-official-ts-sdk';
import { z } from 'zod';
import bybitConfig from '../../../config/bybit.config.js';
import type { Credentials } from '../credentials/credentials.js';
import { retryOnRateLimit } from './rate-limit-retry.js';

const uid = z.coerce.number().int().positive();

const apiKeyInfoResult = z.object({ userID: uid });
const subMemberResult = z.object({ uid });
const subApiKeyResult = z.object({
  apiKey: z.string().min(1),
  secret: z.string().min(1),
});
const subMembersResult = z.object({
  subMembers: z.array(
    z.object({
      uid,
      username: z.string(),
      memberType: z.number().optional(),
    }),
  ),
});

/** memberType 6 — кастодиальный субаккаунт: права Wallet ему выдать нельзя. */
const CUSTODIAL_MEMBER_TYPE = 6;

/**
 * Права ключа субаккаунта: только переводы, без вывода и торговли.
 * Для ключа саба Bybit принимает `SubMemberTransferList`; `SubMemberTransfer` (как у мастера)
 * даёт 141007 Permission invalid. https://bybit-exchange.github.io/docs/v5/user/create-subuid-apikey
 */
const DEFAULT_SUB_PERMISSIONS = {
  Wallet: ['AccountTransfer', 'SubMemberTransferList'],
};

export type BybitSubMember = { externalId: string; username: string };

/** Вызовы API Bybit для мастер- и субаккаунтов. В БД ничего не пишет. */
@Injectable()
export class BybitAccountsService {
  private readonly logger = new Logger(BybitAccountsService.name);

  constructor(
    @Inject(bybitConfig.KEY)
    private readonly config: ConfigType<typeof bybitConfig>,
  ) {}

  client(credentials: Credentials): BybitClient {
    return new BybitClient({
      apiKey: credentials.apiKey,
      apiSecret: credentials.apiSecret,
      testnet: this.config.testnet,
    });
  }

  async getUid(credentials: Credentials): Promise<string> {
    const info = await this.call('getApiKey', () => this.client(credentials).user.getApiKey());
    return String(apiKeyInfoResult.parse(info.result).userID);
  }

  async listSubMembers(master: Credentials): Promise<BybitSubMember[]> {
    const res = await this.call('listSubMembers', () => this.client(master).user.listSubMembers());
    return subMembersResult
      .parse(res.result)
      .subMembers.filter((m) => m.memberType !== CUSTODIAL_MEMBER_TYPE)
      .map((m) => ({ externalId: String(m.uid), username: m.username }));
  }

  async createSubMember(master: Credentials): Promise<BybitSubMember> {
    const username = generateUsername();
    // memberType 1 = обычный субаккаунт, switch 1 = быстрый перевод между аккаунтами.
    const member = await this.call('createSubMember', () =>
      this.client(master).user.createSubMember({
        username,
        memberType: 1,
        switch: 1,
        isUta: true,
      }),
    );
    return { externalId: String(subMemberResult.parse(member.result).uid), username };
  }

  async issueSubApiKey(
    master: Credentials,
    subExternalId: string,
    permissions: Record<string, unknown> = DEFAULT_SUB_PERMISSIONS,
  ): Promise<Credentials> {
    try {
      const key = await this.call('createSubApiKey', () =>
        this.client(master).user.createSubApiKey({
          subuid: Number(subExternalId),
          readOnly: 0,
          permissions,
          note: 'repay',
        }),
      );
      const parsed = subApiKeyResult.parse(key.result);
      return { apiKey: parsed.apiKey, apiSecret: parsed.secret };
    } catch (error) {
      throw new Error(
        `API key issuing failed for sub UID ${subExternalId} (it stays on Bybit; next run will retry it)`,
        { cause: error },
      );
    }
  }

  /** Вызов Bybit с повтором при лимите запросов (10006). */
  private call<T>(name: string, fn: () => Promise<T>): Promise<T> {
    return retryOnRateLimit(fn, {
      onWait: (ms, attempt) =>
        this.logger.warn(`${name}: rate limited, retry #${attempt} in ${Math.round(ms / 1000)}s`),
    });
  }
}

/** Bybit: 6–16 символов, обязательно и буквы, и цифры. */
function generateUsername(): string {
  return `rp${randomInt(10 ** 9, 10 ** 10)}`;
}
