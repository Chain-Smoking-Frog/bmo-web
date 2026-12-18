import { describe, expect, test } from "bun:test";

import { steppedHit } from "../../../apps/web/app/domain/room-find";

// Finding a phrase in a room (docs/web.md, the room screen's find): the room's hits are the receiver's, the step among
// them is the console's.

describe("a step among the hits", () => {
  test("starts at the newest, goes up to older and down to newer, and holds at the ends", () => {
    expect(steppedHit(3, null, -1)).toBe(2);
    expect(steppedHit(3, 2, -1)).toBe(1);
    expect(steppedHit(3, 0, -1)).toBe(0);
    expect(steppedHit(3, 1, 1)).toBe(2);
    expect(steppedHit(3, 2, 1)).toBe(2);
    expect(steppedHit(0, null, -1)).toBeNull();
  });
});
