import { z } from 'zod';
import type { BybitAccountsService, BybitSubMember } from '../bybit/bybit-accounts.service.js';
import { credentialsSchema } from '../credentials/credentials.js';
import type { ProviderAccount } from '../schema/index.js';
import type { ProviderAccountsService } from './provider-accounts.service.js';

/** Входной файл скрипта: мастер-аккаунты и сколько субаккаунтов нужно под каждым. */
export const provisionInputSchema = z
  .object({
    provider: z.literal('bybit'),
    subsPerMaster: z.number().int().min(0).max(20).default(5),
    masters: z
      .array(credentialsSchema.extend({ label: z.string().min(1) }).strict())
      .min(1),
  })
  .strict();

export type ProvisionInput = z.input<typeof provisionInputSchema>;

export type ProvisionResult = {
  master: ProviderAccount;
  subs: ProviderAccount[];
  created: number;
};

const BYBIT_PROVIDER = { code: 'bybit', name: 'Bybit', adapter: 'bybit', mode: 'live' } as const;

/**
 * Идемпотентно: мастер ищется по UID на бирже, субаккаунты досоздаются до `subsPerMaster`.
 * Повторный запуск с тем же файлом ничего не создаёт. Субаккаунты, оставшиеся на бирже
 * без ключа после упавшего запуска, подбираются, а не дублируются.
 */
export async function provisionAccounts(
  deps: { accounts: ProviderAccountsService; bybit: BybitAccountsService },
  rawInput: ProvisionInput,
  log: (message: string) => void = () => {},
): Promise<ProvisionResult[]> {
  const input = provisionInputSchema.parse(rawInput);
  const provider = await deps.accounts.ensureProvider(BYBIT_PROVIDER);

  const results: ProvisionResult[] = [];
  for (const { label, ...credentials } of input.masters) {
    const uid = await deps.bybit.getUid(credentials);
    const master = await deps.accounts.upsertMaster({
      providerId: provider.id,
      externalId: uid,
      label,
      credentials,
    });
    log(`master ${label} (uid ${uid}) → ${master.id}`);

    const subs = await deps.accounts.listSubs(master.id);
    const missing = Math.max(0, input.subsPerMaster - subs.length);

    // Все субаккаунты мастера на бирже — наши. Те, что есть на бирже, но не в БД
    // (прошлый запуск упал на выпуске ключа), берём первыми; новые создаём только на остаток.
    const known = new Set(subs.map((s) => s.externalId));
    let orphans: BybitSubMember[] = [];
    if (missing > 0) {
      const listed = await deps.bybit.listSubMembers(credentials);
      orphans = listed.filter((m) => !known.has(m.externalId));
      log(`  bybit: ${listed.length} sub(s), ${orphans.length} not in db`);
    }

    for (let i = 0; i < missing; i++) {
      const orphan = orphans[i];
      const member = orphan ?? (await deps.bybit.createSubMember(credentials));
      const subCredentials = await deps.bybit.issueSubApiKey(credentials, member.externalId);
      const row = await deps.accounts.insertSub({
        master,
        externalId: member.externalId,
        label: member.username,
        credentials: subCredentials,
      });
      log(
        `  sub ${member.username} (uid ${member.externalId}) → ${row.id}${orphan ? ' [adopted]' : ''}`,
      );
      subs.push(row);
    }
    results.push({ master, subs, created: missing });
  }
  return results;
}
