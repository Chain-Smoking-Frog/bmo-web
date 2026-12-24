import { CONTROL_UNREACHABLE } from "#shared/config";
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
// number is answered under the number it has now, which the receiver knows before the account service moves the rows it
// stands in (docs/web.md, 「A room given another number」), and stored under its old one until the account service was
// told: a move undone before that is never told to it, so nothing would put the old number back.

/** The account service as the receiver names it among the units a move is `owed` to. */
const ACCOUNT_SERVICE = "web";

/** How long one ask for the rooms' new numbers is waited on before it is refused. */
const NUMBERS_WAIT_MS = 5_000;

/** One of the receiver's moves (its `docs/api.md`, 「Rooms given another number」). */
interface RoomMove {
  fromRoomId: number;
  toRoomId: number;
  movedAt: number | null;
  undoneAt: number | null;
  owed?: string[];
}

interface NewNumbers {
  /** A room's old number, and the number it has now. */
  now: ReadonlyMap<number, number>;
  /** The number a room has now, and the old one it is stored under while the account service has yet to be told. */
  untold: ReadonlyMap<number, number>;
}

/** The account's own order as it is stored, empty where it kept none and where the stored text does not read as one. */
export async function ownPinnedRooms(user: string): Promise<number[]> {
  return storedRooms(await useWebSql().get("SELECT rooms FROM web_pinned_rooms WHERE user_name = $1", user));
}

/** The account's own order, each room under the number it has now, refused where the receiver has not said the numbers
 * within `waitMs`. */
export async function readOwnPinnedRooms(event: H3Event, user: string, waitMs: number = NUMBERS_WAIT_MS): Promise<number[]> {
  const stored = await ownPinnedRooms(user);

  return renumbered(stored, (await newNumbers(event, stored, waitMs)).now);
}

/**
 * One change made to the account's own order, answering the order it leaves; a new pin past the ceiling is refused
 * and changes nothing. The receiver is asked outside the write, so a room may be given another number between the
 * two: it is asked once more after, and what moved meanwhile is put right. Each ask is waited on for `waitMs`: the
 * first refuses the change then, and the second leaves it as it was written.
 */
export async function changeOwnPinnedRooms(event: H3Event, signed: SignedIn, change: PinChange, waitMs: number = NUMBERS_WAIT_MS): Promise<number[]> {
  const numbers = await newNumbers(event, [...(await ownPinnedRooms(signed.name)), ...roomsNamed(change)], waitMs);
  const stored = await writePins(signed, numbers, change);
  let later: NewNumbers;

  try {
    later = await newNumbers(event, [...stored, ...roomsNamed(change)], waitMs);
  } catch (error) {
    // The change is kept, and the next read asks for the numbers again.
    console.warn(`the pinned rooms of ${signed.name} were kept without asking again which rooms moved: ${String(error)}`);

    return renumbered(stored, numbers.now);
  }

  // A room the change names was written under a number it has no longer, so the change is made again.
  const renamed = roomsNamed(change).some((room) => numberNow(room, numbers.now) !== numberNow(room, later.now));
  const settled = stored.some((room) => later.now.has(room) && !later.untold.has(numberNow(room, later.now)));

  return renumbered(renamed || settled ? await writePins(signed, later, renamed ? change : null) : stored, later.now);
}

/**
 * The account's order as it stands now, changed where a change is given, in one commit, answering it as it is stored.
 * The row is inserted before it is locked, so the write waits for a move of the whole table (`POST /room-moves`)
 * before it holds a row that move needs.
 */
async function writePins(signed: SignedIn, numbers: NewNumbers, change: PinChange | null): Promise<number[]> {
  const sql = useWebSql();
  const now = Date.now();

  return await sql.transaction(async () => {
    await sql.run("INSERT INTO web_pinned_rooms (user_name, user_id, rooms, updated_at) VALUES ($1, $2, '[]', $3) ON CONFLICT (user_name) DO NOTHING", signed.name, signed.id, now);

    const before = storedRooms(await sql.get("SELECT rooms FROM web_pinned_rooms WHERE user_name = $1 FOR UPDATE", signed.name));
    const standing = renumbered(before, numbers.now);
    const rooms = change === null ? standing : changedPins(standing, changeRenumbered(change, numbers.now));

    if (rooms === null) throw fail(413, wording("room.error.pinned_order_too_long", { count: PINNED_ROOMS_MOST }));

    const stored = rooms.flatMap((room) => storedAs(room, before, numbers));

    await sql.run("UPDATE web_pinned_rooms SET user_id = $2, rooms = $3, updated_at = $4 WHERE user_name = $1", signed.name, signed.id, JSON.stringify(stored), now);

    return stored;
  });
}

