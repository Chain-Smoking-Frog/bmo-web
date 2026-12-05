import { wording } from "#shared/wording";

import { setTreeEdit } from "../../../../utils/account-service";
import { TREE_EDIT_CODES, callerOf, organizationFailure, unitNumber } from "../../../../utils/organization";

// A unit opened to tree editing by its own heads, or closed (docs/boundary.md, 「Organisation units」): the
// administrator any unit, a head of the unit above it the units under them, as the account service decides.
export default defineEventHandler(async (event): Promise<void> => {
  const signed = await signedInUser(event);
  const unit = unitNumber(getRouterParam(event, "unit"));
  const body: unknown = await readBody(event).catch(() => null);
  const open = typeof body === "object" && body !== null ? Reflect.get(body, "open") : null;

  if (typeof open !== "boolean") throw fail(400, wording("organization.error.bad_request"));

  try {
    await setTreeEdit(unit, open, callerOf(signed));
  } catch (error) {
    throw organizationFailure(error, TREE_EDIT_CODES);
  }

  setResponseStatus(event, 204);
});
