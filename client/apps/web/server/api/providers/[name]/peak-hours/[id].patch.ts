import { wording } from "#shared/wording";

import type { PeakHoursView } from "#shared/axes";

// The fields of one window of a provider's peak hours the body names, changed for the administrator.
export default defineEventHandler(async (event): Promise<PeakHoursView> => {
  await requireAdministrator(event);

  const name = axisName(getRouterParam(event, "name"));
  const id = axisName(getRouterParam(event, "id"));
  const body = await readBody<Record<string, unknown> | null>(event);

  if (body === null || typeof body !== "object") throw fail(400, wording("common.error.bad_action"));

  return await changePeakHours(name, id, body);
});
