// Supply: where a run goes out and what pays for it (docs/web.md, the supply sections). The account service holds the
// order, the allowances, the usage and the balances; the agency holds a person's own logins and keys. No credential and no
// secret value stands in any shape here — what a screen learns of a key is its name, and of a login the path it is
// reached by. Field names follow the service's wire shape: camelCase, as every other route of it.

/** The sources a person's runs go out on, keyed as the service keys them: their own credential, and their
 * organisation's, which the delegation chain opens. `stop` is the closed end of every order, last wherever an order is
 * answered. No source is the platform's. */
export type SupplySource = "personal" | "organisation" | "stop";

/** Which layer closed a source to the reader, as the service says it. */
export type SupplyReason = "blocked-by-organisation" | "blocked-by-administrator";

/** One source as the reader's own view stands it: whether it is open to them, and which layer closed it where not. */
export interface SupplySourceState {
  source: SupplySource;
  allowed: boolean;
  reason?: SupplyReason;
}

/** What went out this month on one source. */
export interface SupplyUsage {
  source: SupplySource;
  credits: number;
  costMicros: number;
}

/** The reader's own supply view (`GET /api/supply/me`). */
export interface SupplyMe {
  // The resolved order, the organisation's own supply after the person's own where it stands open, `stop` last.
  order: SupplySource[];
  sources: SupplySourceState[];
  usage: SupplyUsage[];
}

/** The plan an organisation stands on, as the supply read carries it. */
export interface SupplyPlanInfo {
  name: string;
  price: number;
  scope: string;
  period: string;
  includedCredits: number | null;
  creditsUsable: boolean;
}

/** What one member of a unit cost this month on one source, the member named by their id. */
export interface SupplyMemberUsage {
  user: string;
  source: SupplySource;
  credits: number;
}

/** What a credit wallet holds. */
export interface SupplyWallet {
  balance: number;
  reserved: number;
  debt: number;
}

/** A unit's supply (`GET /api/supply/org/{unit}`). Its wallet and usage answer only to a reader who holds the unit's
 * credits; the plan only to one who holds its subscription — a reader who holds the other standing reads those parts
 * as none. */
export interface SupplyOrgView {
  plan: SupplyPlanInfo | null;
  wallet: SupplyWallet | null;
  usage: SupplyMemberUsage[];
}

/** A person as their own providers and their order stand (`GET /api/supply/user/{user}`). Where the agency names no
 * personal supply for the person because the deployment names no agency, the read is refused `no-agency` and the tab
 * says so in one line. */
export interface SupplyUserView {
  // The roads the person's own credentials serve — names alone, never a credential, never a secret's value.
  providers: string[];
  order: SupplySource[];
}

/** The platform's money settings (`GET /api/supply/platform`): the credits a US dollar is, the size of one
 * reservation, and whether a spent source refuses a run. */
export interface SupplyPlatformView {
  creditsPerDollar: number;
  reservationCredits: number;
  enforce: boolean;
}

/** A membership plan the platform sells, read whole (`GET /api/supply/plans`), newest first. */
export interface SupplyPlanEntry {
  id: number;
  name: string;
  // Whole won.
  price: number;
  scope: "personal" | "organisation";
  // `day`, `week`, `month` or `year`.
  period: string;
  // The amount quota the plan carries for its supply action; null where it includes none.
  includedCredits: number | null;
  creditsUsable: boolean;
}

/** One entry of the credits ledger: the owner is named by kind and number, as the ledger keeps them. */
export interface SupplyLedgerEntry {
  id: number;
  at: number;
  ownerKind: string;
  ownerId: number;
  // sumida's ledger kind: `grant`, `consume`, `reserve`, `capture` and the rest.
  kind: string;
  amount: number;
  debtChange: number;
  balanceAfter: number;
  words: string | null;
}

/** A page of the ledger, newest first, `next` the place to ask the page after from. */
export interface SupplyLedgerPage {
  entries: SupplyLedgerEntry[];
  next: string | null;
}

/** One audited supply act: every grant, and every change of the conversion rate or the switch. */
export interface SupplyAuditEntry {
  id: number;
  at: number;
  by: string;
  byName: string;
  // `grant`, `settings` or `plan`.
  kind: string;
  subject: string;
  detail: string;
}

export interface SupplyAuditPage {
  entries: SupplyAuditEntry[];
  next: string | null;
}

/** One company whose supply the reader holds a part of, named for a picker: whether they hold its credits, and
 * whether they hold its plan. */
export interface SupplyUnit {
  id: number;
  name: string;
  parent: number | null;
  credits: boolean;
  plan: boolean;
}

export interface SupplyUnitsWire {
  units?: { id: number; name: string; credits?: boolean; plan?: boolean }[];
}

/** A person's own gateway key, as the agency answers it (its `docs/api.md`, 「accounts, rest and usage」). */
export interface PersonalSupplyKey {
  id: string;
  road: string;
  secret: string;
  place: number;
  enabled: boolean;
  refusedAt: number | null;
  addedAt: number;
}

// The answers the account service carries, read as the relay names them. Every interface here stands for one wire
// answer of the service's supply document; a field the service skips where none stands is optional here.
export interface SupplyOrgWire {
  unit?: number;
  plan?: SupplyPlanInfo | null;
  wallet?: SupplyWallet | null;
  usage?: SupplyMemberUsage[];
}

export interface SupplyUserWire {
  user?: string;
  order?: SupplySource[];
  providers?: string[];
}

export interface SupplyPlatformWire {
  creditsPerDollar?: number;
  reservationCredits?: number;
  enforce?: boolean;
}

export interface SupplyLedgerWire {
  entries?: SupplyLedgerEntry[];
  next?: string | null;
}

export interface SupplyAuditWire {
  entries?: SupplyAuditEntry[];
  next?: string | null;
}

export interface SupplyPlansWire {
  plans?: SupplyPlanEntry[];
}

/** The plan an organisation runs on: the plan's id, when it was applied and when its period ends, each a moment in
 * epoch milliseconds as the service's other moments are, and the plan whole as the subscription stands on it, whether
 * or not it is still exposed to the organisation or still stands. */
export interface SupplyAppliedPlan extends SupplyPlanInfo {
  plan: number;
  since: number;
  periodEnd: number;
}

/** One organisation-scope plan as the administrator reads a unit's plans: the plan whole, and whether it is
 * exposed to the unit. */
export interface SupplyCataloguePlan extends SupplyPlanEntry {
  exposed: boolean;
}

/** An organisation's plans (`GET /api/supply/org/{unit}/plans`), answered afresh by each of its writes: the plans
 * it is shown, the one it runs on, and for the administrator every organisation-scope plan with its exposure. */
export interface SupplyOrgPlans {
  exposed: SupplyPlanEntry[];
  applied: SupplyAppliedPlan | null;
  catalogue: SupplyCataloguePlan[] | null;
}

export interface SupplyOrgPlansWire {
  exposed?: SupplyPlanEntry[];
  applied?: SupplyAppliedPlan | null;
  catalogue?: SupplyCataloguePlan[] | null;
}

/** One member of the agency's model gateway (its `docs/api.md`, 「providers, models and model files」): its name, the
 * road it belongs to, what a screen shows for it, its provider, and its owner — the account it belongs to as a user
 * id, or the organisation unit it is filed under as its id, one at most, neither for the platform's. */
export interface GatewayMember {
  name: string;
  road: string | null;
  label: string;
  provider: string;
  account: string | null;
  // The unit's id when the member is filed under an organisation unit, and its name as the account service reads it.
  unit: string | null;
  unitLabel: string | null;
}
