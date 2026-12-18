import { wording } from "#shared/wording";

import { readableRooms } from "../../../utils/room-reach";

import type { RoomAddPage } from "#shared/types";

// A page of the rooms a chat service's account is in, as the service answers them through the receiver, each with
// whether the receiver already holds it and its kind, a one-to-one where it is private to one person and a group
// otherwise, for the administrator choosing one to add; `after` and `limit` go as they
// came (the receiver's `docs/api.md`, 「Rooms」). They are the signed-in person's own account's, named by their user
// id where the model gives them one and never by anything the request says; with none, the service answers its own
// account's.
export default defineEventHandler(async (event): Promise<RoomAddPage> => {
  const signed = await requireAdministrator(event);

  const key = getRouterParam(event, "key") ?? "";
  const query = getQuery(event);
  const after = Number(query.after);
  const limit = Number(query.limit);

  if (key === "") throw fail(400, wording("room.error.room_add_refused"));

  const readable = await readableRooms(event);
  const page = await receiverCall(
    receiver().GET("/providers/{key}/rooms", {
      params: {
        path: { key },
        query: {
          ...(Number.isSafeInteger(after) && query.after !== undefined ? { after } : {}),
          ...(Number.isSafeInteger(limit) && limit > 0 ? { limit } : {}),
          ...(await chatAccountOf(signed))
        }
      }
    })
  );

  return { items: page.items.map((room) => ({ id: room.id, title: room.title, kind: room.privateTo === null ? "group" : "owner", held: readable.has(room.id) && (room.held || room.added), added: readable.has(room.id) && room.added })), more: page.more };
});
