import { fractionOf, percentOf } from "./axes";

import type { RoleSessions } from "#shared/axes";
import type { DeclarationGroup } from "#shared/organisation-supply";
import type { OwnAgentSettings, OwnOrigin, OwnOrigins, OwnRolePreset, OwnSettingsChange } from "#shared/own-agents";

// What an own agent's settings form holds and what a save of it sends (the agency's `docs/role-agents.md`, 「A
// person's own agents」): a setting the role holds a value for follows it until the agent sets its own, and one the
// role holds none for stands at the default an added agent starts with.

export type OwnSetting = keyof OwnAgentSettings;
/** The settings the role holds a value for, set or followed one by one; a provider's prompt is one more, by provider. */
export type LaidSetting = "prompt" | "bundles" | "skills" | "followsAsker";
export type DefaultSetting = "mcpOff" | "sessions" | "keepsCache" | "foldRatio";

/** The group of a declaration's settings each setting stands in. */
export const SETTING_GROUPS: Readonly<Record<OwnSetting, DeclarationGroup>> = {
  prompt: "instructions",
  providerPrompts: "instructions",
  bundles: "extensions",
  skills: "extensions",
  mcpOff: "extensions",
  followsAsker: "roads",
  sessions: "settings",
  keepsCache: "settings",
  foldRatio: "settings"
};

/** A change the delegation chain allows or withholds as one. */
export type OwnRight = "ownRoles" | "extensions" | "road";

// The right each setting's change asks; the session settings ask none.
const SETTING_RIGHTS: Readonly<Partial<Record<OwnSetting, OwnRight>>> = {
  prompt: "ownRoles",
  providerPrompts: "ownRoles",
  bundles: "ownRoles",
  skills: "extensions",
  mcpOff: "extensions",
  followsAsker: "road"
};

/** What keeps a setting from being changed: a declaration holding it fixed, the right withheld, or nothing. */
export function settingLock(setting: OwnSetting, fixed: readonly DeclarationGroup[], allowed: Readonly<Record<OwnRight, boolean>>): "fixed" | OwnRight | null {
  if (fixed.includes(SETTING_GROUPS[setting])) return "fixed";

  const right = SETTING_RIGHTS[setting];

  return right === undefined || allowed[right] ? null : right;
}

export const DEFAULT_SESSIONS: RoleSessions = "keep";
export const DEFAULT_KEEPS_CACHE = false;

export interface AgentLaidForm {
  // Which of the role's settings the agent sets for itself.
  own: Record<LaidSetting, boolean>;
  prompt: string;
  providerPrompts: Record<string, { own: boolean; text: string }>;
  bundles: string[];
  skills: string[];
  followsAsker: boolean;
  mcpOff: string[];
  sessions: RoleSessions;
  keepsCache: boolean;
  // The compaction threshold as a whole percent; null for its provider's.
  threshold: number | null;
}

/** The form of an agent as it stands: a setting it does not set holds its role's value, so setting it starts there.
 * `providers` names those a prompt may be written for, beside any the agent already names. */
export function laidFormOf(stored: OwnAgentSettings, preset: OwnRolePreset, providers: readonly string[]): AgentLaidForm {
  const named = new Set([...providers, ...Object.keys(stored.providerPrompts)]);

  return {
    own: {
      prompt: stored.prompt !== null,
      bundles: stored.bundles !== null,
      skills: stored.skills !== null,
      followsAsker: stored.followsAsker !== null
    },
    prompt: stored.prompt ?? preset.prompt ?? "",
    providerPrompts: Object.fromEntries([...named].map((provider) => [provider, { own: provider in stored.providerPrompts, text: stored.providerPrompts[provider] ?? preset.providerPrompts[provider] ?? "" }])),
    bundles: [...(stored.bundles ?? preset.bundles)],
    skills: [...(stored.skills ?? preset.skills)],
    followsAsker: stored.followsAsker ?? preset.followsAsker,
    mcpOff: [...stored.mcpOff],
    sessions: stored.sessions,
    keepsCache: stored.keepsCache,
    threshold: stored.foldRatio === null ? null : percentOf(stored.foldRatio)
  };
}

