import { wording } from "#shared/wording";

import { keepingOn } from "../../../../utils/messenger-keeping";

// Sets the reader's own choice whether the rooms their messenger account on a chat service reads, of those that stand
// on no list, are kept; never the service's own (the receiver's `docs/receiver.md`, 「Keeping a room never added」).
export default defineEventHandler(async (event): Promise<{ keep: boolean }> => {
  const key = getRouterParam(event, "service") ?? "";
  const account = await keepingOn(event, key);
  const body: unknown = await readBody(event);
  const keep: unknown = typeof body === "object" && body !== null ? Reflect.get(body, "keep") : undefined;

  if (typeof keep !== "boolean") throw fail(400, wording("messengers.error.keeping_failed"));

  return await receiverCall(receiver().PUT("/providers/{key}/keeping", { params: { path: { key }, query: { account } }, body: { keep } }));
});
