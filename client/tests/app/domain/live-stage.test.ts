import { describe, expect, test } from "bun:test";

import { STAGE_BINS, stageBars } from "../../../apps/web/app/domain/live-stage";

// The bars of a live talk's stage.
const spectrum = Uint8Array.from({ length: STAGE_BINS }, (_, at) => (at === 0 ? 255 : 0));

describe("a live talk's stage", () => {
  test("follows the sound heard, mirrored about the middle", () => {
    const bars = stageBars("speaking", spectrum, 0, false);

    expect(bars).toHaveLength(STAGE_BINS * 2);
    expect(bars).toEqual(bars.toReversed());
    expect([bars[STAGE_BINS], bars.at(-1)]).toEqual([1, 0]);
  });

  test("breathes while it thinks, whatever is heard", () => {
    expect(stageBars("thinking", spectrum, 0, false)).not.toEqual(stageBars("thinking", spectrum, 450, false));
  });

  test("stands still where less movement is asked for", () => {
    expect(stageBars("speaking", spectrum, 0, true)).toEqual(stageBars("thinking", null, 450, true));
  });
});
