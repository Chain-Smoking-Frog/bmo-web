import { describe, expect, test } from "bun:test";

import { audioChoiceOf, keptAudioChoice, thresholdsOf } from "../../../apps/web/app/domain/audio-devices";

// This browser's audio choice and the detector's thresholds (docs/web.md, 「Live talk」).

const unchosen = { input: null, output: null, sensitivity: 50 };

describe("the kept choice", () => {
  test("a rightly kept choice is read back", () => {
    const kept = { input: "mic-a", output: "speaker-a", sensitivity: 80 };

    expect(audioChoiceOf(JSON.stringify(kept))).toEqual(kept);
  });

  test("nothing kept, a broken value and a browser without storage are the default", () => {
    for (const raw of [null, "", "{", "null", "7", '"mic-a"']) expect(audioChoiceOf(raw)).toEqual(unchosen);

    expect(keptAudioChoice()).toEqual(unchosen);
  });

  test("a part that is wrong or out of range falls to its default alone", () => {
    expect(audioChoiceOf('{"input":3,"output":"","sensitivity":101}')).toEqual(unchosen);
    expect(audioChoiceOf('{"input":"mic-a","sensitivity":-1}')).toEqual({ ...unchosen, input: "mic-a" });
    expect(audioChoiceOf('{"sensitivity":"80"}')).toEqual(unchosen);
  });
});

describe("the thresholds", () => {
  test("the middle sensitivity is the detector's own values", () => {
    expect(thresholdsOf(50)).toEqual({ begin: 0.5, speaking: 0.85, end: 0.35 });
  });

  test("every sensitivity keeps end below begin below speaking, within 0 and 1", () => {
    for (let sensitivity = 0; sensitivity <= 100; sensitivity++) {
      const { begin, speaking, end } = thresholdsOf(sensitivity);

      expect(end).toBeGreaterThan(0);
      expect(begin).toBeGreaterThan(end);
      expect(speaking).toBeGreaterThan(begin);
      expect(speaking).toBeLessThan(1);
    }
  });

  test("a higher sensitivity begins a voice sooner", () => {
    for (let sensitivity = 1; sensitivity <= 100; sensitivity++) {
      expect(thresholdsOf(sensitivity).begin).toBeLessThan(thresholdsOf(sensitivity - 1).begin);
    }
  });
});
