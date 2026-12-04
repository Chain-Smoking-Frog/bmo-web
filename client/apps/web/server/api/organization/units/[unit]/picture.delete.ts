import { dropUnitPicture } from "../../../../utils/account-service";
import { callerOf, organizationFailure, unitNumber } from "../../../../utils/organization";

// A unit's own picture taken away, so its mark stands again, by whoever changes the unit's name (docs/web.md,
// 「System and organisation」, its chart).
export default defineEventHandler(async (event): Promise<null> => {
  const signed = await requireAdministrator(event);
  const unit = unitNumber(getRouterParam(event, "unit"));

  try {
    await dropUnitPicture(unit, callerOf(signed));

    return null;
  } catch (error) {
    throw organizationFailure(error);
  }
});
