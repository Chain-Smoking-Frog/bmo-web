// Which rooms the reader stands above the rest of the sidebar's room list, and in what order
// (docs/web.md, 「Sidebar」). The order is the reader's own and the console keeps it, a room number
// to a place, so a room renamed keeps its place and a number the room list no longer holds is
// passed over. It is a different thing from the pinned order the receiver keeps for the whole
// deployment, which the room screen's own pin writes and which no reader orders for themselves.

// How many rooms one reader may stand above the rest. A sidebar holds a few; the ceiling is here so
// a written order cannot grow without bound.
export const PINNED_ROOMS_MOST = 200;

/** The room numbers of a written order, in the order they were given, each a whole number and named once. */
export function readPinnedRooms(value: unknown): number[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return [...new Set(value.filter((one): one is number => Number.isSafeInteger(one)))].slice(0, PINNED_ROOMS_MOST);
}

/** The room a sidebar entry's address names, or null where the address names no room. */
export function roomOfAddress(address: unknown): number | null {
  if (typeof address !== "string") {
    return null;
  }

  // A room's number is signed: the deployment's own rooms stand under negative numbers.
  const found = /^\/rooms\/(-?\d+)$/.exec(address);

  return found === null ? null : Number(found[1]);
}

/**
 * The room list cut into its two runs: the rooms the reader pinned, in the reader's own order, and
 * every other room in the order it already stood in. A pinned number the list does not hold stands
 * for nothing, and no room stands in both runs.
 */
export function pinnedRuns(rooms: readonly number[], pinned: readonly number[]): { pinned: number[]; rest: number[] } {
  const held = new Set(rooms);
  const first = pinned.filter((room) => held.has(room));
  const standing = new Set(first);

  return { pinned: first, rest: rooms.filter((room) => !standing.has(room)) };
}

/**
 * The places a carry may land on, in the order they stand: each room of the pinned run, then each
 * room of the rest, with the line that says a run is empty standing in that run's place and holding
 * no room. A run with no room is one place wide, so a room can always be carried into it.
 */
export function carriedPlaces(pinned: readonly number[], rest: readonly number[]): (number | null)[] {
  return [...(pinned.length === 0 ? [null] : pinned), ...(rest.length === 0 ? [null] : rest)];
}

/**
 * One row of the sidebar's room list: the pinned run's heading, a room in one run or the other, or
 * the line that says a run holds no room. A row that holds a place holds the place `carriedPlaces`
 * gives it, and `parts` is the row that draws the hairline parting the two runs.
 */
export type RoomRun =
  | { kind: "head" }
  | { kind: "none"; run: "pinned" | "rest"; place: number; parts: boolean; closes: boolean }
  | { kind: "room"; room: number; place: number; pinned: boolean; parts: boolean; closes: boolean };

/**
 * The rows the two runs stand as, in the order they stand (docs/web.md, 「Sidebar」).
 *
 * The heading stands whenever the sidebar is open, so the first pin has a place to land; folded to
 * pictures there is no carry, so it stands only where the reader has pinned something. Neither it nor
 * a line that says a run is empty stands before the reader's own order has answered, since an empty
 * run shown first would say they pinned nothing and then take it back.
 *
 * The line that parts the runs is drawn by the first row of the rest, and only where a row of the
 * pinned run stands above it; that row of the pinned run `closes` the run, keeping the room above the
 * line inside its own box. Neither is a row of its own or holds a place, so the places a carry lands
 * on are `carriedPlaces`' own whether the line is drawn or not.
 */
export function roomRuns(
  pinned: readonly number[],
  rest: readonly number[],
  state: { collapsed: boolean; reading: boolean }
): RoomRun[] {
  const open = !state.collapsed && !state.reading;
  const rows: RoomRun[] = [];

  if (!state.reading && (pinned.length > 0 || !state.collapsed)) rows.push({ kind: "head" });

  pinned.forEach((room, at) => rows.push({ kind: "room", room, place: at, pinned: true, parts: false, closes: false }));

  if (open && pinned.length === 0) rows.push({ kind: "none", run: "pinned", place: 0, parts: false, closes: false });

  // Whether the pinned run stands a row above the rest, which is what the line parts the rest from.
  const parts = rows.some((row) => row.kind !== "head");
  // Where the rest's places begin. An empty pinned run is one place wide, the line that says it is empty.
  const restFrom = Math.max(pinned.length, 1);

  rest.forEach((room, at) => rows.push({ kind: "room", room, place: at + restFrom, pinned: false, parts: parts && at === 0, closes: false }));

  if (open && rest.length === 0) rows.push({ kind: "none", run: "rest", place: restFrom, parts, closes: false });

  // The row just above the line is the last of the pinned run, never the heading, since the line stands only
  // under a row of that run.
  const cut = rows.findIndex((row) => row.kind !== "head" && row.parts);
  const above = rows[cut - 1];

  if (cut > 0 && above !== undefined && above.kind !== "head") above.closes = true;

  return rows;
}

/**
 * The reader's own order as a carry lands it, or null where the carry changes nothing.
 *
 * The sidebar's rooms are one list cut in two: the pinned run first, then the rest. A row carried
 * from the rest into the pinned run is pinned where it lands, one carried out of the run into the
 * rest is let go, and one carried within the run is reordered. The rest is not an order the reader
 * keeps, so a row carried from one place of the rest to another changes nothing. A run holding no
 * room stands as the one line that says so, which is a place to land on and no room to carry.
 */
export function carriedPins(pinned: readonly number[], rest: readonly number[], from: number, to: number): number[] | null {
  // The places a carry may land on, and where the pinned run ends among them.
  const places = carriedPlaces(pinned, rest);
  const boundary = pinned.length === 0 ? 1 : pinned.length;

  if (from === to || from < 0 || to < 0 || from >= places.length || to >= places.length || places[from] === null) {
    return null;
  }

  const moved = [...places];
  const [carried] = moved.splice(from, 1);

  moved.splice(to, 0, carried!);

  const ended = from < boundary ? (to < boundary ? boundary : boundary - 1) : to < boundary ? boundary + 1 : boundary;
  const order = moved.slice(0, ended).filter((room): room is number => room !== null);

  if (order.length === pinned.length && order.every((room, at) => room === pinned[at])) {
    return null;
  }

  return order.slice(0, PINNED_ROOMS_MOST);
}
