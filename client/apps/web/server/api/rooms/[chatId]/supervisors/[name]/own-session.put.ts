import { wording } from "#shared/wording";

import { supervisorOwnedBy } from "../../../../../utils/axes";
import { requireWritableRoom } from "../../../../../utils/room-reach";
import { writeOwnSession } from "../../../../../utils/room-supervisors";

import type { RoomSupervisorOwnSession } from "#shared/types";

// Whether a supervisor keeps a session of its own for a room (docs/web.md, the room screen's members tab), set by the
// administrator and by the account the supervisor is filed under, in a room they may change. The console judges who
// may; the receiver refuses a change in another account's private room, as the answering switch does.
export default defineEventHandler(async (event): Promise<RoomSupervisorOwnSession> => {
  await requireUserSession(event);

  const signed = await signedInUser(event);
  const chatId = requireChatId(event);
  const name = getRouterParam(event, "name") ?? "";
  const body = await readBody<{ on?: unknown }>(event);

  if (name.trim() === "" || typeof body?.on !== "boolean") throw fail(400, wording("room.error.supervisor_own_session_failed"));
  if (!signed.administrator && !(await supervisorOwnedBy(name, signed.id))) throw fail(403, wording("room.error.supervisor_own_session_failed"));

  await requireWritableRoom(event, chatId);

  return await writeOwnSession(signed, chatId, name, body.on);
});
