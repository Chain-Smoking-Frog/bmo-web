import { wording } from "#shared/wording";

import type { PeakHoursView } from "#shared/axes";

// A window of peak hours added to a provider, for the administrator; the agency judges its fields.
export default defineEventHandler(async (event): Promise<PeakHoursView> => {
  await requireAdministrator(event);

  const name = axisName(getRouterParam(event, "name"));
  const body = await readBody<Record<string, unknown> | null>(event);

  if (body === null || typeof body !== "object") throw fail(400, wording("common.error.bad_action"));

  const added = await addPeakHours(name, body);

  setResponseStatus(event, 201);

  return added;
});
