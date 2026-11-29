import { unitSubtree } from "./account-service";
import { agencyRoute } from "./agency";
import { fail } from "./fail";
import { callerOf, organizationFailure, unitNumber } from "./organization";

import { wording } from "#shared/wording";

import type { SignedIn } from "./accounts";
import type { H3Event } from "h3";

// The nodes an organisation unit holds, agency's records of them (agency's `docs/person-nodes.md`, 「An organisation's
// nodes」; docs/web.md, 「System and organisation」, its chart): read, given and taken in the name of the person signed
// in, so agency judges who may give and take one. The vendored agency client names none of these routes
// (docs/boundary.md, 「Gaps the console meets」), so each is asked by its path and a row read field by field.

/**
 * The unit a route names, once the reader may reach it: a login the account model names a user for, and, for anyone
 * but the administrator, a unit the account service lets them read under their own name — a head's unit or one under
 * it, in their own company — so no member reads or changes another company's unit's nodes.
 */
export async function reachedUnit(signed: SignedIn, named: unknown): Promise<number> {
  const unit = unitNumber(named);

  if (signed.id === null) throw fail(404, wording("organization.error.no_account"));
  if (signed.administrator) return unit;

  try {
    await unitSubtree(unit, callerOf(signed));
  } catch (error) {
    throw organizationFailure(error);
  }

  return unit;
}

/** One node a unit holds, and when it was given. */
export interface UnitNode {
  node: string;
  setAt: number | null;
}

// Agency's codes on its unit-node routes, each with the pack's key for its sentence.
const UNIT_NODE_CALL = {
  codes: {
    forbidden: "organization.error.unit_node_forbidden",
    "node-taken": "organization.error.unit_node_taken",
    "not-a-hub-node": "organization.error.unit_node_not_hub",
    "not-found": "organization.error.unit_node_not_found"
  }
};

/** The nodes `unit` holds, by name, as agency's list of every unit's nodes names them. */
export async function unitNodes(unit: number, madeFor: H3Event): Promise<UnitNode[]> {
  const list = await agencyRoute<{ items?: unknown }>("GET", "/unit-nodes", undefined, UNIT_NODE_CALL, madeFor);
  const items = Array.isArray(list?.items) ? (list.items as unknown[]) : [];

  return items.flatMap((item) => {
    const row = item !== null && typeof item === "object" ? (item as Record<string, unknown>) : {};

    if (row.unit !== unit || typeof row.node !== "string") return [];

    return [{ node: row.node, setAt: typeof row.setAt === "number" ? row.setAt : null }];
  }).sort((a, b) => a.node.localeCompare(b.node));
}

/** `node` given to `unit`, beside the nodes it holds. */
export async function giveUnitNode(unit: number, node: string, madeFor: H3Event): Promise<void> {
  await agencyRoute("PUT", `/unit-nodes/${unit}`, { node }, UNIT_NODE_CALL, madeFor);
}

/** `node` taken from `unit`, the designations onto it standing. */
export async function takeUnitNode(unit: number, node: string, madeFor: H3Event): Promise<void> {
  await agencyRoute("DELETE", `/unit-nodes/${unit}?node=${encodeURIComponent(node)}`, undefined, UNIT_NODE_CALL, madeFor);
}
