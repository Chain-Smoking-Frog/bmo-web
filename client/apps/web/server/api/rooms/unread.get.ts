import { roomIdsOf, unreadOfRooms } from "../../utils/room-reads";

// The unread counts of the rooms `?rooms=<id>,<id>` names, by room, for those of them the reader reads, unlisted
// rooms among them (docs/web.md, 「Sidebar」).
export default defineEventHandler(async (event): Promise<Record<string, number>> => {
  const signed = await signedInUser(event);
  const asked = roomIdsOf(String(getQuery(event).rooms ?? "").split(","));

  return Object.fromEntries(await unreadOfRooms(signed, asked, await readableRooms(event)));
});
