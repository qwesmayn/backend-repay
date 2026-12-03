import { randomBytes } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ConfigModule, type ConfigType } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { configModuleOptions } from './config.options.js';
import credentialsConfig from './credentials.config.js';
import { envSchema } from './env.validation.js';

const base = {
  DB_HOST: 'localhost',
  DB_USERNAME: 'repay',
  DB_PASSWORD: 'repay',
  DB_DATABASE: 'repay',
};

describe('CREDENTIALS_KEK', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });

  it('stays a string after validation (ConfigModule drops non-primitive values)', () => {
    const kek = randomBytes(32).toString('base64');
    expect(envSchema.parse({ ...base, CREDENTIALS_KEK: kek }).CREDENTIALS_KEK).toBe(kek);
  });

  it.each([
    ['too short', randomBytes(14).toString('base64')],
    ['too long', randomBytes(33).toString('base64')],
  ])('rejects key that is %s', (_, kek) => {
    expect(envSchema.safeParse({ ...base, CREDENTIALS_KEK: kek }).success).toBe(false);
  });

  it('treats empty value as not set', () => {
    expect(envSchema.parse({ ...base, CREDENTIALS_KEK: '' }).CREDENTIALS_KEK).toBeUndefined();
  });

  // Регрессия: KEK из .env проходил проверку, но до CredentialsCipher доходил undefined.
  it('reaches credentials config as 32-byte Buffer when set in .env file', async () => {
    const kek = randomBytes(32);
    const dir = await mkdtemp(join(tmpdir(), 'repay-env-'));
    const envFile = join(dir, '.env');
    const lines = Object.entries({ ...base, CREDENTIALS_KEK: kek.toString('base64') });
    await writeFile(envFile, lines.map(([k, v]) => `${k}=${v}`).join('\n'));
    for (const key of [...Object.keys(base), 'CREDENTIALS_KEK']) {
      delete process.env[key];
    }

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ ...configModuleOptions, envFilePath: envFile, ignoreEnvFile: false }),
      ],
    }).compile();
    await rm(dir, { recursive: true });
    const config = moduleRef.get<ConfigType<typeof credentialsConfig>>(credentialsConfig.KEY);

    expect(config.kek?.equals(kek)).toBe(true);
    await moduleRef.close();
  });
});
