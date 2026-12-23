import { appsFailure } from "../../../utils/apps";
import { platformPlatformItems } from "../../../utils/platform-items";

import type { PlatformItems } from "#shared/platform-items";

// The apps, tools and skills of the platform's node (docs/web.md, 「System and organisation」, the apps tab): the
// administrator's.
export default defineEventHandler(async (event): Promise<PlatformItems> => {
  const signed = await requireAdministrator(event);

  try {
    return await platformPlatformItems(signed, event);
  } catch (error) {
    throw appsFailure(error);
  }
});
