// A person's own agents and instructions as their settings show them (docs/web.md, 「Settings」, the own-agents
// section; the agency's `docs/role-agents.md`, 「A person's own agents」): the set their organisation supplies, each
// seat with where it came from, and the person's own changes over it, each allowed or decided by a unit above.

import type { AgentRoadView, RoleBundleView, RoleSessions } from "./axes";
import type { DecidedBy } from "./organisation-agents";
import type { DeclarationGroup } from "./organisation-supply";

/** An agent's road: a provider, a model on it and an effort. */
export interface OwnRoad {
  provider: string;
  model: string;
  effort: string | null;
}

/** Whether the reader may make one kind of change, and who decided it where it is withheld. */
export interface OwnPermission {
  allowed: boolean;
  decided: DecidedBy;
}

/** Where a setting comes from: the role it follows, the default an agent starts with, its organisation's
 * declaration or the reader's own choice. */
export type OwnOrigin = "role" | "default" | "supplied" | "own";

/** What an agent lays over its role's preset, each null where it follows the role, and the settings it holds itself. */
export interface OwnAgentSettings {
  prompt: string | null;
  // By provider, an empty text giving none; a provider it does not name follows the role.
  providerPrompts: Record<string, string>;
  bundles: string[] | null;
  skills: string[] | null;
  followsAsker: boolean | null;
  // The built-in extensions whose MCP tools it is held off.
  mcpOff: string[];
  sessions: RoleSessions;
  keepsCache: boolean;
  // Its compaction threshold; null where the ratio its provider declares stands.
  foldRatio: number | null;
}

/** Where each of an agent's settings comes from, the provider prompts by the providers it names. */
export type OwnOrigins = Record<Exclude<keyof OwnAgentSettings, "providerPrompts">, OwnOrigin> & { providerPrompts: Record<string, OwnOrigin> };

/** What an agent of a role follows where it lays nothing of its own, as it holds for the reader. */
export interface OwnRolePreset {
  prompt: string | null;
  providerPrompts: Record<string, string>;
  bundles: string[];
  skills: string[];
  followsAsker: boolean;
}

/** A change of an agent's settings as a screen sends it; a field left out stands, and one given as null follows the
 * role again or takes its default. */
export interface OwnSettingsChange {
  prompt?: string | null;
  providerPrompts?: Record<string, string | null>;
  bundles?: string[] | null;
  skills?: string[] | null;
  followsAsker?: boolean | null;
  mcpOff?: string[] | null;
  sessions?: RoleSessions;
  keepsCache?: boolean;
  foldRatio?: number | null;
}

/** A change of one of the reader's agents. */
export interface OwnAgentChange extends OwnSettingsChange {
  // null follows the asker.
  road?: OwnRoad | null;
  enabled?: boolean;
  projectUse?: boolean;
  peakRest?: boolean;
  // true works through the peak it rests for now.
  peakWork?: boolean;
}

/** One agent of the reader's: a seat supplied to them or one of their own. */
export interface OwnAgentView {
  name: string;
  // The name the reader gave it, null where it is shown by its role.
  label: string | null;
  // Whether the agent stands now; a seat supplied that no longer stands is false.
  held: boolean;
  // Its road now, null where it follows the supervisor that asks it.
  road: OwnRoad | null;
  // Its roads in their order, its own road first; none for one that follows its asker or no longer stands.
  roads: AgentRoadView[];
  enabled: boolean;
  // Whether it may be copied into projects and take project work; off leaves it only at its global seat.
  projectUse: boolean;
  // Whether it rests while the provider of its road is at its peak hours (the agency's `docs/peak-hours.md`).
  peakRest: boolean;
  // Whether it carries a run now.
  carries: boolean;
  // The seat supplied: its road, null for one that follows its asker, who supplied it — a unit by its name, or the
  // platform — and the groups of its settings its declaration holds fixed, which leave the reader no change of them.
  // Null for an agent of the reader's own.
  supplied: { road: OwnRoad | null; by: DecidedBy; fixed: DeclarationGroup[] } | null;
  // Whether the reader's own change stands over the seat supplied.
  changed: boolean;
  // Its own settings; null for a seat supplied that no longer stands.
  settings: OwnAgentSettings | null;
  // The groups of its settings a declaration holds fixed, on a seat supplied or an agent of the reader's own.
  fixed: DeclarationGroup[];
  origins: OwnOrigins;
}

/** The most characters an agent's name holds, as the agency judges it. */
export const AGENT_LABEL_MOST = 64;

/** One role as it stands for the reader, with their agents of it. */
export interface OwnRoleView {
  role: string;
  label: string;
  line: string;
  off: boolean;
  // The unit that turned the role off, where one did.
  offBy: DecidedBy;
  most: number;
  preset: OwnRolePreset;
  agents: OwnAgentView[];
}

/** A provider a road may name: every provider the build carries, one stood off for the reader by the owner's
 * switch or their chain carrying `off`, the decider under `offBy`. */
export interface OwnProvider {
  name: string;
  label: string;
  lines: string[];
  // "owner" where the owner's switch stands it off, "chain" where the reader's chain closes it, null while open.
  off: "owner" | "chain" | null;
  // Who closed it: the unit that said so, or the platform for its own switch; null where it stands open.
  offBy: DecidedBy;
}

/** The reader's agents (`GET /api/account/own-agents`). */
export interface OwnAgentsView {
  add: OwnPermission;
  road: OwnPermission;
  // Whether they may write their agents' prompts, provider prompts and bundles.
  ownRoles: OwnPermission;
  // Whether they may change their agents' skills and MCP tools.
  extensions: OwnPermission;
  roles: OwnRoleView[];
  providers: OwnProvider[];
  // The bundles and the skills an agent may be given.
  bundles: RoleBundleView[];
  skills: string[];
}

/** A model a road may name, and whether the reader's supply carries it now. */
export interface OwnModel {
  id: string;
  efforts: (string | null)[];
  inService: boolean | null;
  supplied: boolean;
}

/** One of the agents an instruction may name. */
export interface InstructedAgent {
  name: string;
  label: string | null;
  kind: "supervisor" | "agent";
  role: string | null;
}

/** The reader's own instructions (`GET /api/account/own-instructions`). */
export interface OwnInstructionsView {
  allowed: OwnPermission;
  all: string | null;
  agents: Record<string, string>;
  named: InstructedAgent[];
  // The organisation's instructions, outermost first, each with the unit or the platform that set it.
  organisation: { by: DecidedBy; text: string }[];
  mostCharacters: number;
}

/** Whether a value is a road as the screen sends one. */
export function isOwnRoad(value: unknown): value is OwnRoad {
  const road = value as Partial<OwnRoad> | null;

  return (
    road !== null &&
    typeof road === "object" &&
    typeof road.provider === "string" &&
    road.provider !== "" &&
    typeof road.model === "string" &&
    road.model !== "" &&
    (road.effort === null || road.effort === undefined || typeof road.effort === "string")
  );
}
