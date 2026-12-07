import { wording } from "#shared/wording";

import { agencyRoute } from "./agency";
import { unitView } from "./account-service";

import type { CredentialHolder, CredentialOwner, CredentialState, CredentialView, CredentialsView } from "#shared/credentials";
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
