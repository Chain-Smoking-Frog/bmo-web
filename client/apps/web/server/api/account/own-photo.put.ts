import { wording } from "#shared/wording";

import { saveOwnPhoto } from "../../utils/own-photo";

// The logged-in account's switch to show its own photo, kept as it is switched.
export default defineEventHandler(async (event): Promise<{ shown: boolean }> => {
  const signed = await signedInUser(event);
  const body = (await readBody(event)) as { shown?: unknown } | null;
  const shown = body?.shown;

  if (typeof shown !== "boolean") throw fail(400, wording("account.error.bad_own_photo"));

  await saveOwnPhoto(signed.name, shown, Date.now(), signed.id);

  return { shown };
});
