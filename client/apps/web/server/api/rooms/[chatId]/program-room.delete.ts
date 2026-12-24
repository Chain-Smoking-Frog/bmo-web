import { wording } from "#shared/wording";

import { signedInUser } from "../../../utils/accounts";
import { administratorBy } from "../../../utils/console-rooms";
import { receiverRoute } from "../../../utils/receiver";
import { administersRoom } from "../../../utils/room-governance";
import { mayChangeRoom, requireReadableRoom } from "../../../utils/room-reach";

// A room's link to another room's session taken away by whoever holds `admin` on the room, as their account
// (docs/web.md, the room information's linked session). The call names the account alone, so the receiver judges it again.
export default defineEventHandler(async (event): Promise<null> => {
  await requireUserSession(event);

  const signed = await signedInUser(event);
  const chatId = requireChatId(event);

  await requireReadableRoom(event, chatId);
  if (!(await administersRoom(signed, chatId, await mayChangeRoom(event, chatId)))) throw fail(403, wording("room.error.not_room_leader"));

  const query = new URLSearchParams({ by: administratorBy(signed) });

  await receiverRoute(`/rooms/${chatId}/program-room?${query.toString()}`, { method: "DELETE" }, { passStatus: [403] });

  return null;
});