/** What the controls show: the role's value for every setting the agent does not set. */
export function laidShown(form: AgentLaidForm, preset: OwnRolePreset): Pick<AgentLaidForm, "prompt" | "bundles" | "skills" | "followsAsker"> & { providerPrompts: Record<string, string> } {
  return {
    prompt: form.own.prompt ? form.prompt : (preset.prompt ?? ""),
    providerPrompts: Object.fromEntries(Object.entries(form.providerPrompts).map(([provider, one]) => [provider, one.own ? one.text : (preset.providerPrompts[provider] ?? "")])),
    bundles: form.own.bundles ? form.bundles : preset.bundles,
    skills: form.own.skills ? form.skills : preset.skills,
    followsAsker: form.own.followsAsker ? form.followsAsker : preset.followsAsker
  };
}

// An empty list and no list are two choices, so values are compared as they are written.
const differs = (first: unknown, second: unknown): boolean => JSON.stringify(first) !== JSON.stringify(second);

const sorted = (names: readonly string[]): string[] => [...names].sort();

const storedPercent = (stored: OwnAgentSettings): number | null => (stored.foldRatio === null ? null : percentOf(stored.foldRatio));

// What each setting of the form would be written as: null where it follows the role or names no threshold.
function written(form: AgentLaidForm): Record<LaidSetting | DefaultSetting, unknown> {
  return {
    // The agency trims a prompt and reads a blank one as following the role.
    prompt: form.own.prompt && form.prompt.trim() !== "" ? form.prompt.trim() : null,
    bundles: form.own.bundles ? form.bundles : null,
    skills: form.own.skills ? form.skills : null,
    followsAsker: form.own.followsAsker ? form.followsAsker : null,
    mcpOff: sorted(form.mcpOff),
    sessions: form.sessions,
    keepsCache: form.keepsCache,
    // Compared as the percent the form writes, so a finer stored ratio left alone is no change.
    foldRatio: form.threshold
  };
}

function held(stored: OwnAgentSettings): Record<LaidSetting | DefaultSetting, unknown> {
  return {
    prompt: stored.prompt,
    bundles: stored.bundles,
    skills: stored.skills,
    followsAsker: stored.followsAsker,
    mcpOff: sorted(stored.mcpOff),
    sessions: stored.sessions,
    keepsCache: stored.keepsCache,
    foldRatio: storedPercent(stored)
  };
}

const DEFAULTS: Readonly<Record<DefaultSetting, unknown>> = { mcpOff: [], sessions: DEFAULT_SESSIONS, keepsCache: DEFAULT_KEEPS_CACHE, foldRatio: null };

/** Where a setting of the form comes from: the role or the default, the organisation's value left as it gave it, or
 * the reader's own choice. */
export function settingOrigin(setting: LaidSetting | DefaultSetting, form: AgentLaidForm, stored: OwnAgentSettings, origins: OwnOrigins): OwnOrigin {
  const now = written(form)[setting];

  if (setting in DEFAULTS) {
    if (!differs(now, DEFAULTS[setting as DefaultSetting])) return "default";
  } else if (!form.own[setting as LaidSetting]) return "role";

  return origins[setting] === "supplied" && !differs(now, held(stored)[setting]) ? "supplied" : "own";
}

/** Where a provider's prompt of the form comes from. */
export function providerOrigin(provider: string, form: AgentLaidForm, stored: OwnAgentSettings, origins: OwnOrigins): OwnOrigin {
  const one = form.providerPrompts[provider];

  if (one === undefined || !one.own) return "role";

  return origins.providerPrompts[provider] === "supplied" && one.text === stored.providerPrompts[provider] ? "supplied" : "own";
}

/** The change a save of `form` sends over the `stored` settings: the settings that differ, none of a `fixed` group. */
export function laidChange(form: AgentLaidForm, stored: OwnAgentSettings, fixed: readonly DeclarationGroup[]): OwnSettingsChange {
  const after = written(form);
  const before = held(stored);
  const open = (setting: OwnSetting): boolean => !fixed.includes(SETTING_GROUPS[setting]);
  const change: Record<string, unknown> = Object.fromEntries((Object.keys(after) as (LaidSetting | DefaultSetting)[]).filter((setting) => open(setting) && differs(after[setting], before[setting])).map((setting) => [setting, after[setting]]));

  if (typeof change.foldRatio === "number") change.foldRatio = fractionOf(change.foldRatio);

  if (!open("providerPrompts")) return change;

  // Each provider on its own: a blank text of the agent's gives its runs none, null gives the role's back.
  const prompts = Object.entries(form.providerPrompts).flatMap(([provider, { own, text }]) => {
    const now = own ? (text.trim() === "" ? "" : text) : null;

    return differs(now, stored.providerPrompts[provider] ?? null) ? [[provider, now] as const] : [];
  });

  if (prompts.length > 0) change.providerPrompts = Object.fromEntries(prompts);

  return change;
}
