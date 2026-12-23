import { appsFailure } from "../../../../utils/apps";
import { unitPlatformItems } from "../../../../utils/platform-items";
import { reachedUnit } from "../../../../utils/unit-nodes";

import type { PlatformItems } from "#shared/platform-items";

// The apps, tools and skills of a unit's node (docs/web.md, 「System and organisation」, the apps tab): a head's of the unit
// or of one above it, and the administrator's.
export default defineEventHandler(async (event): Promise<PlatformItems> => {
  const signed = await signedInUser(event);
  const unit = await reachedUnit(signed, getRouterParam(event, "unit"));

  try {
    return await unitPlatformItems(unit, signed, event);
  } catch (error) {
    throw appsFailure(error);
  }
});
