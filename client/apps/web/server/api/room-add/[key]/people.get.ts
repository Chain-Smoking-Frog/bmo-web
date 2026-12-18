import { wording } from "#shared/wording";

import { readableRooms } from "../../../utils/room-reach";

import type { RoomAddContactPage } from "#shared/types";

// The people a chat service finds by a name, beyond the contacts its account lists, for the administrator starting
// a conversation with one: every person found, each as a contact a start names, and none opened here; an empty page
// found nobody (the receiver's `docs/api.md`, 「Rooms」). The search goes out as the signed-in person's own account,
// named as the contacts route names it, and never by anything the request says.
export default defineEventHandler(async (event): Promise<RoomAddContactPage> => {
  const signed = await requireAdministrator(event);

  const key = getRouterParam(event, "key") ?? "";
  const asked = getQuery(event).name;
  const name = typeof asked === "string" ? asked.trim() : "";

  if (key === "" || name === "") throw fail(400, wording("room.error.room_add_refused"));

  const readable = await readableRooms(event);
  const reads = (room: number | null | undefined): boolean => room !== null && room !== undefined && readable.has(room);
  const page = await receiverCall(
    receiver().GET("/providers/{key}/people", { params: { path: { key }, query: { name, ...(await chatAccountOf(signed)) } } })
  );

  return { items: page.items.map((person) => ({ id: person.id, name: person.name, kind: person.kind, roomId: person.roomId ?? null, held: reads(person.roomId) && person.held, added: reads(person.roomId) && person.added })), more: false };
});
