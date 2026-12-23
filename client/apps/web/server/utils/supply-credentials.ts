import { secretNameIsPlain } from "#shared/secrets";

import { listSecrets, unitView } from "./account-service";
import { agency, agencyCall, agencyRoute } from "./agency";
import { readCredentials, secretName } from "./road-credentials";
import { secretFailure, secretSpaceOf } from "./secrets";
import { headSupply } from "./head-supply";
import { fallbackViewOf, supplyAgency } from "./supply";
import { balanceOf } from "./usage";

import type { UnitSupply } from "./head-supply";

import type { SignedIn } from "./accounts";
import type { CredentialView } from "#shared/credentials";
import type { PersonalSupplyKey } from "#shared/supply";
import type { SupplyEdit, SupplyRow, SupplyState, SupplyTable } from "#shared/supply-credentials";
import type { ClaudeAccountView, FallbackView } from "#shared/types";
import type { H3Event } from "h3";

// The one read behind the supply screens' table (docs/web.md, the supply sections): what stands in it, joined from the
// agency's reads, and what the reader may do to each row. A head of a unit is whoever the agency answers that unit's
// supply; the platform's rows are the administrator's, which the relay holds before this is asked.

// What the reads besides the base say of a row, and who is reading it.
interface Known {
  signed: SignedIn;
  writable: boolean;
  accounts: ReadonlyMap<string, ClaudeAccountView>;
  keys: ReadonlyMap<string, PersonalSupplyKey>;
  units: ReadonlyMap<number, UnitSupply | null>;
}

const KEY = "key:";

const keyReference = (key: PersonalSupplyKey): string => `${KEY}${key.id}`;

const holdsOwnLogin = (kind: string): boolean => kind === "directory" || kind === "token";

async function headSupplies(event: H3Event, units: readonly number[]): Promise<Map<number, UnitSupply | null>> {
  return new Map(await Promise.all([...new Set(units)].map(async (unit) => [unit, await headSupply(event, unit)] as const)));
}

function stateOf(enabled: boolean, kind: string, credential: string | null, account: ClaudeAccountView | undefined): SupplyState {
  if (!enabled) return "off";

  const refused = credential === "refused" || credential === "needs-login" || account?.login === "gone";

  if (holdsOwnLogin(kind)) {
    if (account?.login === "none") return "never-signed-in";
    if (refused) return "needs-login";
  } else if (refused) {
    return "refused";
  }

  if (account !== undefined && account.restUntil !== null && account.restUntil * 1000 > Date.now()) return "resting";

  // The agency closes an endpoint account out of balance to every model.
  const balance = kind === "endpoint" ? balanceOf(account?.balance) : null;

  if (balance !== null && balance.amount <= 0) return "spent";

  return holdsOwnLogin(kind) && account?.login === "ending" ? "ending" : "open";
}

function untilOf(state: SupplyState, account: ClaudeAccountView | undefined): number | null {
  if (state === "resting") return account?.restUntil ?? null;

  return state === "ending" ? (account?.loginEndsAt ?? null) : null;
}

function ownEdits(kind: string, orderable: boolean): SupplyEdit[] {
  if (kind === "key") return ["switch", "secret", "remove", ...(orderable ? (["order"] as const) : [])];
  if (kind === "api-key") return ["switch", "secret", "workspace", "remove"];

  return ["switch", "name", "remove", ...(kind === "directory" ? (["sign-in"] as const) : [])];
}

function unitEdits(kind: string, signed: SignedIn, secret: string | null): SupplyEdit[] {
  // A new value is written under the key's secret name, so a key whose name is not told takes none.
  if (kind === "key" || kind === "api-key") return secret === null ? ["switch", "remove"] : ["switch", "value", "remove"];

  return ["switch", "name", "remove", ...(signed.administrator && kind === "directory" ? (["sign-in"] as const) : [])];
}

function platformEdits(kind: string, given: boolean): SupplyEdit[] {
  const signIn: SupplyEdit[] = kind === "directory" ? ["sign-in"] : [];

  if (given) return ["switch", "name", "unit", "remove", ...signIn];

  // The console's change takes no endpoint credential, so an endpoint account's is not offered.
  const credential: SupplyEdit[] = kind === "endpoint" ? [] : ["credential"];
  const workspace: SupplyEdit[] = kind === "api-key" ? ["workspace"] : [];

  return ["switch", "name", ...credential, ...workspace, "unit", "remove", ...signIn];
}

// One credential a road may name, as a row of the table: a unit's editable by its head, a person's own by them.
function credentialRow(one: CredentialView, known: Known): SupplyRow {
  const account = known.accounts.get(one.reference);
  const key = known.keys.get(one.reference);
  const head = one.ownerUnit === null ? null : (known.units.get(one.ownerUnit) ?? null);
  const item = head?.items.find((held) => held.id === (one.reference.startsWith(KEY) ? one.reference.replace(":", "-") : `account-${one.reference}`));
  const kind = account?.credentialKind ?? one.kind;
  const enabled = account?.enabled ?? key?.enabled ?? item?.enabled ?? one.state !== "off";
  const state = stateOf(enabled, kind, one.state, account);
  const ownRow = one.owner === "person";
  const via = head !== null ? "unit" : ownRow && known.writable ? "own" : null;
  const orderable = key !== undefined && [...known.keys.values()].filter((other) => other.road === key.road).length > 1;

  const secret = secretName(account?.keyFile) ?? key?.secret ?? (item?.secret || null);

  return {
    reference: one.reference,
    kind: holdsOwnLogin(kind) ? "login" : "key",
    provider: one.provider,
    name: account?.name ?? item?.name ?? one.name,
    secret,
    owner: one.owner,
    ownerAccount: one.ownerAccount,
    ownerUnit: one.ownerUnit,
    ownerUnitName: one.ownerUnitName,
    place: one.place,
    enabled,
    state,
    until: untilOf(state, account),
    openRequests: null,
    closed: one.closed,
    roads: account?.roads ?? 0,
    credentialKind: kind === "key" ? null : (kind as ClaudeAccountView["credentialKind"]),
    credentialPath: null,
    workspace: account?.workspace ?? null,
    via,
    edits: via === "unit" ? unitEdits(kind, known.signed, secret) : via === "own" ? ownEdits(kind, orderable) : []
  };
}

