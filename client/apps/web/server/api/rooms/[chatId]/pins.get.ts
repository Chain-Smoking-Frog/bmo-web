import { withoutMark } from "#shared/text-marks";

import { markedOf } from "../../../utils/archive";
import { requireReadableRoom } from "../../../utils/room-reach";
import { exactAnswer, receiver } from "../../../utils/receiver";
import { memberNames } from "../../../utils/room-members";

import type { ReceiverPage, ReceiverMessage } from "../../../utils/receiver";
import type { RoomPins } from "#shared/types";

// The room's pinned messages (the receiver's `docs/api.md`, 「Messages」): newest pin first, never a deleted one, read
// for the top bar's pinned button, which steps through them. The record keeps what a pin is; the console only reads
// what it says. A pin's sender wears the name the room calls that person by (docs/web.md, 「One sender's run is one
// block」), the same as the line it pins; an agent's line keeps the name it was filed with.
export default defineEventHandler(async (event): Promise<RoomPins> => {
  await requireUserSession(event);

  const chatId = requireChatId(event);

  await requireReadableRoom(event, chatId);

  const [page, roomNames] = await Promise.all([
    exactAnswer<ReceiverPage<ReceiverMessage>>(
      receiver().GET("/rooms/{roomId}/pins", { params: { path: { roomId: chatId } }, parseAs: "text" })
    ),
    memberNames(chatId)
  ]);

  const nameOf = (message: Pick<ReceiverMessage, "agentName" | "senderId" | "senderName">): string =>
    (message.agentName === null && message.senderId !== null ? roomNames.get(message.senderId) : undefined) ?? message.senderName;

  return {
    items: page.items.map((message) => ({
      messageId: message.id,
      senderName: nameOf(message),
      text: withoutMark(markedOf(message)).words,
      pinnedAt: message.pinnedAt === null ? null : Math.floor(message.pinnedAt / 1000)
    }))
  };
});
