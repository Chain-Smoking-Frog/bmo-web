import { loginNumbers, loginText } from "#shared/claude-logins";

import { movedOrder } from "./agents";
import { roadLabel } from "./supply";

import type { SupplyAddRefusal, SupplyRow } from "#shared/supply-credentials";
import type { ClaudeCredentialKind } from "#shared/types";
import type { Translate } from "#shared/wording";

// The logins-and-keys table's rows as a person reads them and the calls that change them (docs/web.md, the supply
// sections): a row's `via` chooses the route, and a save sends only what was changed.

/** One call a change makes. */
export interface SupplyRequest {
  url: string;
  method: "POST" | "PATCH" | "DELETE";
  body?: Record<string, unknown>;
}

/** The owner choice of a platform account given to no unit; a unit's choice is its id. */
export const NO_UNIT = "none";

/** What a row's settings hold, each field standing only where the row's `edits` take it. */
export interface SupplyForm {
  name: string;
  secret: string;
  // A key's new value, typed once.
  value: string;
  workspace: string;
  unit: string;
  kind: ClaudeCredentialKind | null;
  path: string;
  keyFile: string;
  // The gateway keys of the row's provider, by reference, in the order they are walked.
  order: string[];
}

/** The road a row or a choice of provider is said by: Claude for Claude Code. */
export function providerWord(t: Translate, provider: string): string {
  return roadLabel(t, provider === "claude-code" ? "claude" : provider);
}

/** Each login's number among its owner's, so no two read alike. A unit's login keeps its stored name, so it is called
 * the same wherever a table holds it. */
export function supplyNumbers(rows: readonly Pick<SupplyRow, "reference" | "kind" | "name" | "ownerAccount" | "ownerUnit">[]): Map<string, number> {
  return loginNumbers(rows.flatMap((row) => (row.kind === "login" && row.name !== null && row.ownerUnit === null ? [{ id: row.reference, name: row.name, userId: row.ownerAccount }] : [])));
}

/** Why a kind cannot be added, as the pack says it. */
export const ADD_REFUSALS: Readonly<Record<SupplyAddRefusal, string>> = {
  "unit-login": "supply.label.add_own_login",
  "platform-login": "supply.label.add_own_login",
  "organisation-closed": "supply.label.add_closed",
  "read-only": "supply.label.add_read_only"
};

/** A row's name: a login by its owner's name for it or its number, a key by its secret, one whose secret the reader
 * may not learn by its provider and place. */
export function supplyName(t: Translate, row: SupplyRow, numbers: ReadonlyMap<string, number>): string {
  if (row.kind === "login") return loginText(t, row.name ?? row.reference, numbers.get(row.reference));

  return row.secret ?? t("supply.label.api_key_numbered", { provider: providerWord(t, row.provider), place: row.place ?? "" }).trim();
}

/** The reader's own gateway keys that share a row's provider, in the order they are walked. */
export function orderedKeys(rows: readonly SupplyRow[], row: SupplyRow): SupplyRow[] {
  return rows
    .filter((one) => one.via === "own" && one.credentialKind === null && one.provider === row.provider)
    .sort((one, other) => (one.place ?? 0) - (other.place ?? 0));
}

/** Whether another account of the same owner already stands under the name. */
export function nameTaken(rows: readonly SupplyRow[], row: SupplyRow, name: string): boolean {
  const asked = name.trim();

  return asked !== "" && rows.some(
    (one) => one.reference !== row.reference && one.credentialKind !== null && one.ownerAccount === row.ownerAccount && one.ownerUnit === row.ownerUnit && one.name === asked
  );
}

/** A row's settings as they open; `label` is what the row is called, which a person's or a unit's login is named
 * from, the stored name standing only where the platform's account is edited. */
export function openedForm(row: SupplyRow, label: string, rows: readonly SupplyRow[]): SupplyForm {
  return {
    name: row.via === "platform" ? (row.name ?? "") : label,
    secret: row.secret ?? "",
    value: "",
    workspace: row.workspace ?? "",
    unit: row.ownerUnit === null ? NO_UNIT : String(row.ownerUnit),
    kind: row.credentialKind,
    path: row.credentialPath ?? "",
    keyFile: row.secret ?? "",
    order: orderedKeys(rows, row).map((one) => one.reference)
  };
}

const post = (url: string, body: Record<string, unknown>): SupplyRequest => ({ url, method: "POST", body });
const patch = (url: string, body: Record<string, unknown>): SupplyRequest => ({ url, method: "PATCH", body });

const personalKey = (reference: string): string => `/api/supply/personal/${encodeURIComponent(reference.replace(/^key:/, ""))}`;

function unitItem(row: SupplyRow): string {
  const item = row.reference.startsWith("key:") ? row.reference.replace(":", "-") : `account-${row.reference}`;

  return `/api/organization/units/${row.ownerUnit}/supply/keys/${encodeURIComponent(item)}`;
}

// The route a change to a Claude account is asked on, the reader's own or the platform's.
const accounts = (row: SupplyRow, action: string, body: Record<string, unknown> = {}): SupplyRequest =>
  post(row.via === "own" ? "/api/supply/logins" : "/api/fallback", { action, account: row.reference, ...body });

const isOwnKey = (row: SupplyRow): boolean => row.via === "own" && row.credentialKind === null;

/** The call a row's switch makes; none for a provider's key, which is switched with its provider. */
export function switchRequest(row: SupplyRow, enabled: boolean): SupplyRequest | null {
  if (row.via === null || row.via === "provider") return null;
  if (row.via === "unit") return patch(unitItem(row), { enabled });

  return isOwnKey(row) ? patch(personalKey(row.reference), { enabled }) : accounts(row, "set-account-enabled", { enabled });
}

