import { describe, expect, test } from "bun:test";

// What a round at work says of itself while it thinks stands at the room's conversation foot in Nuxt UI's own
// reasoning block, as no message (docs/web.md, 「What it is doing right now」). What the block draws, where the
// screen places it and what it never wears are read off the files that ship.

const source = await Bun.file(new URL("../../../apps/web/app/components/RoomReasoning.vue", import.meta.url)).text();
const room = await Bun.file(new URL("../../../apps/web/app/pages/rooms/[chatId].vue", import.meta.url)).text();
const message = await Bun.file(new URL("../../../apps/web/app/components/RoomMessage.vue", import.meta.url)).text();

describe("the room's reasoning block", () => {
  test("is Nuxt UI's reasoning block streaming the round's lines joined by their newlines", () => {
    expect(source).toContain("<UChatReasoning");
    expect(source).toMatch(/<UChatReasoning[^>]*\n\s+streaming\b/s);
    expect(source).toContain(`:text="props.lines.join('\\n')"`);
    expect(source).toContain("lines: readonly string[];");
  });

  test("keeps its words at the room's width instead of a scroll of its own", () => {
    expect(source).toContain("max-h-none overflow-visible whitespace-pre-wrap break-keep wrap-anywhere");
  });

  test("stands as a block of its own, keeping only the photo's room for the message column's line", () => {
    expect(source).toContain("data-reasoning");
    expect(source).toContain('<span class="size-(--chat-face) shrink-0" aria-hidden="true" />');
    expect(source).toContain("gap-(--chat-face-gap)");
  });

  test("wears nothing of a message", () => {
    for (const mark of ["RoomMessage", "data-message", "data-bubble", "UAvatar", "RoomMetaLine", "data-meta", "Menu"]) {
      expect(source).not.toContain(mark);
    }
  });
});

describe("the room screen's reasoning blocks", () => {
  test("reads the rounds at work alone, one block to a round saying something", () => {
    expect(room).toContain("const { runs, running, outcome } = useRoomRun(chatId, {");
    expect(room).toContain("running.value.map((run) => ({ key: runFeedKey(run), lines: thinkingSaid(run.progress) })).filter((entry) => entry.lines.length > 0)");
    expect(room).toContain("  runFeedKey,\n");
    expect(room).toContain("import { outcomeLine, thinkingSaid } from \"~/domain/working\";");
  });

  test("stands the blocks at the conversation's foot, under the day's rows and above the passing word", () => {
    const days = room.indexOf('<template v-for="entry in dayRuns"');
    const blocks = room.indexOf("<RoomReasoning");
    const newer = room.indexOf('v-if="roomFeed.loadingNewer.value"');
    const passing = room.indexOf("data-passing");

    expect(days).toBeGreaterThan(-1);
    expect(blocks).toBeGreaterThan(days);
    expect(blocks).toBeLessThan(newer);
    expect(blocks).toBeLessThan(passing);
    expect(room).toMatch(/<MovingList v-if="reasoningRuns\.length > 0"[^>]*>\s*<RoomReasoning v-for="entry in reasoningRuns" :key="entry\.key" :lines="entry\.lines" \/>/s);
  });

  test("stands no block where no round at work has anything to say", () => {
    expect(room).toMatch(/<MovingList v-if="reasoningRuns\.length > 0"/);
  });

  test("leaves the message row itself untouched", () => {
    expect(message).not.toContain("RoomReasoning");
    expect(message).not.toContain("UChatReasoning");
  });
});
