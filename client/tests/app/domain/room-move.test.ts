import { describe, expect, test } from "bun:test";

import { carriedBox, carryBox, movedRoom } from "../../../apps/web/app/domain/room-move";

// A room given another number, as a tab hears it and as one screen hands its box to the next (docs/web.md, 「A room given
// another number」).

describe("a room given another number", () => {
  test("moves its screen only where the move was made after the tab opened", () => {
    const move = { id: 7, at: 1_000, type: "room-moved", chatId: -100, messageId: null } as const;

    expect(movedRoom(move, 1_000)).toBe(-100);
    expect(movedRoom(move, 1_001)).toBeNull();
    expect(movedRoom({ ...move, type: "room-removed" }, 1_000)).toBeNull();
  });

  test("hands what its box held to the new number's screen, once", () => {
    const box = { tray: { files: [], handed: [{ name: "a", kind: "password" }] }, reply: null };

    carryBox(-200, box);

    expect(carriedBox(-100)).toBeNull();
    expect(carriedBox(-200)).toEqual(box);
    expect(carriedBox(-200)).toBeNull();
  });
});
