import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import credentialsConfig from '../../../config/credentials.config.js';
import type { CredentialsEnc } from '../schema/provider-accounts.js';
import { type Credentials, credentialsSchema } from './credentials.js';

const VERSION = 'v1';
const ALGORITHM = 'aes-256-gcm';

/**
 * Envelope encryption для provider_accounts.credentials_enc (jsonb {apiKey, apiSecret}).
 * Каждое значение шифруется отдельно: свой DEK (AES-256-GCM), DEK шифруется KEK из конфигурации.
 * Формат значения: v1.<wrappedDek>.<iv:tag:ct> (base64url).
 */
@Injectable()
export class CredentialsCipher {
  constructor(
    @Inject(credentialsConfig.KEY)
    private readonly config: ConfigType<typeof credentialsConfig>,
  ) {}

  encrypt(credentials: Credentials): CredentialsEnc {
    const { apiKey, apiSecret } = credentialsSchema.parse(credentials);
    return { apiKey: this.encryptValue(apiKey), apiSecret: this.encryptValue(apiSecret) };
  }

  decrypt(enc: CredentialsEnc): Credentials {
    // strict: в jsonb не должно быть ничего, кроме двух полей.
    const { apiKey, apiSecret } = z
      .object({ apiKey: z.string(), apiSecret: z.string() })
      .strict()
      .parse(enc);
    return credentialsSchema.parse({
      apiKey: this.decryptValue(apiKey),
      apiSecret: this.decryptValue(apiSecret),
    });
  }

  private encryptValue(value: string): string {
    const dek = randomBytes(32);
    const wrapped = this.seal(this.kek(), dek);
    const body = this.seal(dek, Buffer.from(value, 'utf8'));
    return [VERSION, wrapped, body].join('.');
  }

  private decryptValue(payload: string): string {
    const [version, ...rest] = payload.split('.');
    if (version !== VERSION || rest.length !== 2) {
      throw new Error('Unsupported credentials format');
    }
    const [wrapped, body] = rest as [string, string];
    const dek = this.open(this.kek(), wrapped);
    return this.open(dek, body).toString('utf8');
  }

  private kek(): Buffer {
    if (!this.config.kek) {
      throw new Error('CREDENTIALS_KEK is not set');
    }
    return this.config.kek;
  }

  /** iv:tag:ct в одной base64url-строке через ':' */
  private seal(key: Buffer, data: Buffer): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv(ALGORITHM, key, iv);
    const ct = Buffer.concat([cipher.update(data), cipher.final()]);
    return [iv, cipher.getAuthTag(), ct].map((b) => b.toString('base64url')).join(':');
  }

  private open(key: Buffer, sealed: string): Buffer {
    const [iv, tag, ct] = sealed.split(':').map((s) => Buffer.from(s, 'base64url'));
    if (!iv || !tag || !ct) {
      throw new Error('Malformed ciphertext');
    }
    const decipher = createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ct), decipher.final()]);
  }
}
