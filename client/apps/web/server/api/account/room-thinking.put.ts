import { wording } from "#shared/wording";

import { saveRoomThinking } from "../../utils/room-thinking";

// The logged-in account's switch to show the thinking line, kept as it is switched.
export default defineEventHandler(async (event): Promise<{ shown: boolean }> => {
  const signed = await signedInUser(event);
  const body = (await readBody(event)) as { shown?: unknown } | null;
  const shown = body?.shown;

  if (typeof shown !== "boolean") throw fail(400, wording("account.error.bad_room_thinking"));

  await saveRoomThinking(signed.name, shown, Date.now(), signed.id);

  return { shown };
});
