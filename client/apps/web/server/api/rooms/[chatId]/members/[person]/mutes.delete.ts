import { signedInUser } from "../../../../../utils/accounts";
import { unmuteRoomMember } from "../../../../../utils/console-rooms";
import { fail } from "../../../../../utils/fail";
import { requireWritableRoom } from "../../../../../utils/room-reach";

import { wording } from "#shared/wording";

// A chat service member's mute taken away from them by the signed-in login, their words waking the room's
// supervisors again (docs/web.md, the room screen's members entry). As with muting one, the receiver says whose
// standing in the room reaches writing mutes and refuses anyone else, and the console adds only that this login
// writes in the room.
export default defineEventHandler(async (event): Promise<void> => {
  const signed = await signedInUser(event);
  const room = requireChatId(event);

  await requireWritableRoom(event, room);

  if (signed.id === null) throw fail(403, wording("members.error.mute_forbidden"));

  const person = Number(getRouterParam(event, "person") ?? "");

  if (!Number.isSafeInteger(person) || person <= 0) throw fail(400, wording("members.error.mute_failed"));

  await unmuteRoomMember(`/rooms/${room}/members/${person}/mutes`, String(signed.id));
  setResponseStatus(event, 204);
});
