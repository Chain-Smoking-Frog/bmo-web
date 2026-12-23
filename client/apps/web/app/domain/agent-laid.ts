import { fractionOf, percentOf } from "./axes";

import type { RoleSessions } from "#shared/axes";
import type { DeclarationGroup } from "#shared/organisation-supply";
import type { OwnAgentSettings, OwnOrigins, OwnRolePreset, OwnSettingsChange } from "#shared/own-agents";

// What an own agent's settings form holds and what a save of it sends (the agency's `docs/role-agents.md`, 「A
// person's own agents」): a setting the agent does not set itself follows its role, or stands at the default an added
// agent starts with where the role holds no value for it.

export type LaidSetting = Exclude<keyof OwnAgentSettings, "providerPrompts">;

/** The group of a declaration's settings each setting stands in. */
export const SETTING_GROUPS: Readonly<Record<keyof OwnAgentSettings, DeclarationGroup>> = {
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

const DEFAULT_SESSIONS: RoleSessions = "keep";
const DEFAULT_KEEPS_CACHE = false;

export interface AgentLaidForm {
  // Which settings the agent sets for itself.
  own: Record<LaidSetting, boolean>;
  prompt: string;
  providerPrompts: Record<string, { own: boolean; text: string }>;
  bundles: string[];
  skills: string[];
  followsAsker: boolean;
  mcpOff: string[];
  sessions: RoleSessions;
  keepsCache: boolean;
  // The compaction threshold as a whole percent; null where none is written.
  threshold: number | null;
}

/** The form of an agent as it stands: a setting it does not set holds its role's value, so setting it starts there.
 * `providers` names those a prompt may be written for, beside any the agent already names. */
export function laidFormOf(stored: OwnAgentSettings, origins: OwnOrigins, preset: OwnRolePreset, providers: readonly string[]): AgentLaidForm {
  const named = new Set([...providers, ...Object.keys(stored.providerPrompts)]);

  return {
    own: {
      prompt: stored.prompt !== null,
      bundles: stored.bundles !== null,
      skills: stored.skills !== null,
      followsAsker: stored.followsAsker !== null,
      mcpOff: origins.mcpOff !== "default",
      sessions: origins.sessions !== "default",
      keepsCache: origins.keepsCache !== "default",
      foldRatio: origins.foldRatio !== "default"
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

// An empty list and no list are two choices, so values are compared as they are written.
const differs = (first: unknown, second: unknown): boolean => JSON.stringify(first) !== JSON.stringify(second);

/** The change a save of `form` sends over the `stored` settings: the settings that differ, none of a `fixed` group. */
export function laidChange(form: AgentLaidForm, stored: OwnAgentSettings, fixed: readonly DeclarationGroup[]): OwnSettingsChange {
  const change: OwnSettingsChange = {};
  const open = (setting: keyof OwnAgentSettings): boolean => !fixed.includes(SETTING_GROUPS[setting]);
  const lay = <K extends keyof OwnSettingsChange & LaidSetting>(setting: K, after: OwnSettingsChange[K], before: unknown): void => {
    if (open(setting) && differs(after, before)) change[setting] = after;
  };

  // The agency trims a prompt and reads a blank one as following the role.
  lay("prompt", form.own.prompt && form.prompt.trim() !== "" ? form.prompt.trim() : null, stored.prompt);
  lay("bundles", form.own.bundles ? form.bundles : null, stored.bundles);
  lay("skills", form.own.skills ? form.skills : null, stored.skills);
  lay("followsAsker", form.own.followsAsker ? form.followsAsker : null, stored.followsAsker);
  lay("mcpOff", form.own.mcpOff ? [...form.mcpOff].sort() : [], [...stored.mcpOff].sort());
  lay("sessions", form.own.sessions ? form.sessions : DEFAULT_SESSIONS, stored.sessions);
  lay("keepsCache", form.own.keepsCache ? form.keepsCache : DEFAULT_KEEPS_CACHE, stored.keepsCache);

  // Compared as the percent the form writes, so a finer stored ratio left alone is no change.
  const percent = form.own.foldRatio ? form.threshold : null;

  if (open("foldRatio") && differs(percent, stored.foldRatio === null ? null : percentOf(stored.foldRatio))) change.foldRatio = percent === null ? null : fractionOf(percent);

  if (!open("providerPrompts")) return change;

  // Each provider on its own: a blank text of the agent's gives its runs none, null gives the role's back.
  const prompts = Object.entries(form.providerPrompts).flatMap(([provider, { own, text }]) => {
    const after = own ? (text.trim() === "" ? "" : text) : null;

    return differs(after, stored.providerPrompts[provider] ?? null) ? [[provider, after] as const] : [];
  });

  if (prompts.length > 0) change.providerPrompts = Object.fromEntries(prompts);

  return change;
}
