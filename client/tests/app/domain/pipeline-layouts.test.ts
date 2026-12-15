import { describe, expect, test } from "bun:test";

import { layoutOf, readLayouts, withLayout, withoutLayout } from "../../../apps/web/app/domain/pipeline-layouts";

// Where a person put the nodes of each pipeline, as the account's tab state keeps them (docs/web.md, 「Pipeline screen」).

describe("reading the kept layouts", () => {
  test("keeps a pipeline's nodes by their finite places and nothing else", () => {
    const kept = readLayouts({
      "pipeline-a": { one: { x: 1, y: 2 }, two: { x: "3", y: 4 }, three: { x: 5 }, four: null, five: { x: Infinity, y: 1 }, six: { x: 7, y: 8, z: 9 } },
      "pipeline-b": [],
      "pipeline-c": "no"
    });

    expect(kept).toEqual({ "pipeline-a": { one: { x: 1, y: 2 }, six: { x: 7, y: 8 } } });
  });

  test("reads nothing kept, a list or a string as none", () => {
    expect(readLayouts(null)).toEqual({});
    expect(readLayouts(undefined)).toEqual({});
    expect(readLayouts([{ x: 1, y: 1 }])).toEqual({});
    expect(readLayouts("layout")).toEqual({});
  });
});

describe("merging a pipeline's places", () => {
  const kept = { "pipeline-a": { one: { x: 1, y: 2 }, two: { x: 3, y: 4 } }, "pipeline-b": { one: { x: 9, y: 9 } } };

  test("replaces that pipeline's entry whole, so a node taken out leaves no place behind, and leaves the others", () => {
    const merged = withLayout(kept, "pipeline-a", { one: { x: 5, y: 6 }, three: { x: 7, y: 8 } });

    expect(merged["pipeline-a"]).toEqual({ one: { x: 5, y: 6 }, three: { x: 7, y: 8 } });
    expect(merged["pipeline-b"]).toEqual(kept["pipeline-b"]);
    expect(kept["pipeline-a"].two).toEqual({ x: 3, y: 4 });
  });

  test("adds a pipeline, as a clone does under its new name, and takes one out", () => {
    const cloned = withLayout(kept, "pipeline-c", layoutOf(kept, "pipeline-a"));

    expect(cloned["pipeline-c"]).toEqual(kept["pipeline-a"]);
    expect(cloned["pipeline-c"]).not.toBe(kept["pipeline-a"]);
    expect(Object.keys(withoutLayout(cloned, "pipeline-a"))).toEqual(["pipeline-b", "pipeline-c"]);
  });

  test("answers no places for a pipeline kept none for, a name of Object's own among them", () => {
    expect(layoutOf(kept, "pipeline-z")).toEqual({});
    expect(layoutOf(kept, "constructor")).toEqual({});
    expect(layoutOf(kept, "pipeline-b")).toEqual({ one: { x: 9, y: 9 } });
  });
});
