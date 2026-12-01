import { signedInUser } from "../../../../../utils/accounts";
import { muteRoomMember } from "../../../../../utils/console-rooms";
import { fail } from "../../../../../utils/fail";
import { requireWritableRoom } from "../../../../../utils/room-reach";

import { wording } from "#shared/wording";

// A member the room's chat service listed muted by the signed-in login, by the person number the room's lines carry
// them under: the receiver wakes no supervisor on their words there, in a messenger's room as in any other, since
// the mute is the receiver's own setting (docs/web.md, the room screen's members entry). Who may write a mute is the
// receiver's word and it refuses anyone else, the owner's muting refused everywhere; the console adds only that this
// login writes in the room. The standing the receiver keeps answers, so the row stands as it keeps it.
export default defineEventHandler(async (event): Promise<{ person: number; muted: boolean }> => {
  const signed = await signedInUser(event);
  const room = requireChatId(event);

  await requireWritableRoom(event, room);

  if (signed.id === null) throw fail(403, wording("members.error.mute_forbidden"));

  const person = Number(getRouterParam(event, "person") ?? "");

  if (!Number.isSafeInteger(person) || person <= 0) throw fail(400, wording("members.error.mute_failed"));

  return { person, muted: await muteRoomMember(`/rooms/${room}/members/${person}/mutes`, String(signed.id)) };
});
