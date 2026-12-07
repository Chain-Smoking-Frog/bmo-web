import { useWebSql } from "./db";

// The rooms each account left or was taken out of on the console (docs/web.md, 「Access」), the console's own table
// `web_room_leaves`. A room an account left reaches it no more through the messages its linked identities left there,
// nor as one of the deployment's rooms, until it is let in again; its membership, once it holds one again, stands
// whatever the table says.

/** The rooms the account left. */
export async function roomsLeft(account: number): Promise<ReadonlySet<number>> {
  const rows = (await useWebSql().all('SELECT chat_id AS "chatId" FROM web_room_leaves WHERE user_id = $1', account)) as { chatId: number }[];

  return new Set(rows.map((row) => Number(row.chatId)));
}

/** The account's leaving of the room written down, at `now`. */
export async function markRoomLeft(account: number, room: number, now: number = Date.now()): Promise<void> {
  await useWebSql().run(
    `INSERT INTO web_room_leaves (user_id, chat_id, left_at) VALUES ($1, $2, $3)
     ON CONFLICT (user_id, chat_id) DO UPDATE SET left_at = excluded.left_at`,
    account,
    room,
    now
  );
}

/** The account's leaving of the room taken back, as it is let in again. */
export async function forgetRoomLeft(account: number, room: number): Promise<void> {
  await useWebSql().run("DELETE FROM web_room_leaves WHERE user_id = $1 AND chat_id = $2", account, room);
}
