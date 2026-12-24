import { wording } from "#shared/wording";

import { acting } from "../../../utils/console-rooms";
import { ADMINISTRATOR_ONLY, SUPERVISOR_CODES, receiver, receiverCall } from "../../../utils/receiver";
import { requireWritableRoom } from "../../../utils/room-reach";
import { writeOwnSession } from "../../../utils/room-supervisors";

import type { RoomNamedSupervisors } from "#shared/types";

// A room's supervisors written whole, for the administrator alone, as his account: the receiver keeps the list as the
// room's own answerers and, in an avatar room, as the whole of who its words may call, and refuses a name the agency
// does not register (`unknown-supervisor`) and a change in another account's private room, which is refused here
// first (docs/web.md, 「Access」). The receiver's route declares `account` and reads no `by`, so the account goes and
// nothing else. An empty list is the setting left unset, which hands the room to the default answerer. `ownSessions`
// says, by name, whether a supervisor being let in keeps a session of its own there, written before the names so its
// first words there already run in that session.
export default defineEventHandler(async (event): Promise<RoomNamedSupervisors> => {
  const signed = await requireAdministrator(event);
  const chatId = requireChatId(event);
  const body = await readBody<{ supervisors?: unknown; ownSessions?: unknown }>(event);
  const names = body?.supervisors;
  const chosen = body?.ownSessions ?? {};
  const ownSessions = typeof chosen === "object" && !Array.isArray(chosen) ? Object.entries(chosen) : null;

  if (!Array.isArray(names) || names.some((one) => typeof one !== "string") || ownSessions === null || ownSessions.some(([, on]) => typeof on !== "boolean")) throw fail(400, wording("room.error.supervisors_save_failed"));

  await requireWritableRoom(event, chatId);

  for (const [name, on] of ownSessions) await writeOwnSession(signed, chatId, name, on as boolean);

  const answer = await receiverCall(
    receiver().PUT("/rooms/{roomId}/supervisors", { params: { path: { roomId: chatId } }, body: { supervisors: names, ...acting(signed) } }),
    { passStatus: [403], codes: { ...ADMINISTRATOR_ONLY, ...SUPERVISOR_CODES } }
  );

  return { supervisors: answer.supervisors };
});
