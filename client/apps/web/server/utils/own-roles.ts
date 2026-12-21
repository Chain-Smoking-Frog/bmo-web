import { wording } from "#shared/wording";
import { isDeclarationGroups } from "#shared/organisation-supply";

import { agencyRoute } from "./agency";
import { bundleOf } from "./axes";
import { fail } from "./fail";
import { accountOf, namer, permissionOf } from "./own-agents";

import type { SignedIn } from "./accounts";
import type { AgencyCall } from "./agency";
import type { AgencyPermission } from "./own-agents";
import type { MadeRoleView, OwnRoleChange, OwnRoleLayer, OwnRolesView, OwnRoleValues, SuppliedRoleView } from "#shared/own-roles";

// The reader's own roles and their changes over the supplied ones (the agency's `docs/api.md`, 「own-roles」), asked of
// the agency for the account the signed-in login is, so a reader reaches their own alone.

const CALL: AgencyCall = {
  codes: {
    "own-roles-withheld": "own_roles.error.withheld",
    "too-many-roles": "own_roles.error.too_many",
    "agent-added-meanwhile": "own_roles.error.added_meanwhile",
    "declaration-locked": "own_roles.error.locked",
    "declared-fixed": "own_roles.error.fixed",
    "role-needed": "own_roles.error.needed",
    conflict: "own_roles.error.busy",
    "not-found": "own_roles.error.not_found"
  },
  passStatus: [403, 404, 409, 422]
};

interface AgencyFields {
  name?: unknown;
  label?: unknown;
  line?: unknown;
  description?: unknown;
  prompt?: unknown;
  bundles?: unknown;
  skills?: unknown;
}

interface AgencySupplied extends AgencyFields {
  layer?: AgencyFields | null;
  off?: unknown;
  offFrom?: unknown;
  needed?: unknown;
  locked?: unknown;
  fixed?: unknown;
}

interface AgencyOwnRoles {
  change?: AgencyPermission;
  roles?: AgencySupplied[];
  own?: (AgencyFields & { followsAsker?: unknown })[];
  most?: unknown;
  nameMost?: unknown;
  bundles?: Parameters<typeof bundleOf>[0][];
  skills?: unknown;
  lines?: unknown;
}

const textOf = (value: unknown): string | null => (typeof value === "string" && value !== "" ? value : null);
const namesOf = (value: unknown): string[] => (Array.isArray(value) ? value.filter((one): one is string => typeof one === "string") : []);

function valuesOf(role: AgencyFields): OwnRoleValues {
  const name = String(role.name ?? "");

  return {
    name,
    label: textOf(role.label) ?? name,
    line: String(role.line ?? ""),
    description: textOf(role.description),
    prompt: textOf(role.prompt),
    bundles: namesOf(role.bundles),
    skills: Array.isArray(role.skills) ? namesOf(role.skills) : null
  };
}

function layerOf(layer: AgencyFields | null | undefined): OwnRoleLayer | null {
  if (layer === null || layer === undefined) return null;

  return {
    description: textOf(layer.description),
    prompt: textOf(layer.prompt),
    bundles: Array.isArray(layer.bundles) ? namesOf(layer.bundles) : null,
    skills: Array.isArray(layer.skills) ? namesOf(layer.skills) : null
  };
}

/** The reader's roles: the supplied ones as they stand for them, their own, and what an editor offers. */
export async function ownRoles(signed: SignedIn): Promise<OwnRolesView> {
  const read = await agencyRoute<AgencyOwnRoles>("GET", `/own-roles/${accountOf(signed)}`, undefined, CALL);
  const name = namer();
  const roles = await Promise.all(
    (read.roles ?? []).map(async (role): Promise<SuppliedRoleView> => {
      const off = role.off === true;
      const offOwn = off && String(role.offFrom ?? "").startsWith("person:");

      return {
        ...valuesOf(role),
        layer: layerOf(role.layer),
        off,
        offOwn,
        offBy: off && !offOwn ? ((await name(role.offFrom)) ?? { by: "platform" }) : null,
        needed: role.needed === true,
        locked: await name(role.locked),
        fixed: isDeclarationGroups(role.fixed) ? role.fixed : []
      };
    })
  );

  return {
    change: await permissionOf(read.change, name),
    roles,
    own: (read.own ?? []).map((role): MadeRoleView => ({ ...valuesOf(role), followsAsker: role.followsAsker !== false })),
    most: typeof read.most === "number" ? read.most : 0,
    nameMost: typeof read.nameMost === "number" ? read.nameMost : 0,
    bundles: (read.bundles ?? []).map(bundleOf),
    skills: namesOf(read.skills),
    lines: namesOf(read.lines)
  };
}

const text = (value: unknown): boolean => typeof value === "string";
const names = (value: unknown): boolean => Array.isArray(value) && value.every(text);
const flag = (value: unknown): boolean => typeof value === "boolean";
const orNull = (shape: (value: unknown) => boolean) => (value: unknown): boolean => value === null || shape(value);

const CHANGE_SHAPES: Readonly<Record<keyof OwnRoleChange, (value: unknown) => boolean>> = {
  label: text,
  line: text,
  description: orNull(text),
  prompt: orNull(text),
  bundles: orNull(names),
  skills: orNull(names),
  followsAsker: flag,
  off: flag
};

/** A role's change as a request's body gives it, each field of its shape and nothing else carried. */
export function roleChangeIn(body: unknown): OwnRoleChange {
  const held = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  const change: Record<string, unknown> = {};

  for (const [field, shape] of Object.entries(CHANGE_SHAPES)) {
    if (held[field] === undefined) continue;
    if (!shape(held[field])) throw fail(400, wording("organization.error.bad_request"));

    change[field] = held[field];
  }

  return change;
}

/** A role of the reader's own added, with one agent of it; answered with the name the agency keys it by. */
export async function addOwnRole(signed: SignedIn, name: string, change: OwnRoleChange): Promise<string> {
  const added = await agencyRoute<AgencyFields>("POST", `/own-roles/${accountOf(signed)}`, { name, ...change }, CALL);

  return String(added.name ?? "");
}

/** A role of the reader's own changed, or what they lay over a supplied one. */
export async function changeOwnRole(signed: SignedIn, role: string, change: OwnRoleChange): Promise<void> {
  await agencyRoute("PATCH", `/own-roles/${accountOf(signed)}/${encodeURIComponent(role)}`, change, CALL);
}

/** A role of the reader's own removed, or a supplied one put back as supplied. */
export async function removeOwnRole(signed: SignedIn, role: string): Promise<void> {
  await agencyRoute("DELETE", `/own-roles/${accountOf(signed)}/${encodeURIComponent(role)}`, undefined, CALL);
}
