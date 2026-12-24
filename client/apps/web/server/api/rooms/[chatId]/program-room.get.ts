import { signedInUser } from "../../../utils/accounts";
import { receiverRoute } from "../../../utils/receiver";
import { administersRoom } from "../../../utils/room-governance";
import { mayChangeRoom, readsRoom, requireReadableRoom } from "../../../utils/room-reach";

import type { RoomProgramRoom } from "#shared/types";

// Whether a room is linked to another room's session, read as the room information opens (docs/web.md, the room
// information's linked session): the other room's title is told only to a reader of that room, and its number to
// no one. The title is the room's own, never the agent's name a room of one person and one supervisor is listed by.
export default defineEventHandler(async (event): Promise<RoomProgramRoom> => {
  await requireUserSession(event);

  const chatId = requireChatId(event);

  await requireReadableRoom(event, chatId);

  const { programRoom } = await receiverRoute<{ programRoom: number | null }>(`/rooms/${chatId}/program-room`);

  if (programRoom === null) return { linked: false, title: null, unlinks: false };

  const unlinks = await administersRoom(await signedInUser(event), chatId, await mayChangeRoom(event, chatId));

  if (!(await readsRoom(event, programRoom))) return { linked: true, title: null, unlinks };

  const { title } = await receiverRoute<{ title: string | null }>(`/rooms/${programRoom}/title`);

  return { linked: true, title, unlinks };
});
