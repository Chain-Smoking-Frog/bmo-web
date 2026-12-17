import { CONTROL_UNREACHABLE } from "#shared/config";
import { wording } from "#shared/wording";

import { findRoomBackgroundLine, requireBackgroundKeeper } from "../../../../../utils/room-background";
import { requireReadableRoom } from "../../../../../utils/room-reach";

import type { AgentLogPage } from "#shared/types";

// One page of the log of a subagent on this room's list of what is under way (docs/web.md, the room screen's list of
// what is under way). A line the list no longer holds answers as ended, so its reader stops following; where the
// source that keeps lines cannot be read, nothing says the line ended.
export default defineEventHandler(async (event): Promise<AgentLogPage> => {
  const room = requireChatId(event);

  await requireReadableRoom(event, room);

  const reader = await requireBackgroundKeeper(event, room);
  const query = getQuery(event);
  const limit = readLimit(query.limit);
  const before = readCursor(query.before);
  const after = readCursor(query.after);
  let unread = false;
  const line = await findRoomBackgroundLine(event, room, reader, (source) => {
    unread ||= source.lines !== undefined;
  });

  if (line === undefined) {
    if (unread) throw fail(503, wording(CONTROL_UNREACHABLE));

    return { lines: [], hasMore: false, ended: true };
  }

  if (line.call.kind !== "subagent" || line.source.lines === undefined) throw fail(404, wording("room.error.background_gone"));

  return await line.source.lines(line.call, { ...(before === null ? {} : { before }), ...(after === null ? {} : { after }) }, limit);
});
