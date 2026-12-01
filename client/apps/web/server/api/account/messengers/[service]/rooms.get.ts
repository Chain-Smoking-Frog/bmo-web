import { keepingOn } from "../../../../utils/messenger-keeping";

import type { KeepingRoomPage } from "#shared/types";

// A page of the rooms the reader's own messenger account on a chat service is in that were never added, each with its
// own keeping choice, for the reader choosing which to keep; `after` and `limit` go as they came (the receiver's
// `docs/api.md`, 「Rooms」).
export default defineEventHandler(async (event): Promise<KeepingRoomPage> => {
  const key = getRouterParam(event, "service") ?? "";
  const accountId = await keepingOn(event, key);
  const query = getQuery(event);
  const after = Number(query.after);
  const limit = Number(query.limit);

  const page = await receiverCall(
    receiver().GET("/providers/{key}/rooms", {
      params: {
        path: { key },
        query: {
          accountId,
          ...(Number.isSafeInteger(after) && query.after !== undefined ? { after } : {}),
          ...(Number.isSafeInteger(limit) && limit > 0 ? { limit } : {})
        }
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
