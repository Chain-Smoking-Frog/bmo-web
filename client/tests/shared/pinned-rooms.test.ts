import { describe, expect, test } from "bun:test";

import { carriedPins, carriedPlaces, pinnedRuns, PINNED_ROOMS_MOST, readPinnedRooms, roomOfAddress, roomRuns } from "../../apps/web/shared/pinned-rooms";

// The room list cut into the rooms a reader pinned and the rest, and what a row carried within that one list means
// (docs/web.md, 「Sidebar」).

describe("a reader's own pinned rooms", () => {
  test("stand first in the reader's order, a number the list no longer holds passed over", () => {
    expect(pinnedRuns([11, 12, 13, 14], [14, 99, 12])).toEqual({ pinned: [14, 12], rest: [11, 13] });
    expect(pinnedRuns([11, 12], [])).toEqual({ pinned: [], rest: [11, 12] });
  });

  test("are read as whole room numbers, each once where it was first named, up to the ceiling", () => {
    expect(readPinnedRooms([21, -22, 21, "23", 2.5, null])).toEqual([21, -22]);
    expect(readPinnedRooms({ 21: true })).toEqual([]);
    expect(readPinnedRooms(Array.from({ length: PINNED_ROOMS_MOST + 1 }, (_, at) => at))).toHaveLength(PINNED_ROOMS_MOST);
  });

  test("are told from the other sidebar entries by the room's own address", () => {
    expect(roomOfAddress("/rooms/31")).toBe(31);
    expect(roomOfAddress("/rooms/-31")).toBe(-31);
    expect(roomOfAddress("/rooms/31/info")).toBeNull();
    expect(roomOfAddress(undefined)).toBeNull();
  });
});

describe("a row carried within the list", () => {
  const cases: [string, number[], number[], number, number, number[] | null][] = [
    ["from the rest into the pinned is pinned where it lands", [11, 12], [13, 14], 3, 1, [11, 14, 12]],
    ["within the pinned is put in its new place", [11, 12, 13], [14], 0, 2, [12, 13, 11]],
    ["out of the pinned is let go", [11, 12], [13], 0, 2, [12]],
    ["onto the empty pinned run is the first pin", [], [13, 14], 2, 0, [14]],
    ["onto the empty rest is let go, every room being pinned", [11, 12], [], 0, 2, [12]],
    ["within the rest changes nothing", [11], [13, 14], 1, 2, null],
    ["to its own place changes nothing", [11, 12], [13], 1, 1, null],
    ["from or to a place outside the list changes nothing", [11], [13], 0, 2, null],
    ["from the line that says a run is empty changes nothing", [], [13, 14], 0, 1, null]
  ];

  test.each(cases)("%s", (_, pinned, rest, from, to, order) => {
    expect(carriedPins(pinned, rest, from, to)).toEqual(order);
  });
});

describe("the rows the two runs stand as", () => {
  test("hold the places a carry lands on, whichever run is empty", () => {
    for (const [pinned, rest] of [[[], []], [[], [13]], [[11], []], [[11, 12], [13, 14]]] as [number[], number[]][]) {
      const places = roomRuns(pinned, rest, { collapsed: false, reading: false }).flatMap((row) => (row.kind === "head" ? [] : [row.place]));

      expect(places).toEqual(carriedPlaces(pinned, rest).map((_, at) => at));
    }
  });

  test("say nothing of pins while the reader's order is still being read", () => {
    expect(roomRuns([], [13], { collapsed: false, reading: true })).toEqual([{ kind: "room", room: 13, place: 1, pinned: false, parts: false, closes: false }]);
  });
});
