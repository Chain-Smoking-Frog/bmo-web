import type { DecidedBy } from "./organisation-agents";
import type { OwnProvider, OwnRoad } from "./own-agents";

// An organisation's supply and agents as its heads set them on the delegation chain (docs/web.md, 「System and organisation」,
// the supply and agents tabs): whether organisation supply stands open under a unit, the unit's own keys, and the
// agents its people are given as their accounts are made ready. No secret value stands in any shape here: what a
// screen learns of a key is its name.

/** What a unit opens or closes below it on the chain: its own supply, and whether its people may add a local AI of
 * their own. Which other sources stand is the supply policy's. */
export type SourceKind = "organisation" | "personal-local-ai";

/** Whether the links below a unit may change a setting: allowed, locked, or following the link above. */
export type ChainDelegation = "allow" | "lock" | "inherit";

/** One flag of the delegation chain that only narrows, as it stands at a unit. */
export interface UnitFlagView {
  // What stands for the unit: open or closed, read up its chain.
  stands: boolean;
  // The unit's own word: closed here, or null where it follows the link above.
  closedHere: boolean;
  // What the links below may do with it; null where the reader is handed no entry of the unit's link, the
  // administrator on a company that has not made him a head.
  delegation: ChainDelegation | null;
  // Whether the reader may change the unit's link now: one who writes it, under no lock above.
  writable: boolean;
  // The link whose lock above holds it, where one does, and who that link is.
  lockedBy: string | null;
  locker: DecidedBy;
}

/** One source as it stands at a unit. */
export interface UnitSourceView extends UnitFlagView {
  source: SourceKind;
}

/** One model a provider lists, as the chain withholds it at a unit: `above` names the link above the unit that
 * withholds it, null where none does. */
export interface UnitProviderModel {
  id: string;
  above: DecidedBy;
}

/** The unit's own list of a provider's withheld models. */
export interface UnitWithheldView {
  own: string[];
  // Whether the reader may change the unit's list now, and the link whose lock above holds it, where one does.
  writable: boolean;
  lockedBy: string | null;
  locker: DecidedBy;
}

/** One provider the build carries, as a unit offers it: whether it stands offered, and the models it withholds. */
export interface UnitProviderView {
  provider: string;
  label: string;
  // The chain's `provider.<code>.offered` at the unit; null where the reader is handed no entry of it.
  offered: UnitFlagView | null;
  models: UnitProviderModel[];
  // The chain's `provider.<code>.withheld-models` at the unit; null where the reader is handed no entry of it.
  withheld: UnitWithheldView | null;
}

/** One key or Claude account of the unit's own supply, by its secret's name. */
export interface UnitSupplyItem {
  id: string;
  road: string;
  secret: string;
  enabled: boolean;
  refused: boolean;
}

/** The agent supply of a unit (`GET /api/organization/units/{unit}/supply`). */
export interface UnitSupplyView {
  unit: number;
  sources: UnitSourceView[];
  // For the administrator on a company: whether the platform opens organisation supply to it; null for anyone else.
  companyOpened: boolean | null;
  // The unit's own keys and accounts, null where the reader may not manage them.
  items: UnitSupplyItem[] | null;
  // The providers and the models the people under the unit may use, each the reader holds a link of.
  providers: UnitProviderView[];
}

/** One agent a unit declares for its people (the agency's `docs/role-agents.md`, 「The agents an account is given」):
 * each person under the unit is given one agent of it, carrying its settings. */
export interface DeclarationView {
  name: string;
  role: string;
  roleLabel: string;
  // The line its role's runs go out on, which a road's provider must carry.
  line: string;
  // Its road, none where the agents given of it follow the supervisor that asks them.
  road: OwnRoad | null;
  enabled: boolean;
  // The groups of settings the people given an agent of it may not change; a change of a fixed group reaches every
  // agent given of it.
  fixed: DeclarationGroup[];
  // Whether it locks its role against the links below: a unit below declares and changes none of the role.
  locked: boolean;
}

/** The groups of a declaration's settings it holds fixed or leaves to its people: the roads (provider, model, effort
 * and the rest of a road, and following the asker), the on-off switch, the instructions (the prompt), the extensions
 * (bundles, the skills and MCP tools used) and the session settings (cache, sessions, compaction). */
export const DECLARATION_GROUPS = ["roads", "switch", "instructions", "extensions", "settings"] as const;

export type DeclarationGroup = (typeof DECLARATION_GROUPS)[number];

/** Whether a value is a list of declaration groups. */
export function isDeclarationGroups(value: unknown): value is DeclarationGroup[] {
  return Array.isArray(value) && value.every((one) => typeof one === "string" && (DECLARATION_GROUPS as readonly string[]).includes(one));
}

/** A link's declarations (`GET /api/organization/units/{unit}/declarations`, and the platform's under
 * `/api/organization/platform/declarations`), `unit` null for the platform's. */
export interface DeclarationsView {
  unit: number | null;
  // The roles a declaration may be made of, each with the line its runs go out on.
  roles: { name: string; label: string; line: string }[];
  items: DeclarationView[];
  // The providers a road may name, each with the lines its program carries.
  providers: OwnProvider[];
  writable: boolean;
}

/** Which AI accounts and keys the people below a link may run on (docs/accounts.md, 「The personal-account rule」):
 * their own and the shared ones both, the shared ones alone (their own forbidden), their own alone, or none at all
 * where the links above leave nothing. */
export type AccountsRule = "both" | "shared" | "personal" | "none";

/** The personal-account rule as it stands at the platform or a unit (`GET /api/organization/platform/accounts`,
 * `GET /api/organization/units/{unit}/supply/accounts`). */
export interface AccountsRuleView {
  // What stands for the link, its own word narrowing what the links above leave.
  stands: AccountsRule;
  // What the links above leave; `both` at the platform.
  above: AccountsRule;
  // The link's own word, or null where it follows above.
  own: AccountsRule | null;
  // What the links below may do with it.
  delegation: ChainDelegation;
  // Whether the reader may change the link now, and the link whose lock above holds it, where one does.
  writable: boolean;
  lockedBy: string | null;
  locker: DecidedBy;
}
