import { setUnitPicture } from "../../../../utils/account-service";
import { pictureForm } from "../../../../utils/bmo-routes";
import { callerOf, organizationFailure, PICTURE_CODES, unitNumber } from "../../../../utils/organization";

// A unit's own picture set from the form, by whoever changes the unit's name (docs/web.md, 「System and organisation」,
// its chart).
export default defineEventHandler(async (event): Promise<null> => {
  const signed = await requireAdministrator(event);
  const unit = unitNumber(getRouterParam(event, "unit"));
  const picture = await pictureForm(event);

  try {
    await setUnitPicture(unit, picture, callerOf(signed));

    return null;
  } catch (error) {
    throw organizationFailure(error, PICTURE_CODES);
  }
});
