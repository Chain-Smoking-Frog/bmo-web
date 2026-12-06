import { sourceIdOf, usageSourceAsk, USAGE_SOURCE_CALL } from "../../utils/usage-sources";
import { usageSources } from "../../utils/usage";

import type { UsageSource } from "#shared/types";

// One of the signed-in person's usage sources changed: its name, address, key or switch, any of them.
export default defineEventHandler(async (event): Promise<UsageSource> => {
  await requireUserSession(event);

  const sourceId = sourceIdOf(event);
  const ask = usageSourceAsk(await readBody<unknown>(event), false);
  const changed = await agencyCall(
    agency(event).PATCH("/usage-sources/{sourceId}", { params: { path: { sourceId } }, body: { name: ask.name, url: ask.url, secret: ask.secret === null ? "" : ask.secret, enabled: ask.enabled } }),
    USAGE_SOURCE_CALL
  );

  return usageSources([changed])[0]!;
});
