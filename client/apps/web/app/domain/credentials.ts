import { loginNumbers, loginText } from "#shared/claude-logins";

import { roadLabel } from "./supply";
import { untilText } from "./usage";

import type { CredentialHolder, CredentialOwner, CredentialView } from "#shared/credentials";
import type { SupplyState } from "#shared/supply-credentials";
import type { Translate } from "#shared/wording";

// The credentials a road may name as a person reads them (docs/web.md, 「Agent management screen」, an agent's roads,
// and 「System and organisation」, the supply tab): each by its label, its kind, its owner and its state, in the pack's
// words.

/** The provider a Claude account goes out on, the one road whose credentials are accounts rather than keys. */
export const CLAUDE_CODE = "claude-code";

/** The provider a row or a choice is said by: Claude for Claude Code and for an Anthropic API key, the supply's own
 * word for a gateway road. */
export function providerWord(t: Translate, provider: string): string {
  return roadLabel(t, provider === CLAUDE_CODE || provider === "anthropic" ? "claude" : provider);
}

/** Each Claude login's number, counted once over the logins of the read that hold one, so no two read alike: a person's
 * own, and the platform's in the platform's own read. Every other keeps its stored name. */
export function credentialNumbers(items: readonly CredentialView[], holder: CredentialHolder): Map<string, number> {
  const logins = items.flatMap((one) => {
    if (one.provider !== CLAUDE_CODE || one.kind === "api-key" || one.name === null) return [];
    if (one.owner === "person") return [{ id: one.reference, name: one.name, userId: one.ownerAccount }];
    if (one.owner === "none" && holder === "none") return [{ id: one.reference, name: one.name, userId: null }];

    return [];
  });

  return loginNumbers(logins);
}

/** A credential's label: a key by its secret where the reader may learn it, a Claude login by its number in the read,
 * an API key account by its name, any other gateway key as its provider's key at its place — the provider left out
 * where the screen already names it. */
export function credentialLabel(t: Translate, one: CredentialView, numbers: ReadonlyMap<string, number>, withProvider = true): string {
  if (one.secret !== undefined) return one.secret;
  if (one.provider === CLAUDE_CODE) return loginText(t, one.name ?? one.reference, numbers.get(one.reference));

  const place = one.place === null ? "" : String(one.place);

  return withProvider ? t("supply.label.api_key_numbered", { provider: providerWord(t, one.provider), place }).trim() : t("supply.label.credential_key_short", { place }).trim();
}

/** Whose it is: the reader's own, a unit's by its name, or no one's. */
export function credentialOwner(t: Translate, one: Pick<CredentialView, "owner" | "ownerUnitName">): string {
  if (one.owner === "person") return t("supply.label.owner_own");
  if (one.owner === "unit") return one.ownerUnitName === null ? t("supply.label.owner_unit") : t("supply.label.owner_unit_named", { name: one.ownerUnitName });

  return t("supply.label.owner_none");
}

// The source a run on a credential of each owner takes, which the reader's supply order may close.
const OWNER_SOURCES: Readonly<Record<CredentialOwner, string>> = {
  person: "supply.label.source_personal",
  unit: "supply.label.source_organisation",
  none: "supply.label.source_none"
};

/** What it can do now, with the tone its words stand in; a login about to end says how long it has, counted from
 * `nowSeconds`. */
export function credentialState(t: Translate, one: { state: SupplyState; until?: number | null }, nowSeconds = 0): { label: string; tone: string } {
  if (one.state === "off") return { label: t("supply.label.login_off"), tone: "text-muted" };
  if (one.state === "refused") return { label: t("supply.label.refused"), tone: "text-error" };
  if (one.state === "needs-login") return { label: t("supply.label.login_needed"), tone: "text-error" };
  if (one.state === "never-signed-in") return { label: t("supply.label.login_none"), tone: "text-error" };
  if (one.state === "spent") return { label: t("supply.label.balance_spent"), tone: "text-error" };
  if (one.state === "resting") return { label: t("supply.label.usage_exhausted"), tone: "text-warning" };

  if (one.state === "ending") {
    const left = (one.until ?? nowSeconds) - nowSeconds;

    return { label: left > 0 ? t("agents.label.login_expires", { time: untilText(t, left) }) : t("supply.label.login_needed"), tone: "text-warning" };
  }

  return { label: t("supply.label.usable"), tone: "text-success" };
}

// The pack's words for what a row out of balance still takes, by the agency's word for it.
const OPEN_REQUESTS: Readonly<Record<string, string>> = { "free-models": "supply.label.free_models_open" };

/** What a row out of balance still takes, empty where it takes nothing the pack has words for. */
export function openRequestsText(t: Translate, scope: string | null): string {
  const key = scope === null ? undefined : OPEN_REQUESTS[scope];

  return key === undefined ? "" : t(key);
}

/** Why a road may not go out on it, none where it may: its state, else the source the reader's supply order keeps
 * them off. */
export function credentialReason(t: Translate, one: { state: SupplyState; closed: boolean; owner: CredentialOwner }): string | null {
  if (one.state !== "open") return credentialState(t, one).label;
  if (one.closed) return t("supply.label.credential_closed", { source: t(OWNER_SOURCES[one.owner]) });

  return null;
}
