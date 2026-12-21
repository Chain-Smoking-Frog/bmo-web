import { wording } from "#shared/wording";

import { setRestHours } from "../../../utils/rest-hours";

import type { RestHoursView } from "#shared/rest-hours";

// The reader's whole list of rest hours for one provider; the agency judges each window.
export default defineEventHandler(async (event): Promise<RestHoursView> => {
  const signed = await signedInUser(event);
  const provider = axisName(getRouterParam(event, "provider"));
  const body = await readBody<{ windows?: unknown } | null>(event);

  if (!Array.isArray(body?.windows)) throw fail(400, wording("common.error.bad_action"));

  return await setRestHours(signed, provider, body.windows);
});
