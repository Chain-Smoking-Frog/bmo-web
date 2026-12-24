import { wording } from "#shared/wording";

import { signedInUser } from "../../../utils/accounts";
import { acting, administratorBy } from "../../../utils/console-rooms";
import { receiverRoute } from "../../../utils/receiver";
import { administersRoom } from "../../../utils/room-governance";
import { mayChangeRoom, requireReadableRoom } from "../../../utils/room-reach";

import type { RoomAvatarMode } from "#shared/types";

// A room's avatar mode turned on or off by whoever holds `admin` on the room, as their account (docs/web.md, the room
// information's avatar mode): the console judges it first and the receiver again, refusing anyone else 403
// `not-room-leader`, said in the pack's sentence (docs/web.md, 「Access」).
export default defineEventHandler(async (event): Promise<Pick<RoomAvatarMode, "on">> => {
  await requireUserSession(event);

  const signed = await signedInUser(event);
  const chatId = requireChatId(event);
  const body = await readBody<{ on?: unknown }>(event);

  if (typeof body?.on !== "boolean") throw fail(400, wording("room_info.error.avatar_mode_failed"));

  await requireReadableRoom(event, chatId);
  if (!(await administersRoom(signed, chatId, await mayChangeRoom(event, chatId)))) throw fail(403, wording("room.error.not_room_leader"));

  const query = new URLSearchParams({ by: administratorBy(signed) });
  const account = acting(signed).account;

  if (account !== undefined) query.set("account", String(account));

  const answer = await receiverRoute<{ avatarMode: boolean }>(
    `/rooms/${chatId}/avatar-mode?${query.toString()}`,
    { method: "PUT", body: { avatarMode: body.on } },
    { passStatus: [403] }
  );

  return { on: answer.avatarMode };
});
