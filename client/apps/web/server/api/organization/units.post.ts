import { makeUnit } from "../../utils/account-service";
import { TREE_EDIT_CODES, callerOf, organizationFailure, unitNumber } from "../../utils/organization";

import type { Unit } from "@web/server-client";

// A unit made under a parent, or a new company where none is named (docs/web.md, 「System and organisation」, the units
// tab): the account service decides who may, the administrator anywhere and a head where the head above opened a unit
// on the parent's path to tree editing.
export default defineEventHandler(async (event): Promise<Unit> => {
  const signed = await signedInUser(event);
  const body = await readBody<{ name?: unknown; parent?: unknown }>(event);
  const name = typeof body?.name === "string" ? body.name : "";
  const parent = body?.parent === undefined || body.parent === null ? null : unitNumber(body.parent);

  try {
    return await makeUnit(name, parent, callerOf(signed));
  } catch (error) {
    throw organizationFailure(error, TREE_EDIT_CODES);
  }
});
