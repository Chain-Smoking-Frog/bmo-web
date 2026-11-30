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

/** One source as it stands at a unit. */
export interface UnitSourceView {
  source: SourceKind;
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
}

/** One role of a unit's sign-up composition. */
export interface CompositionRoleView {
  role: string;
  label: string;
  // The line its runs go out on, which a road's provider must carry.
  line: string;
  // What stands for the unit: off, or the agents given; `agents` null for the platform's own rule.
  off: boolean;
  agents: number | null;
  // The unit's own word on the role, none where it follows above.
  own: CompositionChoice | null;
}

/** A unit's word on a role: off, or its agents, each on its road or, null, on the road of the role's own agent. */
export type CompositionChoice = { off: true } | { agents: number; roads: (OwnRoad | null)[] };

/** A unit's sign-up composition (`GET /api/organization/units/{unit}/composition`). */
export interface CompositionView {
  unit: number;
  roles: CompositionRoleView[];
  // The providers a road may name, each with the lines its program carries.
  providers: OwnProvider[];
  delegation: ChainDelegation;
  writable: boolean;
  lockedBy: string | null;
  locker: DecidedBy;
}
