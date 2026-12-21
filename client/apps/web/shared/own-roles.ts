// A person's own roles and what they lay over the ones supplied to them, as their settings show them
// (docs/web.md, 「Settings」, the own-roles section; the agency's `docs/agent-roles.md`, 「A person's own roles」).

import type { RoleBundleView } from "./axes";
import type { DecidedBy } from "./organisation-agents";
import type { DeclarationGroup } from "./organisation-supply";
import type { OwnPermission } from "./own-agents";

/** The fields a person may write over a supplied role. */
export const LAID_FIELDS = ["description", "prompt", "bundles", "skills"] as const;

export type LaidField = (typeof LAID_FIELDS)[number];

/** Each field's name in the language pack. */
export const LAID_FIELD_WORDS: Readonly<Record<LaidField, string>> = {
  description: "agents.label.description",
  prompt: "agents.label.role_prompt",
  bundles: "agents.label.column_bundles",
  skills: "agents.label.agent_skills"
};

/** A role's fields a person may read and write; `skills` null leaves the role its default set. */
export interface OwnRoleValues {
  name: string;
  label: string;
  line: string;
  description: string | null;
  prompt: string | null;
  bundles: string[];
  skills: string[] | null;
}

/** What the person wrote over a supplied role; a field null follows the role. */
export interface OwnRoleLayer {
  description: string | null;
  prompt: string | null;
  bundles: string[] | null;
  skills: string[] | null;
}

/** A role supplied to the reader: its own values and what stands over it for them. */
export interface SuppliedRoleView extends OwnRoleValues {
  layer: OwnRoleLayer | null;
  off: boolean;
  // Whether the reader's own switch is what turned it off.
  offOwn: boolean;
  // The unit that turned it off, where one did.
  offBy: DecidedBy;
  // Whether the reader's jobs run on it, which keeps it from being switched off.
  needed: boolean;
  // The link above the reader that locks it, leaving them no change of it.
  locked: DecidedBy;
  fixed: DeclarationGroup[];
}

/** A role of the reader's own. */
export interface MadeRoleView extends OwnRoleValues {
  followsAsker: boolean;
}

/** The reader's roles (`GET /api/account/own-roles`). */
export interface OwnRolesView {
  change: OwnPermission;
  roles: SuppliedRoleView[];
  own: MadeRoleView[];
  most: number;
  nameMost: number;
  bundles: RoleBundleView[];
  skills: string[];
  lines: string[];
}

/** A change of a role as a screen sends it; a field of a supplied role given as null follows the role again. */
export interface OwnRoleChange {
  label?: string;
  line?: string;
  description?: string | null;
  prompt?: string | null;
  bundles?: string[] | null;
  skills?: string[] | null;
  followsAsker?: boolean;
  off?: boolean;
}

/** The names of the fields written over a supplied role. */
export function laidFields(layer: OwnRoleLayer | null): LaidField[] {
  return layer === null ? [] : LAID_FIELDS.filter((field) => layer[field] !== null);
}
