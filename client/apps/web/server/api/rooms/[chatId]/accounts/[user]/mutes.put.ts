import { signedInUser } from "../../../../../utils/accounts";
import { muteRoomMember } from "../../../../../utils/console-rooms";
import { fail } from "../../../../../utils/fail";
import { requireWritableRoom } from "../../../../../utils/room-reach";

import { wording } from "#shared/wording";

// A console member of the room muted by the signed-in login: the receiver wakes no supervisor on their words there
// (docs/web.md, the room screen's members entry). Who may write a mute is the receiver's own word — the
// administrator, the room's leader or a head of the leader's unit — and it refuses anyone else, the owner's muting
// refused everywhere; the console adds only its own gate that this login writes in the room. The member's account
// number answers beside the standing it now has, so the row goes on standing as the receiver keeps it.
export default defineEventHandler(async (event): Promise<{ account: string; muted: boolean }> => {
  const signed = await signedInUser(event);
  const room = requireChatId(event);

  await requireWritableRoom(event, room);

  if (signed.id === null) throw fail(403, wording("members.error.mute_forbidden"));

  const account = getRouterParam(event, "user") ?? "";

  if (!/^\d+$/.test(account)) throw fail(400, wording("members.error.mute_failed"));

  return { account, muted: await muteRoomMember(`/rooms/${room}/accounts/${account}/mutes`, String(signed.id)) };
});
