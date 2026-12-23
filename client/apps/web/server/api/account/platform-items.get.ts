import { appsFailure } from "../../utils/apps";
import { ownPlatformItems } from "../../utils/platform-items";

import type { PlatformItems } from "#shared/platform-items";

// The apps, tools and skills of the reader's own node (docs/web.md, 「System and organisation」, the apps tab).
export default defineEventHandler(async (event): Promise<PlatformItems> => {
  try {
    return await ownPlatformItems(await signedInUser(event), event);
  } catch (error) {
    throw appsFailure(error);
  }
});
