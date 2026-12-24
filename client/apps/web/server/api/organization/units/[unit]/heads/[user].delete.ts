import { setHead } from "../../../../../utils/account-service";
import { HEAD_CODES, callerOf, organizationFailure, unitNumber } from "../../../../../utils/organization";

// A user's head grant on a unit taken away (docs/web.md, 「System and organisation」, the units tab): the account
// service decides who may, as it does for a grant.
export default defineEventHandler(async (event): Promise<null> => {
  const signed = await signedInUser(event);
  const unit = unitNumber(getRouterParam(event, "unit"));
  const user = String(getRouterParam(event, "user") ?? "");

  try {
    await setHead(unit, user, false, callerOf(signed));
    setResponseStatus(event, 204);

    return null;
  } catch (error) {
    throw organizationFailure(error, HEAD_CODES);
  }
});
