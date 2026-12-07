import { describe, expect, test } from "bun:test";

import { columnWidths, fittedWidths, foldedColumns } from "../../../apps/web/app/domain/settings-columns";

// How a settings table lays its columns out (docs/web.md, 「Agent management screen」): as a spreadsheet does, every
// column at its own content's width up to its ceiling, no column taking the room left over.

describe("the widths a settings table lays its columns out at", () => {
  test("stand every column, the title's among them, at its content's width", () => {
    expect(columnWidths([{ id: "role", content: 136 }, { id: "order", content: 204 }, { id: "actions", content: 36 }])).toEqual({ role: 136, order: 204, actions: 36 });
  });

  test("hold a column whose cells vary in length to its ceiling", () => {
    expect(columnWidths([{ id: "name", content: 172 }, { id: "text", content: 3320, ceiling: 592 }, { id: "rooms", content: 200, ceiling: 288 }])).toEqual({ name: 172, text: 592, rooms: 200 });
  });

  test("take a part of a pixel as a whole one", () => {
    expect(columnWidths([{ id: "size", content: 55.2 }])).toEqual({ size: 56 });
  });
});

describe("a settings table fitting its box", () => {
  const widths = { agent: 140, role: 90, state: 320, road: 200, actions: 72 };
  const folds = [{ id: "agent" }, { id: "role", fold: 2 }, { id: "state" }, { id: "road", fold: 1 }, { id: "actions" }];

  test("leaves out the columns that fold, the lowest first, until the rest fit", () => {
    expect(foldedColumns(widths, folds, 640)).toEqual(["road"]);
    expect(foldedColumns(widths, folds, 900)).toEqual([]);
  });

  test("narrows the widest column that may narrow where what stays is still wider than the box", () => {
    expect(fittedWidths(widths, ["road", "role"], ["state", "road"], 328)).toEqual({ ...widths, state: 116 });
  });

  test("narrows no column below the narrowest it stands at", () => {
    expect(fittedWidths(widths, ["road", "role"], ["state"], 200).state).toBe(96);
  });
});
