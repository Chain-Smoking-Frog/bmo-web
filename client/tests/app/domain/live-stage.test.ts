import { describe, expect, test } from "bun:test";

import { lineName, spokenName, STAGE_BINS, stageBars } from "../../../apps/web/app/domain/live-stage";

// The bars of a live talk's stage.
const spectrum = Uint8Array.from({ length: STAGE_BINS }, (_, at) => (at === 0 ? 255 : 0));

describe("a live talk's stage", () => {
  test("follows the sound heard, mirrored about the middle", () => {
    const bars = stageBars(spectrum, false);

    expect(bars).toHaveLength(STAGE_BINS * 2);
    expect(bars).toEqual(bars.toReversed());
    expect([bars[STAGE_BINS], bars.at(-1)]).toEqual([1, 0]);
  });
});

describe("a line of a talk", () => {
  const t = (key: string, values?: Record<string, unknown>): string => (values === undefined ? key : `${key} ${Object.values(values).join(" ")}`);
  const voice = (speaker: string | null, unknown: number | null, settled: boolean) => ({ number: 1, speaker, unknown, settled });

  test("names a voice known from either side, and one claimed since it was last heard", () => {
    expect(lineName(t, "sender", voice("a", null, true))).toBe("a");
    expect(lineName(t, "sender", voice(null, 2, true), { heardSpeaker: "b" })).toBe("b");
  });

  test("is still being told apart until the voice is settled and numbered", () => {
    expect(lineName(t, "sender", voice(null, 2, false))).toBe("room.label.live_analysing");
    expect(lineName(t, "sender", voice(null, null, true))).toBe("room.label.live_analysing");
    expect(lineName(t, "sender", voice(null, 2, true))).toBe("room.label.heard_unknown 2");
  });

  test("of words still being said, with no voice told, is not the sender's", () => {
    expect(spokenName(t, "sender", undefined, undefined)).toBe("room.label.live_analysing");
    expect(spokenName(t, "sender", undefined, "10")).toBe("sender");
  });

  test("stands under its sender where nothing tells of a voice", () => {
    expect(lineName(t, "sender", undefined)).toBe("sender");
    expect(lineName(t, "sender", undefined, { heardUnknown: 3 })).toBe("room.label.heard_unknown 3");
  });
});
