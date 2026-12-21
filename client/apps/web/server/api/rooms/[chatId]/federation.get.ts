import { signedInUser } from "../../../utils/accounts";
import { FEDERATION_CODES } from "../../../utils/federation";
import { ownerHeaders } from "../../../utils/owner-key";
import { requireReadableRoom } from "../../../utils/room-reach";

import type { RoomFederation } from "#shared/types";

// A shared room's members, rights, settings and succession, with the signed-in account's own name in the room.
export default defineEventHandler(async (event): Promise<RoomFederation> => {
  const signed = await signedInUser(event);
  const chatId = requireChatId(event);

  await requireReadableRoom(event, chatId);

  const view = (await receiverCall(receiver().GET("/rooms/{roomId}/federation", { params: { path: { roomId: chatId } }, headers: ownerHeaders(signed) }), {
    passStatus: [403],
    codes: FEDERATION_CODES
  })) as Omit<RoomFederation, "me"> & { server: string };
  const { owner, admins, members, settings, transfer, succession } = view;

  return { me: signed.id === null ? null : `@${signed.id}:${view.server}`, owner, admins, members, settings, transfer, succession };
});
