import type { RoomHits } from "#shared/types";

// Where a phrase stands in the whole of a room, for the room's search.
export default defineEventHandler(async (event): Promise<RoomHits> => {
  await requireUserSession(event);

  const chatId = requireChatId(event);

  await requireReadableRoom(event, chatId);

  const q = getQuery(event).q;

  if (typeof q !== "string") throw createError({ statusCode: 400, statusMessage: "q must be text" });

  return { messageIds: await readMessageHits(chatId, q) };
});
