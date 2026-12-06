import { wording } from "#shared/wording";

import { chainEntry, resolveChain, setChainDelegation, setChainValue } from "./account-service";
import { fail } from "./fail";
import { callerOf } from "./organization";
import { unitNamed } from "./chain-names";

import type { SignedIn } from "./accounts";
import type { AccountsRule, AccountsRuleView, ChainDelegation } from "#shared/organisation-supply";

// The personal-account rule (docs/accounts.md, 「The personal-account rule」): the account service's narrowing kind,
// read and written on the chain's own routes as the signed-in login, so who writes a link and a lock above it are
// the account service's word. Its value is the kinds of account the people below may run on.

const KIND = "supply.accounts";
const OWN = "personal";
const SHARED = "shared";

/** Whether a word names a rule a link may write. */
export function isAccountsRule(value: unknown): value is Exclude<AccountsRule, "none"> {
  return value === "both" || value === "shared" || value === "personal";
}

// The rule a chain value names; a value that is no list is the kind's default, both.
function ruleOf(value: unknown): AccountsRule {
  if (!Array.isArray(value)) return "both";

  const own = value.includes(OWN);
  const shared = value.includes(SHARED);

  if (own && shared) return "both";
  if (shared) return "shared";

  return own ? "personal" : "none";
}

function valueOf(rule: Exclude<AccountsRule, "none">): string[] {
  return rule === "both" ? [OWN, SHARED] : [rule === "shared" ? SHARED : OWN];
}

// What two rules leave together.
function narrowed(one: AccountsRule, other: AccountsRule): AccountsRule {
  const kinds = (rule: AccountsRule): string[] => (rule === "none" ? [] : rule === "both" ? [OWN, SHARED] : [rule === "shared" ? SHARED : OWN]);
  const both = kinds(one).filter((kind) => kinds(other).includes(kind));

  return ruleOf(both);
}

/** The rule as it stands at a link, `platform` or `unit:{id}`. */
export async function accountsRuleAt(link: string, signed: SignedIn): Promise<AccountsRuleView> {
  const entry = await chainEntry(KIND, link, callerOf(signed));
  const own = entry.value === undefined || entry.value === null ? null : ruleOf(entry.value);
  let above: AccountsRule = "both";

  if (link !== "platform") {
    const unit = Number(link.slice("unit:".length));
    const resolved = await resolveChain(KIND, { unit }, link);

    above = resolved.layers.filter((layer) => layer.link !== link).reduce<AccountsRule>((left, layer) => narrowed(left, ruleOf(layer.value)), "both");
  }

  return {
    stands: own === null ? above : narrowed(above, own),
    above,
    own,
    delegation: entry.delegation,
    writable: entry.writable,
    lockedBy: entry.lockedBy ?? null,
    locker: await unitNamed(entry.lockedBy)
  };
}

/** The rule written at a link, null to follow above, and its delegation set, either or both. */
export async function changeAccountsRule(link: string, change: { rule?: Exclude<AccountsRule, "none"> | null; delegation?: ChainDelegation }, signed: SignedIn): Promise<void> {
  if (change.rule === undefined && change.delegation === undefined) throw fail(400, wording("organization.error.bad_request"));

  const caller = callerOf(signed);

  if (change.rule !== undefined) await setChainValue(KIND, link, change.rule === null ? null : valueOf(change.rule), caller);
  if (change.delegation !== undefined) await setChainDelegation(KIND, link, change.delegation, caller);
}
