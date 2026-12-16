import { describe, expect, test } from "bun:test";

import { chipLook } from "../../../apps/web/app/domain/chips";

// What a chip wears. The rule it is held to is that a pointer is always answered: a chip that meets
// a hover or a press with the colour it already stands in says nothing, and an open chip is the one
// that most easily does it, since its resting colour is the closed chip's hover.

// The background and the text colour a state settles on for rest, hover and press.
function steps(open: boolean): { background: string[]; text: string[] } {
  const classes = chipLook(open).split(" ");
  const pick = (prefix: string, stem: string): string =>
    classes.find((one) => one.startsWith(`${prefix}${stem}`))?.slice(prefix.length) ?? `${stem}none`;

  return {
    background: [pick("", "bg-") === "bgnone" ? "bg-default" : pick("", "bg-"), pick("hover:", "bg-"), pick("active:", "bg-")],
    text: [pick("", "text-"), pick("hover:", "text-"), pick("active:", "text-")]
  };
}

describe("the chip on a work line", () => {
  test("answers a pointer in both states, resting, hovered and pressed", () => {
    for (const open of [false, true]) {
      const walked = steps(open);

      expect(new Set(walked.background).size).toBe(3);
      expect(walked.background).not.toContain("bgnone");
      expect(walked.text).not.toContain("textnone");
    }
  });

  test("an open chip's hover is not the colour it already wears", () => {
    const [resting, hovered] = steps(true).background;

    expect(hovered).not.toBe(resting);
  });

  test("open and closed are told apart while resting", () => {
    expect(steps(true).background[0]).not.toBe(steps(false).background[0]);
    expect(steps(true).text[0]).not.toBe(steps(false).text[0]);
  });
});
