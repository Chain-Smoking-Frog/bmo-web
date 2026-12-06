import { usageSourceAsk, USAGE_SOURCE_CALL } from "../../utils/usage-sources";
import { usageSources } from "../../utils/usage";

import type { UsageSource } from "#shared/types";

// A usage source of the signed-in person's added (the agency's `docs/usage-sources.md`): its name, the address that
// answers the form, and the name of one of their own secrets whose key goes with each read, or none. The agency owns
// every refusal and reads the source at once.
export default defineEventHandler(async (event): Promise<UsageSource> => {
  await requireUserSession(event);

  const ask = usageSourceAsk(await readBody<unknown>(event), true);
  const added = await agencyCall(agency(event).POST("/usage-sources", { body: { name: ask.name ?? "", url: ask.url ?? "", secret: ask.secret ?? undefined } }), USAGE_SOURCE_CALL);

  setResponseStatus(event, 201);

  return usageSources([added])[0]!;
});
