import type { BybitAccountsService } from '../bybit/bybit-accounts.service.js';
import type { Credentials } from '../credentials/credentials.js';
import type { ProviderAccount } from '../schema/index.js';
import type { ProviderAccountsService } from './provider-accounts.service.js';
import { provisionAccounts } from './provision-accounts.js';

/** In-memory замена БД: та же логика поиска мастера по (provider, externalId). */
function fakeAccounts() {
  const rows: ProviderAccount[] = [];
  const keys = new Map<string, Credentials>();
  const make = (patch: Partial<ProviderAccount>): ProviderAccount => ({
    id: `acc-${rows.length + 1}`,
    providerId: 'prov-1',
    parentId: null,
    kind: 'master',
    externalId: '',
    label: '',
    credentialsEnc: null,
    status: 'active',
    createdAt: new Date(),
    ...patch,
  });
  const service = {
    ensureProvider: async () => ({ id: 'prov-1' }),
    upsertMaster: async (input: { externalId: string; label: string; credentials: Credentials }) => {
      let row = rows.find((r) => r.kind === 'master' && r.externalId === input.externalId);
      if (!row) {
        row = make({ externalId: input.externalId, label: input.label });
        rows.push(row);
      }
      keys.set(row.id, input.credentials);
      return row;
    },
    listSubs: async (masterId: string) => rows.filter((r) => r.parentId === masterId),
    insertSub: async (input: {
      master: ProviderAccount;
      externalId: string;
      label: string;
      credentials: Credentials;
    }) => {
      const row = make({
        kind: 'sub',
        parentId: input.master.id,
        externalId: input.externalId,
        label: input.label,
      });
      rows.push(row);
      keys.set(row.id, input.credentials);
      return row;
    },
  };
  return { rows, keys, service: service as unknown as ProviderAccountsService };
}

/** In-memory Bybit: субаккаунты по мастерам; `failKeyFor` — uid, на которых выпуск ключа падает. */
function fakeBybit() {
  let nextUid = 100;
  const members = new Map<string, { externalId: string; username: string }[]>();
  const failKeyFor = new Set<string>();
  const createSubAccount = vi.fn(async (master: Credentials) => {
    const uid = String(nextUid++);
    const member = { externalId: uid, username: `rp${uid}` };
    members.set(master.apiKey, [...(members.get(master.apiKey) ?? []), member]);
    return member;
  });
  const issueSubApiKey = vi.fn(async (_master: Credentials, uid: string) => {
    if (failKeyFor.has(uid)) {
      throw new Error(`key failed for ${uid}`);
    }
    return { apiKey: `k${uid}`, apiSecret: `s${uid}` };
  });
  const service = {
    getUid: async (c: Credentials) => `uid-${c.apiKey}`,
    listSubMembers: async (c: Credentials) => members.get(c.apiKey) ?? [],
    createSubMember: createSubAccount,
    issueSubApiKey,
  };
  return {
    createSubAccount,
    issueSubApiKey,
    failKeyFor,
    service: service as unknown as BybitAccountsService,
  };
}

const input = {
  provider: 'bybit' as const,
  subsPerMaster: 2,
  masters: [
    { label: 'm1', apiKey: 'a', apiSecret: 'x' },
    { label: 'm2', apiKey: 'b', apiSecret: 'y' },
  ],
};

describe('provisionAccounts', () => {
  it('creates masters and the requested number of subs under each', async () => {
    const accounts = fakeAccounts();
    const bybit = fakeBybit();

    const results = await provisionAccounts(
      { accounts: accounts.service, bybit: bybit.service },
      input,
    );

    expect(results.map((r) => r.master.externalId)).toEqual(['uid-a', 'uid-b']);
    expect(results.map((r) => r.subs.length)).toEqual([2, 2]);
    expect(accounts.rows.filter((r) => r.kind === 'sub')).toHaveLength(4);
    // Сабы создаются ключами своего мастера.
    expect(bybit.createSubAccount.mock.calls.map(([c]) => c.apiKey)).toEqual(['a', 'a', 'b', 'b']);
    for (const r of results) {
      expect(r.subs.every((s) => s.parentId === r.master.id)).toBe(true);
    }
  });

  it('is idempotent: second run creates nothing', async () => {
    const accounts = fakeAccounts();
    const bybit = fakeBybit();
    const deps = { accounts: accounts.service, bybit: bybit.service };

    await provisionAccounts(deps, input);
    const second = await provisionAccounts(deps, input);

    expect(bybit.createSubAccount).toHaveBeenCalledTimes(4);
    expect(second.map((r) => r.created)).toEqual([0, 0]);
    expect(accounts.rows).toHaveLength(6);
  });

  it('tops up subs when subsPerMaster grows', async () => {
    const accounts = fakeAccounts();
    const bybit = fakeBybit();
    const deps = { accounts: accounts.service, bybit: bybit.service };

    await provisionAccounts(deps, input);
    const second = await provisionAccounts(deps, { ...input, subsPerMaster: 3 });

    expect(second.map((r) => r.created)).toEqual([1, 1]);
    expect(second.map((r) => r.subs.length)).toEqual([3, 3]);
  });

  it('adopts a sub left without key by a failed run instead of creating a new one', async () => {
    const accounts = fakeAccounts();
    const bybit = fakeBybit();
    const deps = { accounts: accounts.service, bybit: bybit.service };
    const one = { ...input, masters: [input.masters[0]!] };

    // Первый запуск: первый саб создан на бирже, но ключ не выпустился.
    bybit.failKeyFor.add('100');
    await expect(provisionAccounts(deps, one)).rejects.toThrow('key failed for 100');
    expect(accounts.rows.filter((r) => r.kind === 'sub')).toHaveLength(0);

    // Повтор: uid 100 подобран, создан только один новый.
    bybit.failKeyFor.clear();
    const [result] = await provisionAccounts(deps, one);

    expect(bybit.createSubAccount).toHaveBeenCalledTimes(2);
    expect(result!.subs.map((s) => s.externalId)).toEqual(['100', '101']);
  });

  it('does not create more subs on Bybit while key issuing keeps failing', async () => {
    const accounts = fakeAccounts();
    const bybit = fakeBybit();
    const deps = { accounts: accounts.service, bybit: bybit.service };
    const one = { ...input, masters: [input.masters[0]!] };

    bybit.failKeyFor.add('100');
    await expect(provisionAccounts(deps, one)).rejects.toThrow();
    await expect(provisionAccounts(deps, one)).rejects.toThrow();
    await expect(provisionAccounts(deps, one)).rejects.toThrow();

    expect(bybit.createSubAccount).toHaveBeenCalledTimes(1);
  });

  it('rejects input with unknown fields or empty keys', async () => {
    const accounts = fakeAccounts();
    const bybit = fakeBybit();
    const deps = { accounts: accounts.service, bybit: bybit.service };

    await expect(
      provisionAccounts(deps, { ...input, masters: [{ label: 'm', apiKey: '', apiSecret: 'x' }] }),
    ).rejects.toThrow();
    await expect(
      provisionAccounts(deps, { ...input, extra: 1 } as typeof input),
    ).rejects.toThrow();
  });
});
