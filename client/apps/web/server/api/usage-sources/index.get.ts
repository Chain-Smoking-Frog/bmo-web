import { usageSources } from "../../utils/usage";

import type { UsageSource } from "#shared/types";

// The signed-in person's own usage sources, each with its last reading (the agency's `docs/usage-sources.md`), read
// as that person so no one else's ever stands here.
export default defineEventHandler(async (event): Promise<UsageSource[]> => {
  await requireUserSession(event);

  const page = await agencyCall(agency(event).GET("/usage-sources"));

  return usageSources(Array.isArray(page.items) ? page.items : []);
});
