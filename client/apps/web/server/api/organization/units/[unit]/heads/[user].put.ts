import { setHead } from "../../../../../utils/account-service";
import { HEAD_CODES, callerOf, organizationFailure, unitNumber } from "../../../../../utils/organization";

// A user granted head of a unit (docs/web.md, 「Organisation settings」, the units tab): the account service decides
// who may, a head of a unit above or the administrator, never the administrator himself in another company.
export default defineEventHandler(async (event): Promise<null> => {
  const signed = await signedInUser(event);
  const unit = unitNumber(getRouterParam(event, "unit"));
  const user = String(getRouterParam(event, "user") ?? "");

  try {
    await setHead(unit, user, true, callerOf(signed));
    setResponseStatus(event, 204);

    return null;
  } catch (error) {
    throw organizationFailure(error, HEAD_CODES);
  }
});
