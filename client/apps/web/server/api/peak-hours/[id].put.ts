import { wording } from "#shared/wording";

import type { HeldRestWindow } from "#shared/rest-hours";

// One window of the platform's peak hours written anew, for the administrator.
export default defineEventHandler(async (event): Promise<HeldRestWindow> => {
  await requireAdministrator(event);

  const id = axisName(getRouterParam(event, "id"));
  const body = await readBody<Record<string, unknown> | null>(event);

  if (body === null || typeof body !== "object") throw fail(400, wording("common.error.bad_action"));

  return await writePlatformPeakHours(id, body);
});
