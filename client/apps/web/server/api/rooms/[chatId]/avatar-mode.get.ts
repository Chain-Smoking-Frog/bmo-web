import { signedInUser } from "../../../utils/accounts";
import { roomAvatarMode } from "../../../utils/receiver";
import { administersRoom } from "../../../utils/room-governance";
import { mayChangeRoom, requireReadableRoom } from "../../../utils/room-reach";

import type { RoomAvatarMode } from "#shared/types";

// A room's avatar mode, read by the room information and the add dialog (docs/web.md, the room information's avatar
// mode): the receiver's switch, whether this reader is offered it, and whether anyone answers the room.
export default defineEventHandler(async (event): Promise<RoomAvatarMode> => {
  await requireUserSession(event);

  const signed = await signedInUser(event);
  const chatId = requireChatId(event);

  await requireReadableRoom(event, chatId);

  return await roomAvatarMode(chatId, await administersRoom(signed, chatId, await mayChangeRoom(event, chatId)));
});
