// The one table of the logins and keys runs go out on (docs/web.md, the supply sections): a subscription login or an
// API key a row, with what the reader may do to it. No secret value stands in any shape here: a row names a secret.

import type { CredentialOwner } from "./credentials";
import type { ClaudeCredentialKind } from "./types";

export type SupplyKind = "login" | "key";

/** What a row can do now. */
export type SupplyState = "open" | "off" | "needs-login" | "never-signed-in" | "ending" | "resting" | "refused" | "spent";

/** The route a change to a row is asked on: the reader's own supply, a unit's, the platform's accounts or a
 * provider's key file. */
export type SupplyVia = "own" | "unit" | "platform" | "provider";

/** One thing the reader may do to a row. */
export type SupplyEdit = "switch" | "name" | "secret" | "value" | "workspace" | "order" | "credential" | "unit" | "sign-in" | "remove";

/** Why a kind cannot be added where the table stands; null where it can. */
export type SupplyAddRefusal = "unit-login" | "platform-login" | "organisation-closed" | "read-only";

export interface SupplyRow {
  // A Claude account's id, `key:<id>` for a gateway key, `provider:<name>` for a provider's key.
  reference: string;
  kind: SupplyKind;
  // The road it goes out on, or the provider a key file belongs to.
  provider: string;
  // A Claude account's stored name; none for a key.
  name: string | null;
  // The secret a key stands under by its name, none where the reader may not learn it or the row is a login.
  secret: string | null;
  owner: CredentialOwner;
  ownerAccount: number | null;
  ownerUnit: number | null;
  ownerUnitName: string | null;
  // Its place among its owner's credentials of its road.
  place: number | null;
  enabled: boolean;
  state: SupplyState;
  // When a resting row opens again, or an ending login ends, in seconds.
  until: number | null;
  // What a row out of balance still takes, by the agency's word for it (`free-models`); null where it takes nothing.
  openRequests: string | null;
  // Whether the reader's own supply order keeps them off the source a run on it would take.
  closed: boolean;
  // How many roads of supervisors and agents name it.
  roads: number;
  credentialKind: ClaudeCredentialKind | null;
  // The path a platform account is reached by; none on every other row.
  credentialPath: string | null;
  workspace: string | null;
  via: SupplyVia | null;
  edits: SupplyEdit[];
}

export interface SupplyTable {
  rows: SupplyRow[];
  adds: { login: SupplyAddRefusal | null; key: SupplyAddRefusal | null };
}
