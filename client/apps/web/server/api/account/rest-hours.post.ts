import { wording } from "#shared/wording";

import { addOwnRestWindow } from "../../utils/rest-hours";

import type { HeldRestWindow } from "#shared/rest-hours";

// A window added to the reader's own rest hours; the agency judges its fields.
export default defineEventHandler(async (event): Promise<HeldRestWindow> => {
  const signed = await signedInUser(event);
  const body = await readBody<Record<string, unknown> | null>(event);

  if (body === null || typeof body !== "object") throw fail(400, wording("common.error.bad_action"));

  const added = await addOwnRestWindow(signed, body);

  setResponseStatus(event, 201);

  return added;
});
