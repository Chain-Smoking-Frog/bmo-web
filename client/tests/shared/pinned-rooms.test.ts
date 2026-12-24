import { describe, expect, test } from "bun:test";

import { carriedChange, carriedPins, carriedPlaces, changedPins, pinnedRuns, PINNED_ROOMS_MOST, readPinnedRooms, roomOfAddress, roomRuns } from "../../apps/web/shared/pinned-rooms";

import type { PinChange } from "../../apps/web/shared/pinned-rooms";

// The room list cut into the rooms a reader pinned and the rest, and what a row carried within that one list means
// (docs/web.md, 「Sidebar」).

describe("a reader's own pinned rooms", () => {
  test("stand first in the reader's order, a number the list no longer holds passed over", () => {
    expect(pinnedRuns([11, 12, 13, 14], [14, 99, 12])).toEqual({ pinned: [14, 12], rest: [11, 13] });
    expect(pinnedRuns([11, 12], [])).toEqual({ pinned: [], rest: [11, 12] });
  });

  test("are read as whole room numbers, each once where it was first named, however many stand", () => {
    expect(readPinnedRooms([21, -22, 21, "23", 2.5, null])).toEqual([21, -22]);
    expect(readPinnedRooms({ 21: true })).toEqual([]);
    expect(readPinnedRooms(Array.from({ length: PINNED_ROOMS_MOST + 1 }, (_, at) => at))).toHaveLength(PINNED_ROOMS_MOST + 1);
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

describe("one change of the pinned rooms", () => {
  // The room list holds 11 and 12 alone; 90 and 91 are pinned rooms the reader's list does not show.
  const list = [90, 11, 91, 12];
  const cases: [string, PinChange, number[]][] = [
    ["pins a room at the end where no place is named", { room: 13, pinned: true }, [90, 11, 91, 12, 13]],
    ["leaves a room already pinned where it stands when no place is named", { room: 11, pinned: true }, [90, 11, 91, 12]],
    ["puts a room at the end", { room: 11, pinned: true, before: null }, [90, 91, 12, 11]],
    ["puts a new room in front of the one named", { room: 13, pinned: true, before: 12 }, [90, 11, 91, 13, 12]],
    ["moves a pinned room in front of the one named", { room: 12, pinned: true, before: 11 }, [90, 12, 11, 91]],
    ["puts a room at the end where the one named is not pinned", { room: 11, pinned: true, before: 77 }, [90, 91, 12, 11]],
    ["leaves a pinned room named in front of itself where it stands", { room: 11, pinned: true, before: 11 }, [90, 11, 91, 12]],
    ["lets a room go", { room: 11, pinned: false }, [90, 91, 12]],
    ["lets go of nothing where the room is not pinned", { room: 13, pinned: false }, [90, 11, 91, 12]]
  ];

  test.each(cases)("%s, every other room kept in its order", (_, change, order) => {
    expect(changedPins(list, change)).toEqual(order);
  });

  test("is none where a new room passes the ceiling, a full list still moving and letting go", () => {
    const full = Array.from({ length: PINNED_ROOMS_MOST }, (_, at) => at);

    expect(changedPins(full.slice(1), { room: 900, pinned: true })).toHaveLength(PINNED_ROOMS_MOST);
    expect(changedPins(full, { room: 900, pinned: true })).toBeNull();
    expect(changedPins(full, { room: 5, pinned: true, before: 0 })?.slice(0, 2)).toEqual([5, 0]);
    expect(changedPins(full, { room: 5, pinned: false })).toHaveLength(PINNED_ROOMS_MOST - 1);
  });
});

describe("the change a carry makes", () => {
  const cases: [string, number[], number[], number, number, PinChange | null][] = [
    ["from the rest into the pinned is in front of the row it lands above", [11, 12], [13, 14], 3, 1, { room: 14, pinned: true, before: 12 }],
    ["down within the pinned is in front of the next row", [11, 12, 13], [14], 0, 1, { room: 11, pinned: true, before: 13 }],
    ["up within the pinned is in front of the row it lands above", [11, 12, 13], [14], 2, 0, { room: 13, pinned: true, before: 11 }],
    ["to the last of the pinned is at the end", [11, 12, 13], [14], 0, 2, { room: 11, pinned: true, before: null }],
    ["onto the empty pinned run is the first pin", [], [13, 14], 2, 0, { room: 14, pinned: true, before: null }],
    ["out of the pinned lets the room go", [11, 12], [13], 0, 2, { room: 11, pinned: false }],
    ["onto the empty rest lets the room go", [11, 12], [], 0, 2, { room: 11, pinned: false }],
    ["within the rest is none", [11], [13, 14], 1, 2, null],
    ["to its own place is none", [11, 12], [13], 1, 1, null],
    ["to a place outside the list is none", [11], [13], 0, 2, null],
    ["from a place outside the list is none", [11], [13], 2, 0, null],
    ["from the line that says a run is empty is none", [], [13, 14], 0, 1, null]
  ];

  test.each(cases)("%s", (_, pinned, rest, from, to, change) => {
    expect(carriedChange(pinned, rest, from, to)).toEqual(change);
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
