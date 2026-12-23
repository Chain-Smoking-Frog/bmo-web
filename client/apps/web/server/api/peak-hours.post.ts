import { wording } from "#shared/wording";

import type { HeldRestWindow } from "#shared/rest-hours";

// A window added to the platform's peak hours, for the administrator; the agency judges its fields.
export default defineEventHandler(async (event): Promise<HeldRestWindow> => {
  await requireAdministrator(event);

  const body = await readBody<Record<string, unknown> | null>(event);

  if (body === null || typeof body !== "object") throw fail(400, wording("common.error.bad_action"));

  const added = await addPlatformPeakHours(body);

  setResponseStatus(event, 201);

  return added;
});
