import { describe, expect, test } from "bun:test";

import { figureWords, figureWritten } from "../../../apps/web/app/domain/figure-box";

// The number box of a whole-figure setting on the administration screen's providers tab (docs/web.md, 「System and
// organisation」): what the words written in it ask of the agency, and the words it shows for the figure in force.

describe("the figure box", () => {
  test("asks a figure as written, thousands marks and spaces left out, for the agency to take or refuse", () => {
    expect(figureWritten("90")).toEqual({ readable: true, figure: 90 });
    expect(figureWritten(" 1,440 ")).toEqual({ readable: true, figure: 1440 });
    expect(figureWritten("0")).toEqual({ readable: true, figure: 0 });
    expect(figureWritten("-5")).toEqual({ readable: true, figure: -5 });
    expect(figureWritten("1.5")).toEqual({ readable: true, figure: 1.5 });
  });

  test("asks the agency's default once emptied, and nothing for words that are no figure", () => {
    expect(figureWritten("")).toEqual({ readable: true, figure: null });
    expect(figureWritten("  ")).toEqual({ readable: true, figure: null });
    expect(figureWritten("an hour")).toEqual({ readable: false });
  });

  test("shows the figure in force with thousands marks, and nothing where the agency answers none", () => {
    expect(figureWords(60)).toBe("60");
    expect(figureWords(1440)).toBe("1,440");
    expect(figureWords(null)).toBe("");
  });
});
