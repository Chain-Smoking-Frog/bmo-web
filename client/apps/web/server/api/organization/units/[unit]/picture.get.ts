import { drawnStep, WIDTH_FIELD } from "#shared/drawn-pictures";

import { unitPictureOf } from "../../../../utils/account-service";
import { drawnCopy } from "../../../../utils/drawn-pictures";
import { callerOf, organizationFailure, unitNumber } from "../../../../utils/organization";

// A unit's own picture (docs/web.md, 「Profile photos」), read by whoever is signed in, as every screen that lists or
// chooses units draws it. A width asked for is answered with the copy cut to its square at that step, kept under the
// moment the address names, and the address changes with every new picture, so a browser keeps what it holds.
export default defineEventHandler(async (event): Promise<Uint8Array> => {
  const signed = await signedInUser(event);
  const unit = unitNumber(getRouterParam(event, "unit"));

  try {
    const picture = await unitPictureOf(unit, callerOf(signed));
    const query = getQuery(event);
    const step = drawnStep(query[WIDTH_FIELD]);
    const moment = typeof query.v === "string" ? query.v : null;
    const served = step === null || moment === null ? picture : await drawnCopy(`unit/${unit}/${moment}`, picture, step, "square");

    setResponseHeaders(event, {
      "content-type": served.type,
      "cache-control": moment === null ? "private, no-cache" : "private, max-age=604800, immutable"
    });

    return served.bytes;
  } catch (error) {
    throw organizationFailure(error);
  }
});
