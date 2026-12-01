import { wording } from "#shared/wording";

import { accountListsRoom, keepingOn } from "../../../../../../utils/messenger-keeping";

// Sets one room's keeping choice over the reader's and its chat service's, or takes it away with null, on a room the
// reader's own messenger account on that service lists alone (the receiver's `docs/receiver.md`, 「Keeping a room
// never added」).
export default defineEventHandler(async (event): Promise<{ keep: boolean | null }> => {
  const key = getRouterParam(event, "service") ?? "";
  const account = await keepingOn(event, key);
  const roomId = Number(getRouterParam(event, "roomId"));
  const body: unknown = await readBody(event);
  const keep: unknown = typeof body === "object" && body !== null ? Reflect.get(body, "keep") : undefined;

  if (!Number.isSafeInteger(roomId) || !(keep === null || typeof keep === "boolean")) throw fail(400, wording("messengers.error.keeping_failed"));
  if (!(await accountListsRoom(key, account, roomId))) throw fail(403, wording("messengers.error.room_not_yours"));

  return await receiverCall(receiver().PUT("/rooms/{roomId}/keeping", { params: { path: { roomId } }, body: { keep } }));
});
