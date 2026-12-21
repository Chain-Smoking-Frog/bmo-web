import { describe, expect, test } from "bun:test";

import { WINDOW_NEWS } from "../../../apps/web/app/domain/room-window";


// The window is read again on each thing that may move it, its close among them: a window a conversation closes
// early is told closed once, and a screen that read only its writes would count on to the end it last read
// (docs/web.md, 「The window's time left stands in the top bar」).
describe("what moves the window", () => {
  test("is a message filed or queued, a round beginning or ending, and the window written or closed", () => {
    for (const type of ["message", "queued", "run-started", "sent", "skipped", "window", "window-closed"] as const) {
      expect({ type, read: WINDOW_NEWS.includes(type) }).toEqual({ type, read: true });
    }
  });
});
