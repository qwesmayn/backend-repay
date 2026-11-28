import { randomBytes } from 'node:crypto';
import { CredentialsCipher } from './credentials-cipher.js';

const newKek = () => Buffer.from(randomBytes(32));
const make = (kek: Buffer<ArrayBuffer> | undefined = newKek()) =>
  new CredentialsCipher({ kek });

const creds = { apiKey: 'key', apiSecret: 'secret' };

describe('CredentialsCipher', () => {
  it('round-trips credentials', () => {
    const cipher = make();
    expect(cipher.decrypt(cipher.encrypt(creds))).toEqual(creds);
  });

  it('does not leak plaintext and differs per call', () => {
    const cipher = make();
    const a = cipher.encrypt(creds);
    expect(JSON.stringify(a)).not.toContain('secret');
    expect(cipher.encrypt(creds)).not.toBe(a);
  });

  it('stores only apiKey and apiSecret in jsonb', () => {
    expect(Object.keys(make().encrypt(creds)).sort()).toEqual(['apiKey', 'apiSecret']);
  });

  it('rejects extra fields in stored jsonb', () => {
    const cipher = make();
    expect(() => cipher.decrypt({ ...cipher.encrypt(creds), extra: 'x' } as never)).toThrow();
  });

  it('rejects extra fields', () => {
    expect(() =>
      make().encrypt({ ...creds, extra: 'x' } as never),
    ).toThrow();
  });

  it('rejects missing fields', () => {
    expect(() => make().encrypt({ apiKey: 'key' } as never)).toThrow();
  });

  it('fails with another KEK or tampered payload', () => {
    const payload = make().encrypt(creds);
    expect(() => make().decrypt(payload)).toThrow();
    const kek = newKek();
    const enc = make(kek).encrypt(creds);
    expect(() =>
      make(kek).decrypt({ ...enc, apiSecret: enc.apiSecret.slice(0, -2) + 'AA' }),
    ).toThrow();
  });

  it('requires KEK', () => {
    expect(() => new CredentialsCipher({ kek: undefined }).encrypt(creds)).toThrow('CREDENTIALS_KEK');
  });
});
