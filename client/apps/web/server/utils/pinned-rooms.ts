import { readPinnedRooms } from "#shared/pinned-rooms";

import { useWebSql } from "./db";

// The rooms each account pinned for itself, and in what order (docs/accounts.md, 「A person's own pinned rooms」):
// one row of `web_pinned_rooms` to a login, holding the room numbers as JSON, first to last.

/** The account's own order, empty where it kept none and where the stored text does not read as one. */
export async function ownPinnedRooms(user: string): Promise<number[]> {
  const row = (await useWebSql().get("SELECT rooms FROM web_pinned_rooms WHERE user_name = $1", user)) as { rooms: string } | null;

  if (row === null) return [];

  try {
    return readPinnedRooms(JSON.parse(row.rooms));
  } catch {
    return [];
  }
}

/** The account's own order written whole. */
export async function saveOwnPinnedRooms(user: string, rooms: readonly number[], now: number, userId: number | null): Promise<void> {
  await useWebSql().run(`INSERT INTO web_pinned_rooms (user_name, user_id, rooms, updated_at) VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_name) DO UPDATE SET user_id = excluded.user_id, rooms = excluded.rooms, updated_at = excluded.updated_at`, user, userId, JSON.stringify(rooms), now);
}
