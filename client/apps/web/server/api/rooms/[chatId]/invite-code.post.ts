import { wording } from "#shared/wording";

import { signedInUser } from "../../../utils/accounts";
import { FEDERATION_CODES } from "../../../utils/federation";
import { ownerHeaders } from "../../../utils/owner-key";

import type { RoomInviteCode } from "#shared/types";

// An invite code to a shared room, issued by the signed-in account where the room lets it invite.
export default defineEventHandler(async (event): Promise<RoomInviteCode> => {
  const signed = await signedInUser(event);
  const chatId = requireChatId(event);

  await requireReadableRoom(event, chatId);

  if (signed.id === null) throw fail(403, wording("room.error.no_account"));

  const issued = (await receiverCall(receiver().POST("/rooms/{roomId}/federation/invites", { params: { path: { roomId: chatId } }, body: { by: signed.id }, headers: ownerHeaders(signed) }), {
    passStatus: [403],
    codes: FEDERATION_CODES
  })) as { code: string; expiresAt: number };

  return { code: issued.code, expiresAt: Math.floor(issued.expiresAt / 1000) };
});
