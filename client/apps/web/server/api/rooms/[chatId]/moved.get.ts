import { roomMovedTo } from "../../../utils/receiver";
import { forgetAdministratorsRooms, requireReadableRoom } from "../../../utils/room-reach";
import { keepMovedSends } from "../../../utils/send-keys";

import type { MovedRoom } from "#shared/types";

// Where a room given another number is now, with the place there of the message `at` names (docs/web.md, 「A room given
// another number」). It is answered to whoever reads the room under its new number; anyone else, and a number that
// leads nowhere, is refused as a room that does not stand is.
export default defineEventHandler(async (event): Promise<MovedRoom> => {
  await requireUserSession(event);

  const chatId = requireChatId(event);
  const moved = await roomMovedTo(chatId, readMessageCursor(getQuery(event).at));

  if (moved === null) {
    throw createError({ statusCode: 404, statusMessage: "Not Found" });
  }

  // The rooms kept of an administrator may be the ones read before the move.
  forgetAdministratorsRooms();
  await requireReadableRoom(event, moved.chatId);
  await keepMovedSends(chatId, moved.chatId);

  return moved;
});
