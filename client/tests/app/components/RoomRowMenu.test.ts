import { describe, expect, test } from "bun:test";

import { pinOffers } from "../../../apps/web/app/domain/pinned-rooms";

// The pins a room's menu offers, each writing one order alone (docs/web.md, 「A room's menu in a room list」).

const free = { everyone: false, mine: false };

describe("the pins of a room's menu", () => {
  test("are a reader's own alone where they do not manage the room", () => {
    const reader = { manages: false, ownRead: true };

    expect(pinOffers(free, reader)).toEqual([{ whose: "mine", on: true }]);
    expect(pinOffers({ everyone: false, mine: true }, reader)).toEqual([{ whose: "mine", on: false }]);
    expect(pinOffers({ everyone: true, mine: false }, reader)).toEqual([]);
    expect(pinOffers({ everyone: true, mine: true }, reader)).toEqual([{ whose: "mine", on: false }]);
  });

  test("are the one for everyone beside it for who manages the room", () => {
    const manager = { manages: true, ownRead: true };

    expect(pinOffers(free, manager)).toEqual([
      { whose: "everyone", on: true },
      { whose: "mine", on: true }
    ]);
    expect(pinOffers({ everyone: true, mine: false }, manager)).toEqual([{ whose: "everyone", on: false }]);
  });

  test("leave a reader's own out until it has been read, since a pin set then would write over it", () => {
    expect(pinOffers(free, { manages: false, ownRead: false })).toEqual([]);
  });
});
