import { wording } from "#shared/wording";

import { dropUserPicture } from "../../utils/account-service";
import { callerOf, organizationFailure } from "../../utils/organization";

// The signed-in person's own picture taken away, so they wear none (docs/web.md, 「Profile photos」).
export default defineEventHandler(async (event): Promise<null> => {
  const signed = await signedInUser(event);

  if (signed.id === null) throw fail(403, wording("picture.error.forbidden"));

  try {
    await dropUserPicture(signed.id, callerOf(signed));

    return null;
  } catch (error) {
    throw organizationFailure(error);
  }
});
