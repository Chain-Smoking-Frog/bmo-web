import { wording } from "#shared/wording";

import { setUserPicture } from "../../utils/account-service";
import { pictureForm } from "../../utils/bmo-routes";
import { callerOf, organizationFailure, PICTURE_CODES } from "../../utils/organization";

// The signed-in person's own picture registered from the form, kept by the account service, the one face they wear
// in the console whatever a chat service hands in (docs/web.md, 「Profile photos」).
export default defineEventHandler(async (event): Promise<null> => {
  const signed = await signedInUser(event);

  if (signed.id === null) throw fail(403, wording("picture.error.forbidden"));

  const picture = await pictureForm(event);

  try {
    await setUserPicture(signed.id, picture, callerOf(signed));

    return null;
  } catch (error) {
    throw organizationFailure(error, PICTURE_CODES);
  }
});