async function ownTable(event: H3Event, signed: SignedIn, writable: boolean): Promise<SupplyTable> {
  // The reader named: an administrator's read naming no one answers the platform's rows.
  const [held, kept, fallback] = await Promise.all([
    readCredentials(event, null, signed.id),
    supplyAgency<{ items?: PersonalSupplyKey[] }>(event, "GET", "/personal-supply"),
    supplyAgency<Partial<FallbackView>>(event, "GET", "/fallback?owned=true")
  ]);
  const known: Known = {
    signed,
    writable,
    accounts: new Map(fallbackViewOf(fallback, "GET /fallback?owned=true").accounts.map((one) => [one.id, one])),
    keys: new Map((kept.items ?? []).map((one) => [keyReference(one), one])),
    units: await headSupplies(event, held.items.flatMap((one) => (one.ownerUnit === null ? [] : [one.ownerUnit])))
  };
  const refusal = writable ? null : "read-only";

  return { rows: held.items.map((one) => credentialRow(one, known)), adds: { login: refusal, key: refusal } };
}

async function unitTable(event: H3Event, unit: number, signed: SignedIn): Promise<SupplyTable> {
  const held = await readCredentials(event, unit);
  const units = await headSupplies(event, [unit, ...held.items.flatMap((one) => (one.ownerUnit === null ? [] : [one.ownerUnit]))]);
  const known: Known = { signed, writable: false, accounts: new Map(), keys: new Map(), units };
  const here = units.get(unit) ?? null;

  return {
    rows: held.items.map((one) => credentialRow(one, known)),
    adds: { login: "unit-login", key: here === null ? "read-only" : here.open ? null : "organisation-closed" }
  };
}

// An account no person owns, the platform's own or one given to a unit.
async function platformRow(account: ClaudeAccountView): Promise<SupplyRow> {
  const unit = account.unitId ?? null;
  const state = stateOf(account.enabled, account.credentialKind, null, account);

  return {
    reference: account.id,
    kind: holdsOwnLogin(account.credentialKind) ? "login" : "key",
    provider: "claude-code",
    name: account.name,
    secret: secretName(account.keyFile),
    owner: unit === null ? "none" : "unit",
    ownerAccount: null,
    ownerUnit: unit,
    ownerUnitName: unit === null ? null : await unitView(unit).then((read) => read.name, () => null),
    place: account.place,
    enabled: account.enabled,
    state,
    until: untilOf(state, account),
    openRequests: null,
    closed: false,
    roads: account.roads ?? 0,
    credentialKind: account.credentialKind,
    credentialPath: account.credentialPath,
    workspace: account.workspace ?? null,
    via: "platform",
    edits: platformEdits(account.credentialKind, unit !== null)
  };
}

// The providers reading a plain key file the administrator's secret space holds.
async function providerRows(signed: SignedIn): Promise<SupplyRow[]> {
  const space = secretSpaceOf(signed);

  if (space === null) return [];

  const [{ items: providers }, secrets] = await Promise.all([
    agencyCall(agency().GET("/providers")),
    listSecrets(space).catch((error: unknown) => {
      throw secretFailure(error, "secrets.error.read_failed");
    })
  ]);
  const kept = new Set(secrets.map((one) => one.name));

  return providers.flatMap((provider): SupplyRow[] => {
    const file = provider.keyFile;

    if (file === null || !secretNameIsPlain(file) || !kept.has(file)) return [];

    const { quota } = provider;
    // Judged as the agency closes a road: a provider that keeps no balance answers none, whatever it has left.
    const spent = quota.balance !== null && !quota.has;
    const state: SupplyState = !provider.enabled ? "off" : spent ? "spent" : "open";

    return [
      {
        reference: `provider:${provider.name}`,
        kind: "key",
        provider: provider.name,
        name: null,
        secret: file,
        owner: "none",
        ownerAccount: null,
        ownerUnit: null,
        ownerUnitName: null,
        place: null,
        enabled: provider.enabled,
        state,
        until: null,
        openRequests: state === "spent" && quota.requests !== null && quota.requests.left > 0 ? quota.requests.scope : null,
        closed: false,
        roads: 0,
        credentialKind: null,
        credentialPath: null,
        workspace: null,
        via: "provider",
        edits: ["value"]
      }
    ];
  });
}

async function platformTable(event: H3Event, signed: SignedIn): Promise<SupplyTable> {
  const [fallback, providers] = await Promise.all([
    agencyRoute<Partial<FallbackView>>("GET", "/fallback", undefined, {}, event),
    providerRows(signed)
  ]);
  const accounts = fallbackViewOf(fallback, "GET /fallback").accounts.filter((one) => (one.userId ?? null) === null);

  return { rows: [...(await Promise.all(accounts.map(platformRow))), ...providers], adds: { login: "platform-login", key: null } };
}

/** The table at the reader's own node, the platform's or a unit's; `writable` is whether their account settings are
 * theirs to change. */
export async function supplyCredentials(event: H3Event, node: "me" | "platform" | number, signed: SignedIn, writable: boolean): Promise<SupplyTable> {
  if (node === "me") return await ownTable(event, signed, writable);
  if (node === "platform") return await platformTable(event, signed);

  return await unitTable(event, node, signed);
}
