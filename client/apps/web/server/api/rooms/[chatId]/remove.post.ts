import { wording } from "#shared/wording";
import { removalQuery } from "../../../utils/console-rooms";
import { receiverRoute } from "../../../utils/receiver";
import { removalLeft } from "../../../utils/room-removal";
import { governsRoom } from "../../../utils/room-governance";
import { mayChangeRoom, requireReadableRoom } from "../../../utils/room-reach";

import type { RoomRemovalAnswer } from "#shared/types";

// This room's registration removed with its whole record, carried to the receiver under the administrator's name and
// as his account. It waits for the receiver's answer, which waits out the room's rounds ending and every holder's part.
// It is taken only of a room he governs as anyone does, which the console judges first and the receiver again; any
// other is refused 403 `not-room-leader`, said in the pack's sentence (docs/web.md, 「Access」, the room menu's
// removal of its registration). A room no account and no unit leads is governed by nobody.

// What the receiver answers a removal with; the fields the console's screen does not show stand aside.
interface RemovalRead {
  taken?: RoomRemovalAnswer["taken"];
  cleared?: RoomRemovalAnswer["cleared"];
  pictures?: string[];
  folders?: RoomRemovalAnswer["folders"];
  // Each a kind with its path, said here in the pack's sentence for it.
  couldNot?: unknown[];
}

export default defineEventHandler(async (event): Promise<RoomRemovalAnswer> => {
  const signed = await requireAdministrator(event);
  const chatId = requireChatId(event);

  await requireReadableRoom(event, chatId);
  if (!(await governsRoom(signed, chatId, await mayChangeRoom(event, chatId)))) throw fail(403, wording("room.error.not_room_leader"));

  const answer = await receiverRoute<RemovalRead>(`/rooms/${chatId}?${removalQuery(signed, false)}`, { method: "DELETE" }, { passStatus: [403] });

  return {
    chat: chatId,
    taken: answer.taken ?? [],
    cleared: answer.cleared ?? [],
    pictures: answer.pictures ?? [],
    settings: [],
    folders: answer.folders ?? [],
    copies: [],
    left: removalLeft(answer.couldNot)
  };
});
