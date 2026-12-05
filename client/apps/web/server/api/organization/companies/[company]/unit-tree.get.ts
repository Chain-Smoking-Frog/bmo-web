import { unitTree } from "../../../../utils/account-service";
import { TREE_EDIT_CODES, callerOf, organizationFailure, unitNumber } from "../../../../utils/organization";

import type { UnitTreeRow } from "@web/server-client";

// A company's units the signed-in login reaches, each after its parent, with whether each is open to tree editing and
// what the login may do on it (docs/boundary.md, 「Organisation units」): the administrator every unit, a head the units
// they head.
export default defineEventHandler(async (event): Promise<UnitTreeRow[]> => {
  const signed = await signedInUser(event);
  const company = unitNumber(getRouterParam(event, "company"));

  try {
    return await unitTree(company, callerOf(signed));
  } catch (error) {
    throw organizationFailure(error, TREE_EDIT_CODES);
  }
});
