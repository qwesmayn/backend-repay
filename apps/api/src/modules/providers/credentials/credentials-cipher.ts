import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import credentialsConfig from '../../../config/credentials.config.js';
import { type Credentials, credentialsSchema } from './credentials.js';

const VERSION = 'v1';
const ALGORITHM = 'aes-256-gcm';

/**
 * Envelope encryption для provider_accounts.credentials_enc.
 * На каждую запись — свой DEK (AES-256-GCM), DEK шифруется KEK из конфигурации.
 * Формат: v1.<wrappedDek>.<iv>.<tag>.<ciphertext> (всё base64url, у wrappedDek внутри iv.tag.ct).
 */
@Injectable()
export class CredentialsCipher {
  constructor(
    @Inject(credentialsConfig.KEY)
    private readonly config: ConfigType<typeof credentialsConfig>,
  ) {}

  encrypt(credentials: Credentials): string {
    const plain = credentialsSchema.parse(credentials);
    const dek = randomBytes(32);
    const wrapped = this.seal(this.kek(), dek);
    const body = this.seal(dek, Buffer.from(JSON.stringify(plain), 'utf8'));
    return [VERSION, wrapped, body].join('.');
  }

  decrypt(payload: string): Credentials {
    const [version, ...rest] = payload.split('.');
    if (version !== VERSION || rest.length !== 2) {
      throw new Error('Unsupported credentials format');
    }
    const [wrapped, body] = rest as [string, string];
    const dek = this.open(this.kek(), wrapped);
    const json = this.open(dek, body).toString('utf8');
    return credentialsSchema.parse(JSON.parse(json));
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
