import { wording } from "#shared/wording";

import { filedAccount } from "../../../../../utils/agent-ownership";
import { everySupervisor } from "../../../../../utils/agency";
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
  const owns = async (): Promise<boolean> => signed.id !== null && (await everySupervisor()).some((one) => one.name === name && filedAccount(one) === signed.id);
  if (!signed.administrator && !(await owns())) throw fail(403, wording("room.error.supervisor_own_session_failed"));

  await requireWritableRoom(event, chatId);

  return await writeOwnSession(signed, chatId, name, body.on);
});
