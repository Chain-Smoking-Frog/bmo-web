import { requireBackgroundKeeper, roomBackground } from "../../../utils/room-background";
import { requireReadableRoom } from "../../../utils/room-reach";

import type { BackgroundView } from "#shared/types";

// What is under way for this room, for the administrator and whoever governs the room (docs/web.md, the room screen's
// list of what is under way), oldest first: the tool host's running calls with their wake for this room, the
// background work a supervisor's program still runs for it and the jobs it launched that are under way. A unit that
// cannot be read leaves its part out.
export default defineEventHandler(async (event): Promise<BackgroundView> => {
  const room = requireChatId(event);

  await requireReadableRoom(event, room);

  const reader = await requireBackgroundKeeper(event, room);

  return { calls: (await roomBackground(room, reader)).map((line) => line.call) };
});
