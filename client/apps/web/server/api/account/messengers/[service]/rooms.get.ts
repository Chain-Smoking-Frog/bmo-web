import { wording } from "#shared/wording";

import type { KeepingRoomPage } from "#shared/types";

// A page of the rooms a chat service's account is in that were never added, each with its own keeping choice, for
// the administrator choosing which to keep; `after` and `limit` go as they came (the receiver's `docs/api.md`,
// 「Rooms」).
export default defineEventHandler(async (event): Promise<KeepingRoomPage> => {
  await requireAdministrator(event);

  const key = getRouterParam(event, "service") ?? "";
  const query = getQuery(event);
  const after = Number(query.after);
  const limit = Number(query.limit);

  if (key === "") throw fail(400, wording("messengers.error.keeping_failed"));

  const page = await receiverCall(
    receiver().GET("/providers/{key}/rooms", {
      params: {
        path: { key },
        query: { ...(Number.isSafeInteger(after) && query.after !== undefined ? { after } : {}), ...(Number.isSafeInteger(limit) && limit > 0 ? { limit } : {}) }
      }
    })
  );
  const last = page.items.at(-1);

  return {
    items: page.items.filter((room) => !room.added).map((room) => ({ id: room.id, title: room.title, keep: room.keep ?? null })),
    more: page.more,
    next: last?.id ?? null
  };
});
