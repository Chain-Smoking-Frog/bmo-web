import { wording } from "#shared/wording";

import { requireBackgroundKeeper, roomBackgroundLine } from "../../../../../utils/room-background";
import { requireReadableRoom } from "../../../../../utils/room-reach";

import type { BackgroundOutput } from "#shared/types";

// What one line of this room's list of what is under way wrote, background work alone (docs/web.md, the room screen's
// list of what is under way): its last lines, or with `all` the whole of it. A line the room's list does not hold, or
// one whose source keeps no output, is refused.
export default defineEventHandler(async (event): Promise<BackgroundOutput> => {
  const room = requireChatId(event);

  await requireReadableRoom(event, room);

  const reader = await requireBackgroundKeeper(event, room);
  const line = await roomBackgroundLine(event, room, reader);
  const all = getQuery(event).all;

  if (!line.call.output || line.source.output === undefined) throw fail(404, wording("room.error.background_gone"));

  return await line.source.output(line.call, all === "1" || all === "true");
});
