import { randomBytes, randomUUID } from 'node:crypto';
import { CredentialsCipher } from './credentials-cipher.js';

const newKek = () => Buffer.from(randomBytes(32));
const make = (kek: Buffer<ArrayBuffer> | undefined = newKek()) =>
  new CredentialsCipher({ kek });

const creds = { apiKey: 'key', apiSecret: 'secret' };
const id = randomUUID();

describe('CredentialsCipher', () => {
  it('round-trips credentials', () => {
    const cipher = make();
    expect(cipher.decrypt(id, cipher.encrypt(id, creds))).toEqual(creds);
  });

  it('does not leak plaintext and differs per call', () => {
    const cipher = make();
    const a = cipher.encrypt(id, creds);
    expect(JSON.stringify(a)).not.toContain('secret');
    expect(cipher.encrypt(id, creds)).not.toEqual(a);
  });

  it('stores only apiKey and apiSecret in jsonb', () => {
    expect(Object.keys(make().encrypt(id, creds)).sort()).toEqual(['apiKey', 'apiSecret']);
  });

  it('rejects extra fields in stored jsonb', () => {
    const cipher = make();
    expect(() =>
      cipher.decrypt(id, { ...cipher.encrypt(id, creds), extra: 'x' } as never),
    ).toThrow();
  });

  it('rejects extra fields', () => {
    expect(() => make().encrypt(id, { ...creds, extra: 'x' } as never)).toThrow();
  });

  it('rejects missing fields', () => {
    expect(() => make().encrypt(id, { apiKey: 'key' } as never)).toThrow();
  });

  it('fails with another KEK or tampered payload', () => {
    const payload = make().encrypt(id, creds);
    expect(() => make().decrypt(id, payload)).toThrow();
    const kek = newKek();
    const enc = make(kek).encrypt(id, creds);
    expect(() =>
      make(kek).decrypt(id, { ...enc, apiSecret: enc.apiSecret.slice(0, -2) + 'AA' }),
    ).toThrow();
  });

  it('does not decrypt credentials copied to another account', () => {
    const cipher = make();
    const masterEnc = cipher.encrypt(id, creds);
    expect(() => cipher.decrypt(randomUUID(), masterEnc)).toThrow();
  });

  it('does not decrypt swapped apiKey and apiSecret', () => {
    const cipher = make();
    const enc = cipher.encrypt(id, creds);
    expect(() =>
      cipher.decrypt(id, { apiKey: enc.apiSecret, apiSecret: enc.apiKey }),
    ).toThrow();
  });

  it('requires accountId', () => {
    expect(() => make().encrypt('', creds)).toThrow('accountId');
  });

  it('requires KEK', () => {
    expect(() => new CredentialsCipher({ kek: undefined }).encrypt(id, creds)).toThrow(
      'CREDENTIALS_KEK',
    );
  });
});
