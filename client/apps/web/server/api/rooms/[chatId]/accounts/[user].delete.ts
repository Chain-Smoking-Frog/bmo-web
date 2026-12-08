import { signedInUser } from "../../../../utils/accounts";
import { takeOutOfRoom } from "../../../../utils/console-rooms";
import { fail } from "../../../../utils/fail";
import { requireEntry, requireLeavable } from "../../../../utils/room-entry";
import { leaveOnReceiver } from "../../../../utils/room-leave-taking";
import { requireWritableRoom, roomReachSettled } from "../../../../utils/room-reach";

import { wording } from "#shared/wording";

// A member taken out of the room (docs/web.md, the room screen's section on opening a room and letting people in): the
// signed-in login leaving, which asks no one, or taking another out where the account service says they may take
// members out, their call right there going with the membership. The receiver writes who took whom out, and the person
// reads the room no more, their open streams falling silent on it at once and their open tabs told their rooms changed:
// the leave is written down (docs/web.md, 「Access」), so neither the messages they left there nor the deployment's
// rooms bring it back. A person who reads the room with no membership to take, through their messages there or as the
// administrator reading the deployment's, leaves it all the same, the receiver's `not-found` meaning nothing is left
// to take out. A person leaving always leaves: where the receiver or its messenger fails, the leave is written down
// as owed, hides the room at once, and is asked of the receiver again until it goes through. Only taking another
// out is refused as the receiver refuses it.
export default defineEventHandler(async (event): Promise<void> => {
  const signed = await signedInUser(event);
  const room = requireChatId(event);

  await requireWritableRoom(event, room);
  const user = getRouterParam(event, "user") ?? "";

  if (!/^\d+$/.test(user)) throw fail(400, wording("members.error.entry_failed"));

  const leaving = signed.id !== null && user === String(signed.id);

  if (leaving) await requireLeavable(room);
  else await requireEntry(signed, room, user, "take-out");

  let owed = false;

  if (leaving) owed = await leaveOnReceiver({ account: Number(user), room });
  else await takeOutOfRoom(room, user, String(signed.id));

  await roomReachSettled({ account: Number(user), room, left: true }, owed);
  setResponseStatus(event, 204);
});