export function removeRequest(row: SupplyRow): SupplyRequest {
  if (row.via === "unit") return { url: unitItem(row), method: "DELETE" };

  return isOwnKey(row) ? { url: personalKey(row.reference), method: "DELETE" } : accounts(row, "remove-account");
}

const changed = (before: string, now: string): boolean => before.trim() !== now.trim();

// The places that turn `from` into `to`, asked front to back: each move shifts the keys behind it, so the list is
// walked as the agency rewrites it.
function moves(from: readonly string[], to: readonly string[]): SupplyRequest[] {
  let standing = [...from];
  const asked: SupplyRequest[] = [];

  to.forEach((reference, at) => {
    if (standing[at] === reference) return;

    asked.push(patch(personalKey(reference), { place: at + 1 }));
    standing = movedOrder(standing, standing.indexOf(reference), at);
  });

  return asked;
}

// A platform account's edit: its secret and workspace are taken only beside the kind of an API key, and each travels
// only where changed, so an untouched one stays as the agency holds it.
function platformEdit(opened: SupplyForm, form: SupplyForm): Record<string, unknown> {
  const edit: Record<string, unknown> = {};

  if (changed(opened.name, form.name)) edit.name = form.name.trim();
  if (form.kind !== opened.kind) edit.kind = form.kind;
  if (changed(opened.path, form.path)) edit.path = form.path.trim();

  if (form.kind === "api-key") {
    if (changed(opened.keyFile, form.keyFile)) edit.keyFile = form.keyFile.trim();
    if (changed(opened.workspace, form.workspace)) edit.workspace = form.workspace.trim();
    if (edit.keyFile !== undefined || edit.workspace !== undefined) edit.kind = form.kind;
  }

  if (form.unit !== opened.unit) edit.unitId = form.unit === NO_UNIT ? null : Number(form.unit);

  return edit;
}

function ownEdit(opened: SupplyForm, form: SupplyForm): Record<string, unknown> {
  const edit: Record<string, unknown> = {};

  if (changed(opened.name, form.name)) edit.name = form.name.trim();
  if (changed(opened.secret, form.secret)) edit.keyFile = form.secret;
  if (changed(opened.workspace, form.workspace)) edit.workspace = form.workspace.trim();

  return edit;
}

/** The calls that save what a row's settings changed, in the order they are made. */
export function saveRequests(row: SupplyRow, opened: SupplyForm, form: SupplyForm): SupplyRequest[] {
  const value = form.value.trim();

  if (row.via === "provider") return value === "" ? [] : [post("/api/secrets", { name: row.secret, value, replace: true })];

  if (row.via === "unit") {
    const asked: SupplyRequest[] = [];

    if (changed(opened.name, form.name)) asked.push(patch(unitItem(row), { name: form.name.trim() }));
    if (value !== "") {
      asked.push(post(`/api/organization/units/${row.ownerUnit}/secrets`, { name: row.secret, value, replace: true }));
      // Turning a key that is on to on again lifts the refusal its old value left.
      if (row.enabled) asked.push(patch(unitItem(row), { enabled: true }));
    }

    return asked;
  }

  if (isOwnKey(row)) {
    const secret = changed(opened.secret, form.secret) ? [patch(personalKey(row.reference), { secret: form.secret })] : [];

    return [...secret, ...moves(opened.order, form.order)];
  }

  const edit = row.via === "own" ? ownEdit(opened, form) : platformEdit(opened, form);

  if (Object.keys(edit).length === 0) return [];

  // The agency writes a workspace before the credential, and only on an API-key account, so one given with the change
  // into an API key follows that change in a call of its own.
  if (opened.kind !== "api-key" && edit.kind === "api-key" && edit.workspace !== undefined) {
    const { workspace, ...first } = edit;

    return [accounts(row, "update-account", first), accounts(row, "update-account", { kind: edit.kind, workspace })];
  }

  return [accounts(row, "update-account", edit)];
}

/** The route a row's sign-in is asked on: the reader's own supply for their own login and a new one, the console's
 * sign-in for a unit's and the platform's. */
export function signInRoute(row: Pick<SupplyRow, "via"> | null): string {
  return row === null || row.via === "own" ? "/api/supply/signin" : "/api/claude-logins";
}

/** A sign-in's start, of a standing login by its id, or of a new one naming nothing. */
export function signInStart(row: Pick<SupplyRow, "reference" | "via"> | null): SupplyRequest {
  return post(signInRoute(row), row === null ? {} : { account: row.reference });
}

/** The pasted code handed to the sign-in under way. */
export function signInCode(route: string, login: string, code: string): SupplyRequest {
  return post(`${route}/${encodeURIComponent(login)}/code`, { code: code.trim() });
}

/** What the add's key form holds: the road, and the secret picked, the name and value typed, or the provider's key
 * file, whichever the node asks for. */
export interface SupplyKeyAsk {
  road: string;
  secret: string;
  name: string;
  value: string;
  keyFile: string;
}

export function addKeyRequest(node: "me" | "platform" | number, ask: SupplyKeyAsk): SupplyRequest {
  if (node === "platform") return post("/api/secrets", { name: ask.keyFile, value: ask.value.trim(), replace: true });
  if (typeof node === "number") {
    const road = ask.road === "claude" ? "claude-code" : ask.road;

    return post(`/api/organization/units/${node}/supply/keys`, { road, name: ask.name.trim(), value: ask.value });
  }
  // An Anthropic API key of one's own is a Claude account of theirs, handed the secret's name alone.
  if (ask.road === "claude") return post("/api/supply/logins", { action: "add-account", keyFile: ask.secret });

  return post("/api/supply/personal", { road: ask.road, secret: ask.secret });
}
