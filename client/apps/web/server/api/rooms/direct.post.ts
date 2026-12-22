import { wording } from "#shared/wording";

import { signedInUser } from "../../utils/accounts";
import { directRoom } from "../../utils/direct-room";
import { fail } from "../../utils/fail";

import type { RoomAdded } from "#shared/types";

// The room the reader talks with one person in alone (docs/web.md, the room screen's section on opening a room and
// letting people in).
export default defineEventHandler(async (event): Promise<RoomAdded> => {
  const signed = await signedInUser(event);
  const user = (await readBody<{ user?: unknown }>(event))?.user;

  if (typeof user !== "string" || !/^\d+$/.test(user)) throw fail(400, wording("room.error.open_failed"));

  return await directRoom(signed, user);
});