/** The numbers a room is stored under: the one it has now, or, until the account service is told of its move, every
 * number it was already stored under, and its old one where it was stored under none. */
function storedAs(room: number, before: readonly number[], { now, untold }: NewNumbers): number[] {
  const old = untold.get(room);

  if (old === undefined) return [room];

  const kept = before.filter((one) => numberNow(one, now) === room);

  return kept.length === 0 ? [old] : kept;
}

function storedRooms(row: unknown): number[] {
  if (row === null) return [];

  try {
    return readPinnedRooms(JSON.parse((row as { rooms: string }).rooms));
  } catch {
    return [];
  }
}

/** The rooms' new numbers as `numbersFound` finds them, or a refusal once `waitMs` has passed, whatever call is still
 * unanswered. */
async function newNumbers(event: H3Event, rooms: readonly number[], waitMs: number): Promise<NewNumbers> {
  const signal = AbortSignal.timeout(waitMs);
  const passed = new Promise<never>((_, reject) => {
    signal.addEventListener("abort", () => reject(fail(503, wording(CONTROL_UNREACHABLE))), { once: true });
  });

  return await Promise.race([passed, numbersFound(event, rooms, signal)]);
}

/**
 * The rooms among these given another number, each with the number it has now, and those named by a new number the
 * account service has yet to be told of. The receiver judges where a number leads, one moved twice and one registered
 * again among them. A room whose new number the reader does not read is left out and keeps its old one until
 * `POST /room-moves` moves every row. A receiver that lists no moves has moved none.
 */
async function numbersFound(event: H3Event, rooms: readonly number[], signal: AbortSignal): Promise<NewNumbers> {
  if (rooms.length === 0) return { now: new Map(), untold: new Map() };

  const named = new Set(rooms);
  const listed = await foundOr(receiverRoute<{ items: RoomMove[] }>("/room-moves", { signal }), { items: [] });
  const standing = listed.items.filter((move) => move.movedAt !== null && move.undoneAt === null);
  const reached = reachedFrom(named, standing);
  const asked = standing.filter((move) => named.has(move.fromRoomId) || (isUntold(move) && reached.has(move.toRoomId)));

  const led = await Promise.all(asked.map(async (move) => ({ move, to: (await roomMovedTo(move.fromRoomId, null, signal))?.chatId })));
  const found = led.flatMap(({ move, to }) => (to === undefined ? [] : [{ move, to }]));

  if (found.length === 0) return { now: new Map(), untold: new Map() };

  // The rooms kept of the reader's linked identities may be the ones read before the move.
  forgetLinkedRooms();

  // A room removed since its move stands nowhere, which its reader is refused as not found.
  const read = await Promise.all(found.map(async (one) => ((await foundOr(readsRoom(event, one.to), false)) ? [one] : [])));
  const moved = read.flat();

  return {
    now: new Map(moved.map(({ move, to }) => [move.fromRoomId, to])),
    // Of several moves untold on the way to one number, the first told is the one the account service hears first.
    untold: new Map(moved.filter(({ move }) => isUntold(move)).map(({ move, to }): [number, number] => [to, move.fromRoomId]).toReversed())
  };
}

/** Whether the account service has yet to be told of a move, which a move that does not say is taken to be. */
function isUntold(move: RoomMove): boolean {
  return move.owed?.includes(ACCOUNT_SERVICE) ?? true;
}

/** The rooms, and every number the moves lead them through. */
function reachedFrom(rooms: Iterable<number>, moves: readonly RoomMove[]): ReadonlySet<number> {
  const next = new Map(moves.map((move) => [move.fromRoomId, move.toRoomId]));
  const reached = new Set(rooms);

  // A number added while the set is walked is walked in its turn.
  for (const room of reached) {
    const to = next.get(room);

    if (to !== undefined) reached.add(to);
  }

  return reached;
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

/** The number a room has now. */
function numberNow(room: number, now: NewNumbers["now"]): number {
  return now.get(room) ?? room;
}

/** The rooms under their new numbers, the earlier place standing where two of them are now one room. */
function renumbered(rooms: readonly number[], now: NewNumbers["now"]): number[] {
  return [...new Set(rooms.map((room) => numberNow(room, now)))];
}

/** The rooms a change names. */
function roomsNamed(change: PinChange): number[] {
  return change.pinned && typeof change.before === "number" ? [change.room, change.before] : [change.room];
}

function changeRenumbered(change: PinChange, now: NewNumbers["now"]): PinChange {
  const room = numberNow(change.room, now);

  if (!change.pinned || typeof change.before !== "number") return { ...change, room };

  return { ...change, room, before: numberNow(change.before, now) };
}
