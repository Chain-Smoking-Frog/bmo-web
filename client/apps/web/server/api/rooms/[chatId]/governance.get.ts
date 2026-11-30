import { signedInUser } from "../../../utils/accounts";
import { governsRoom } from "../../../utils/room-governance";
import { mayChangeRoom, requireReadableRoom } from "../../../utils/room-reach";

import type { RoomGovernance } from "#shared/types";

// Whether the reader governs the room, read as the room's screen opens so it offers the delete of any message, the
// room's picture and, for the administrator, its removal only where the receiver takes them (docs/web.md, 「Access」).
export default defineEventHandler(async (event): Promise<RoomGovernance> => {
  await requireUserSession(event);

  const chatId = requireChatId(event);

  await requireReadableRoom(event, chatId);

  return { governs: await governsRoom(await signedInUser(event), chatId, await mayChangeRoom(event, chatId)) };
});
