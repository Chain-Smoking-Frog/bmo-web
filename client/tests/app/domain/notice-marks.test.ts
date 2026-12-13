import { describe, expect, test } from "bun:test";

import { markedFirst, readMarks, withMark } from "../../../apps/web/app/domain/notice-marks";

describe("the important marks", () => {
  test("put a key on once and take it off, the others left as they are", () => {
    expect(withMark(["q:4"], "c:8", true)).toEqual(["q:4", "c:8"]);
    expect(withMark(["q:4", "c:8"], "c:8", true)).toEqual(["q:4", "c:8"]);
    expect(withMark(["q:4", "c:8"], "q:4", false)).toEqual(["c:8"]);
  });

  test("stand their rows first, each half in the order it came", () => {
    expect(markedFirst([1, 2, 3, 4], (row) => row % 2 === 0)).toEqual([2, 4, 1, 3]);
  });
});

describe("reading what the server kept", () => {
  test("keeps strings once each and nothing else, and a wrong shape is none", () => {
    expect(readMarks({ important: ["q:1", "q:1", 3, "", "c:2"] })).toEqual(["q:1", "c:2"]);
    expect(readMarks(null)).toEqual([]);
    expect(readMarks({ read: ["q:1"] })).toEqual([]);
  });
});
