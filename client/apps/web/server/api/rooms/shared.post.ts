import { ROOM_TITLE_LIMIT } from "#shared/config";
import { wording } from "#shared/wording";

import { signedInUser } from "../../utils/accounts";
import { accountShownName, standRecordIdentity } from "../../utils/console-rooms";
import { FEDERATION_CODES } from "../../utils/federation";
import { ownerHeaders } from "../../utils/owner-key";
import { roomReachSettled } from "../../utils/room-reach";

import type { RoomAdded } from "#shared/types";

// A room shared with other servers, made by the signed-in account, which owns it.
export default defineEventHandler(async (event): Promise<RoomAdded> => {
  const signed = await signedInUser(event);
  const body = await readBody<{ title?: unknown }>(event);
  const title = typeof body?.title === "string" ? body.title.trim() : "";

  if (title === "") throw fail(400, wording("room.error.open_title"));
  if (title.length > ROOM_TITLE_LIMIT) throw fail(400, wording("common.error.too_long", { n: ROOM_TITLE_LIMIT }));
  if (signed.id === null) throw fail(403, wording("room.error.no_account"));

  // The room's other servers know the account by the name it goes by on the record.
  await standRecordIdentity(signed.id, await accountShownName(signed.id, signed.name));

  const made = (await receiverCall(receiver().POST("/federation/rooms", { body: { account: signed.id, title }, headers: ownerHeaders(signed) }), { passStatus: [403], codes: FEDERATION_CODES })) as { room: number };

  await roomReachSettled({ account: signed.id, room: made.room, left: false });

  return { chatId: made.room, title };
});
