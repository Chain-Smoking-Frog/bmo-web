import { wording } from "#shared/wording";

import { requireBackgroundKeeper, roomBackgroundLine } from "../../../../../utils/room-background";
import { requireReadableRoom } from "../../../../../utils/room-reach";

import type { BackgroundStopped } from "#shared/types";

// The reason a stop from the console carries to the unit that ends the line, read by the agent it wakes.
const CONSOLE_REASON = "Stopped from the console's list of what is under way in the room.";

// Ends one line of this room's list of what is under way through its own unit's verb (docs/web.md, the room screen's
// list of what is under way): the room's list is read again and a line it does not hold is refused, so the stop
// reaches only what is under way here. Answers what ended.
export default defineEventHandler(async (event): Promise<BackgroundStopped> => {
  const room = requireChatId(event);

  await requireReadableRoom(event, room);

  const reader = await requireBackgroundKeeper(event, room);
  const line = await roomBackgroundLine(event, room, reader);
  const body = await readBody<{ reason?: unknown } | null>(event).catch(() => null);
  const reason = typeof body?.reason === "string" && body.reason.trim() !== "" ? body.reason.trim() : CONSOLE_REASON;

  if (line.call.stop === null) throw fail(404, wording("room.error.background_gone"));

  return await line.source.stop(line.call, reason, reader);
});
