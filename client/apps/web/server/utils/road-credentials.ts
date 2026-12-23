import { wording } from "#shared/wording";

import { agencyRoute } from "./agency";
import { unitView } from "./account-service";
import { headSupply } from "./head-supply";
import { fallbackViewOf, supplyAgency } from "./supply";

import type { CredentialHolder, CredentialOwner, CredentialState, CredentialView, CredentialsView } from "#shared/credentials";
import type { PersonalSupplyKey } from "#shared/supply";
import type { ClaudeAccountView, FallbackView } from "#shared/types";
import type { H3Event } from "h3";

// The credentials a row's owner may name on a road, read as the signed-in caller (the agency's `docs/api.md`, 「The
// credentials a road may name」): the caller's own rows' without a unit, a unit's declarations' with one, which the
// agency answers its heads alone. Each owning unit is named for the reader, and the agency's English sentence on a
// credential the caller's supply order closes is read as whether it is closed, which the screen words itself.

interface HeldCredential {
  reference: string;
  provider: string;
  kind: string;
  name: string | null;
  place: number | null;
  state: CredentialState;
  owner: CredentialOwner;
  ownerAccount: number | null;
  ownerUnit: number | null;
  closed: string | null;
}

/** The unit or the account a read names: a positive whole number, none where the query names none. */
export function credentialsIdOf(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;

  const unit = Number(value);

  if (!Number.isInteger(unit) || unit <= 0) throw fail(400, wording("common.error.bad_action"));

  return unit;
}

/** Every credential the caller's rows, a person's rows by `account`, or the unit's declarations, may name on a road;
 * the agency judges who may read which. */
export async function readCredentials(event: H3Event, unit: number | null, account: number | null = null): Promise<CredentialsView> {
  const path = unit !== null ? `/credentials?unit=${unit}` : account !== null ? `/credentials?account=${account}` : "/credentials";
  const held = await agencyRoute<{ holder: CredentialHolder; items: HeldCredential[] }>("GET", path, undefined, {}, event);
  const units = [...new Set(held.items.flatMap((one) => (one.ownerUnit === null ? [] : [one.ownerUnit])))];
  const names = new Map(await Promise.all(units.map(async (one) => [one, await unitView(one).then((read) => read.name, () => null)] as const)));

  return {
    holder: held.holder,
    items: held.items.map((one): CredentialView => ({
      reference: one.reference,
      provider: one.provider,
      kind: one.kind,
      name: one.name ?? null,
      place: one.place ?? null,
      state: one.state,
      owner: one.owner,
      ownerAccount: one.ownerAccount ?? null,
      ownerUnit: one.ownerUnit ?? null,
      ownerUnitName: one.ownerUnit === null ? null : (names.get(one.ownerUnit) ?? null),
      closed: typeof one.closed === "string" && one.closed !== ""
    }))
  };
}

/** A secret by its name alone: the fallback answers an account's key as the file it stands in. */
export const secretName = (file: string | null | undefined): string | null => file?.split("/").pop() || null;

// The accounts the agency answers, the signed-in one's own or, to the administrator, the platform's; none to anyone else.
async function fallbackAccounts(event: H3Event, path: "/fallback" | "/fallback?owned=true"): Promise<ClaudeAccountView[]> {
  try {
    return fallbackViewOf(await supplyAgency<Partial<FallbackView>>(event, "GET", path), `GET ${path}`).accounts;
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode === 403) return [];

    throw error;
  }
}

/** The read with each key's secret named where the reader may learn it, as the supply table names them: their own keys,
 * a unit's to its head, and the platform's accounts to the administrator. */
export async function nameCredentials(event: H3Event, read: CredentialsView): Promise<CredentialsView> {
  const keys = read.items.filter((one) => one.reference.startsWith("key:"));
  const accounts = read.items.filter((one) => one.kind === "api-key");

  if (keys.length === 0 && accounts.length === 0) return read;

  const owned = (items: CredentialView[], owner: CredentialOwner): boolean => items.some((one) => one.owner === owner);
  const units = [...new Set([...keys, ...accounts].flatMap((one) => (one.ownerUnit === null ? [] : [one.ownerUnit])))];
  const [ownKeys, ownAccounts, platform, held] = await Promise.all([
    owned(keys, "person") ? supplyAgency<{ items?: PersonalSupplyKey[] }>(event, "GET", "/personal-supply") : null,
    owned(accounts, "person") ? fallbackAccounts(event, "/fallback?owned=true") : [],
    owned(accounts, "none") ? fallbackAccounts(event, "/fallback") : [],
    Promise.all(units.map((unit) => headSupply(event, unit)))
  ]);
  const secrets = new Map<string, string | null>([
    ...(ownKeys?.items ?? []).map((one) => [`key:${one.id}`, one.secret] as const),
    ...[...ownAccounts, ...platform].map((one) => [one.id, secretName(one.keyFile)] as const),
    // A unit's item is `key-<n>` for the reference `key:<n>`, and `account-<id>` for an account.
    ...held.flatMap((supply) => (supply?.items ?? []).map((one) => [one.id.replace(/^key-/, "key:").replace(/^account-/, ""), one.secret] as const))
  ]);
  const named = new Set([...keys, ...accounts].map((one) => one.reference));

  return {
    ...read,
    items: read.items.map((one) => {
      const secret = named.has(one.reference) ? secrets.get(one.reference) : null;

      return secret ? { ...one, secret } : one;
    })
  };
}
