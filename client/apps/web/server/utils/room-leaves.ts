import { useWebSql } from "./db";

// The rooms each account left or was taken out of on the console (docs/web.md, 「Access」), the console's own table
// `web_room_leaves`. A room an account left reaches it no more through the messages its linked identities left there,
// nor as one of the deployment's rooms, until it is let in again; its membership, once it holds one again, stands
// whatever the table says. A leave the receiver has not carried out yet is pending: it hides the membership the
// receiver still holds as well, until the console has the receiver take it out.

/** The rooms an account left, and those of them whose leave the receiver still owes. */
export interface RoomsLeft {
  left: ReadonlySet<number>;
  pending: ReadonlySet<number>;
}

/** One leave the receiver still owes. */
export interface OwedLeave {
  account: number;
  room: number;
}

/** The rooms the account left. */
export async function roomsLeft(account: number): Promise<RoomsLeft> {
  const rows = (await useWebSql().all('SELECT chat_id AS "chatId", pending FROM web_room_leaves WHERE user_id = $1', account)) as {
    chatId: number;
    pending: boolean;
  }[];

  return {
    left: new Set(rows.map((row) => Number(row.chatId))),
    pending: new Set(rows.filter((row) => row.pending).map((row) => Number(row.chatId)))
  };
}

/** The account's leaving of the room written down, at `now`, pending where the receiver has not carried it out. */
export async function markRoomLeft(account: number, room: number, pending = false, now: number = Date.now()): Promise<void> {
  await useWebSql().run(
    `INSERT INTO web_room_leaves (user_id, chat_id, left_at, pending) VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id, chat_id) DO UPDATE SET left_at = excluded.left_at, pending = excluded.pending`,
    account,
    room,
    now,
    pending
  );
}

/** The account's leaving of the room taken back, as it is let in again. */
export async function forgetRoomLeft(account: number, room: number): Promise<void> {
  await useWebSql().run("DELETE FROM web_room_leaves WHERE user_id = $1 AND chat_id = $2", account, room);
}

/** Every leave the receiver still owes, oldest first. */
export async function owedLeaves(): Promise<OwedLeave[]> {
  const rows = (await useWebSql().all('SELECT user_id AS "account", chat_id AS "room" FROM web_room_leaves WHERE pending ORDER BY left_at')) as {
    account: number;
    room: number;
  }[];

  return rows.map((row) => ({ account: Number(row.account), room: Number(row.room) }));
}

/** Whether the leave is still owed, read again just before the receiver is asked for it. */
export async function leaveOwed(leave: OwedLeave): Promise<boolean> {
  return (await useWebSql().get("SELECT 1 AS owed FROM web_room_leaves WHERE user_id = $1 AND chat_id = $2 AND pending", leave.account, leave.room)) !== null;
}

/** The leave carried out by the receiver: the room stays left, owed no more. */
export async function leaveCarriedOut(leave: OwedLeave): Promise<void> {
  await useWebSql().run("UPDATE web_room_leaves SET pending = false WHERE user_id = $1 AND chat_id = $2", leave.account, leave.room);
}
