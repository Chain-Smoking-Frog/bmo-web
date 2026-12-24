import { changedPins, PINNED_ROOMS_MOST, readPinnedRooms } from "#shared/pinned-rooms";
import { wording } from "#shared/wording";

import { useWebSql } from "./db";
import { fail } from "./fail";
import { receiverRoute, roomMovedTo } from "./receiver";
import { forgetLinkedRooms, readsRoom } from "./room-reach";

import type { PinChange } from "#shared/pinned-rooms";
import type { SignedIn } from "./accounts";
import type { H3Event } from "h3";

// The rooms each account pinned for itself, and in what order (docs/accounts.md, 「A person's own pinned rooms」):
// one row of `web_pinned_rooms` to a login, holding the room numbers as JSON, first to last. A room given another
// number is read and written under the number it has now, which the receiver knows before the account service moves
// the rows it stands in (docs/web.md, 「A room given another number」).

/** A room's old number, and the number it has now. */
type NewNumbers = ReadonlyMap<number, number>;

/** The account's own order as it is stored, empty where it kept none and where the stored text does not read as one. */
export async function ownPinnedRooms(user: string): Promise<number[]> {
  return storedRooms(await useWebSql().get("SELECT rooms FROM web_pinned_rooms WHERE user_name = $1", user));
}

/** The account's own order, each room under the number it has now. */
export async function readOwnPinnedRooms(event: H3Event, user: string): Promise<number[]> {
  const stored = await ownPinnedRooms(user);

  return renumbered(stored, await newNumbers(event, stored));
}

/** The account's own order written whole. */
export async function saveOwnPinnedRooms(user: string, rooms: readonly number[], now: number, userId: number | null): Promise<void> {
  await useWebSql().run(`INSERT INTO web_pinned_rooms (user_name, user_id, rooms, updated_at) VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_name) DO UPDATE SET user_id = excluded.user_id, rooms = excluded.rooms, updated_at = excluded.updated_at`, user, userId, JSON.stringify(rooms), now);
}

/**
 * One change made to the account's own order, answering the order it leaves; a new pin past the ceiling is refused
 * and changes nothing. The receiver is asked outside the write, so a room may be given another number between the
 * two: it is asked once more after, and what moved meanwhile is put right.
 */
export async function changeOwnPinnedRooms(event: H3Event, signed: SignedIn, change: PinChange): Promise<number[]> {
  const numbers = await newNumbers(event, [...(await ownPinnedRooms(signed.name)), ...roomsNamed(change)]);
  const asked = changeRenumbered(change, numbers);
  const rooms = await writePins(signed, numbers, asked);
  let later: NewNumbers;

  try {
    later = await newNumbers(event, [...rooms, ...roomsNamed(asked)]);
  } catch (error) {
    // The change is kept, and the next read asks for the numbers again.
    console.warn(`the pinned rooms of ${signed.name} were kept without asking again which rooms moved: ${String(error)}`);

    return rooms;
  }

  if (later.size === 0) return rooms;

  // A room the change itself names was written under its old number, so the change is made again under the new one.
  return await writePins(signed, later, roomsNamed(asked).some((room) => later.has(room)) ? changeRenumbered(asked, later) : null);
}

/**
 * The account's order as it stands now, put under the new numbers and changed where a change is given, in one commit.
 * The row is inserted before it is locked, so the write waits for a move of the whole table (`POST /room-moves`)
 * before it holds a row that move needs.
 */
async function writePins(signed: SignedIn, numbers: NewNumbers, change: PinChange | null): Promise<number[]> {
  const sql = useWebSql();
  const now = Date.now();

  return await sql.transaction(async () => {
    await sql.run("INSERT INTO web_pinned_rooms (user_name, user_id, rooms, updated_at) VALUES ($1, $2, '[]', $3) ON CONFLICT (user_name) DO NOTHING", signed.name, signed.id, now);

    const standing = renumbered(storedRooms(await sql.get("SELECT rooms FROM web_pinned_rooms WHERE user_name = $1 FOR UPDATE", signed.name)), numbers);
    const rooms = change === null ? standing : changedPins(standing, change);

    if (rooms === null) throw fail(413, wording("room.error.pinned_order_too_long", { count: PINNED_ROOMS_MOST }));

    await sql.run("UPDATE web_pinned_rooms SET user_id = $2, rooms = $3, updated_at = $4 WHERE user_name = $1", signed.name, signed.id, JSON.stringify(rooms), now);

    return rooms;
  });
}

function storedRooms(row: unknown): number[] {
  if (row === null) return [];

  try {
    return readPinnedRooms(JSON.parse((row as { rooms: string }).rooms));
  } catch {
    return [];
  }
}

/**
 * The rooms among these given another number, each with the number it has now. The receiver judges where a number
 * leads, one moved twice and one registered again among them. A room whose new number the reader does not read is left
 * out, so nobody learns the number of a room closed to them. A receiver that lists no moves has moved none.
 */
async function newNumbers(event: H3Event, rooms: readonly number[]): Promise<NewNumbers> {
  if (rooms.length === 0) return new Map();

  const named = new Set(rooms);
  const moves = await foundOr(receiverRoute<{ items: { fromRoomId: number; movedAt: number | null; undoneAt: number | null }[] }>("/room-moves"), { items: [] });
  const old = moves.items.filter((move) => move.movedAt !== null && move.undoneAt === null && named.has(move.fromRoomId)).map((move) => move.fromRoomId);

  if (old.length === 0) return new Map();

  // The rooms kept of the reader's linked identities may be the ones read before the move.
  forgetLinkedRooms();

  const found = await Promise.all(
    old.map(async (from): Promise<[number, number][]> => {
      const to = (await roomMovedTo(from, null))?.chatId;

      // A room removed since its move stands nowhere, which its reader is refused as not found.
      return to !== undefined && (await foundOr(readsRoom(event, to), false)) ? [[from, to]] : [];
    })
  );

  return new Map(found.flat());
}

/** What was asked, or `absent` where the answer is that it does not stand. */
async function foundOr<T>(asked: Promise<T>, absent: T): Promise<T> {
  try {
    return await asked;
  } catch (error) {
    if ((error as { statusCode?: number } | null)?.statusCode === 404) return absent;

    throw error;
  }
}

/** The rooms under their new numbers, the earlier place standing where two of them are now one room. */
function renumbered(rooms: readonly number[], numbers: NewNumbers): number[] {
  return [...new Set(rooms.map((room) => numbers.get(room) ?? room))];
}

/** The rooms a change names. */
function roomsNamed(change: PinChange): number[] {
  return change.pinned && typeof change.before === "number" ? [change.room, change.before] : [change.room];
}

function changeRenumbered(change: PinChange, numbers: NewNumbers): PinChange {
  const room = numbers.get(change.room) ?? change.room;

  if (!change.pinned || typeof change.before !== "number") return { ...change, room };

  return { ...change, room, before: numbers.get(change.before) ?? change.before };
}
