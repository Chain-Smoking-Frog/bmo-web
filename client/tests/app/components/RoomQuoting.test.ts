import { describe, expect, test } from "bun:test";

// The quote box hands the keyboard back to the room's input once a passage is added, read from the files that ship
// (docs/web.md, the room screen's quoting of passages).

const source = await Bun.file(new URL("../../../apps/web/app/components/RoomQuoting.vue", import.meta.url)).text();
const room = await Bun.file(new URL("../../../apps/web/app/pages/rooms/[chatId].vue", import.meta.url)).text();

const body = (text: string, name: string): string => {
  const start = text.indexOf(`function ${name}(`);

  expect(start).toBeGreaterThan(-1);

  return text.slice(start, text.indexOf("\n}\n", start));
};

describe("adding a quoted passage", () => {
  test("tells the screen, after the box closes, and only when a passage is added", () => {
    const add = body(source, "addToMessage");

    expect(add.indexOf('emit("added")')).toBeGreaterThan(add.indexOf("close()"));
    expect(body(source, "sendNow")).not.toContain('emit("added")');
    expect(body(source, "saveNote")).not.toContain('emit("added")');
  });

  test("focuses the room's input, except on a touch screen", () => {
    expect(room).toContain('@added="quoteAdded"');

    const added = body(room, "quoteAdded");

    expect(added).toContain("!touch.value");
    expect(added).toContain("composer.value?.focus()");
  });
});
