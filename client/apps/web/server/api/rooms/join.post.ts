import { wording } from "#shared/wording";

import { signedInUser } from "../../utils/accounts";
import { accountShownName, standRecordIdentity } from "../../utils/console-rooms";
import { FEDERATION_CODES } from "../../utils/federation";
import { ownerHeaders } from "../../utils/owner-key";
import { roomReachSettled } from "../../utils/room-reach";

import type { RoomAdded } from "#shared/types";

// The signed-in account coming into a shared room by the invite code it holds.
export default defineEventHandler(async (event): Promise<RoomAdded> => {
  const signed = await signedInUser(event);
  const body = await readBody<{ code?: unknown }>(event);
  const code = typeof body?.code === "string" ? body.code.replace(/\s+/g, "") : "";

  if (code === "") throw fail(400, wording("room.error.invite_code"));
  if (signed.id === null) throw fail(403, wording("room.error.no_account"));

  await standRecordIdentity(signed.id, await accountShownName(signed.id, signed.name));

  const joined = (await receiverCall(receiver().POST("/federation/joins", { body: { account: signed.id, code }, headers: ownerHeaders(signed) }), {
    passStatus: [403],
    codes: { ...FEDERATION_CODES, "bad-request": "room.error.invite_code" }
  })) as { room: number };

  await roomReachSettled({ account: signed.id, room: joined.room, left: false });

  return { chatId: joined.room, title: null };
});
