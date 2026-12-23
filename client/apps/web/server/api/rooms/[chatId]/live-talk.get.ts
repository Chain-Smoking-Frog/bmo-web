import { talkHeld } from "../../../utils/live-socket";
import { requireReadableRoom } from "../../../utils/room-reach";

// Whether the signed-in account holds a live talk in the room, on this device or another (docs/web.md, 「Live talk」).
export default defineEventHandler(async (event): Promise<{ on: boolean }> => {
  const signed = await signedInUser(event);
  const chatId = requireChatId(event);

  await requireReadableRoom(event, chatId);

  return { on: signed.id !== null && talkHeld(chatId, String(signed.id)) };
});
