import { wording } from "#shared/wording";

import { writeOwnRestWindow } from "../../../utils/rest-hours";

import type { HeldRestWindow } from "#shared/rest-hours";

// One of the reader's own windows written anew.
export default defineEventHandler(async (event): Promise<HeldRestWindow> => {
  const signed = await signedInUser(event);
  const id = axisName(getRouterParam(event, "id"));
  const body = await readBody<Record<string, unknown> | null>(event);

  if (body === null || typeof body !== "object") throw fail(400, wording("common.error.bad_action"));

  return await writeOwnRestWindow(signed, id, body);
});
