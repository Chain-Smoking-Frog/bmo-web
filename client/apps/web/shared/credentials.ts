// The credentials a row's owner may name on a road (the agency's `docs/supply.md`, 「A road naming a credential」, and
// its `docs/api.md`, 「The credentials a road may name」): its Claude accounts and the gateway roads' keys, each with
// its owner and its state. No secret stands in it.

/** Whose credentials a read answers: the deployment's own rows, a person's or a unit's declarations'. */
export type CredentialHolder = "none" | "person" | "unit";

/** Who owns one credential: a person, a unit, or no one — one only the deployment's own rows name. */
export type CredentialOwner = "none" | "person" | "unit";

/** What a credential can do now. */
export type CredentialState = "open" | "off" | "needs-login" | "refused";

/** One credential a road may name. */
export interface CredentialView {
  // What a road's `account` takes to name it: a Claude account's id, or `key:<id>` for a gateway key.
  reference: string;
  // The road it goes out on: `claude-code` for a Claude account, the gateway road's name for a key.
  provider: string;
  // A Claude account's credential kind (`directory`, `token`, `endpoint`, `api-key`), or `key` for a gateway key.
  kind: string;
  // A Claude account's stored name; none for a key.
  name: string | null;
  // The secret a key is kept under, where the reader may learn it.
  secret?: string;
  // Its place among its owner's credentials of its road.
  place: number | null;
  state: CredentialState;
  owner: CredentialOwner;
  ownerAccount: number | null;
  ownerUnit: number | null;
  // The owning unit's name, none where it is no unit's or the name cannot be read.
  ownerUnitName: string | null;
  // Whether the reader's own supply order keeps them off the source a run on it would take.
  closed: boolean;
}

/** One read of the credentials a row may name. */
export interface CredentialsView {
  holder: CredentialHolder;
  items: CredentialView[];
}
