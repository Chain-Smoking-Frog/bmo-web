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

  test("follows the sound heard while it thinks, mirrored about the middle", () => {
    const bars = stageBars("thinking", spectrum, 450, false);

    expect(bars).toEqual(bars.toReversed());
    expect([bars[STAGE_BINS - 1], bars[STAGE_BINS]]).toEqual([1, 1]);
  });

  test("breathes low while it thinks and nothing is heard", () => {
    const silent = new Uint8Array(STAGE_BINS);

    expect(stageBars("thinking", silent, 0, false)).not.toEqual(stageBars("thinking", silent, 450, false));
    expect(stageBars("thinking", null, 450, false)).toEqual(stageBars("thinking", silent, 450, false));
    expect(Math.max(...stageBars("thinking", null, 450, false))).toBeLessThan(0.151);
  });

  test("stands still where less movement is asked for", () => {
    expect(stageBars("speaking", spectrum, 0, true)).toEqual(stageBars("thinking", null, 450, true));
  });
});
