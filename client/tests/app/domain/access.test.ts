import { describe, expect, test } from "bun:test";

import { roomMayWrite } from "../../../apps/web/app/domain/access";

import type { SectionAccessMap } from "../../../apps/web/shared/sections";

// Whether the room screen writes for a reader (docs/web.md, 「Access」): a member's box to write in and the
// acts on a message follow the rooms section's write, the administrator always holds them, and a permission
// not yet read grants nothing.

const sections = (rooms: { read: boolean; write: boolean }): SectionAccessMap => ({ rooms });

describe("the room screen's write", () => {
  test("is permitted to a member whose rooms section writes", () => {
    const cases: [Parameters<typeof roomMayWrite>, boolean][] = [
      [[sections({ read: true, write: true }), false, true], true],
      [[sections({ read: true, write: false }), false, true], false],
      [[{}, false, true], false],
      [[{}, true, false], true],
      [[sections({ read: false, write: false }), true, true], true],
      [[sections({ read: true, write: true }), false, false], false]
    ];

    for (const [input, permitted] of cases) expect(roomMayWrite(...input)).toBe(permitted);
  });
});
