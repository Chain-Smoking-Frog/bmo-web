import { describe, expect, test } from "bun:test";

// What a round at work says of itself while it works stands at the room's conversation foot in Nuxt UI's own
// reasoning block, as no message (docs/web.md, 「What it is doing right now」). What the block draws, where the
// screen places it and what it never wears are read off the files that ship.

const source = await Bun.file(new URL("../../../apps/web/app/components/RoomReasoning.vue", import.meta.url)).text();
const room = await Bun.file(new URL("../../../apps/web/app/pages/rooms/[chatId].vue", import.meta.url)).text();
const message = await Bun.file(new URL("../../../apps/web/app/components/RoomMessage.vue", import.meta.url)).text();

describe("the room's reasoning block", () => {
  test("is Nuxt UI's reasoning block streaming the one line the round last said", () => {
    expect(source).toContain("<UChatReasoning");
    expect(source).toMatch(/<UChatReasoning[^>]*\n\s+streaming\b/s);
    expect(source).toContain(':text="props.line"');
    expect(source).toContain("line: string;");
  });

  test("swaps its line through a moving list keyed by the line, so the old folds as the new unfolds", () => {
    // The list fills by unfolding: every line the round says after the first unfolds as the one before folds,
    // while the line a block first stands is laid out at its full size from the first frame.
    expect(source).toMatch(/<UChatReasoning[\s\S]*>\s*<MovingList tag="div" filling="unfolds">\s*<p :key="props\.line">\{\{ props\.line \}\}<\/p>\s*<\/MovingList>\s*<\/UChatReasoning>/s);
  });

  test("keeps the reader's fold with the screen and never opens itself", () => {
    expect(source).toContain(':open="props.open"');
    expect(source).toContain(':auto-open="false"');
    expect(source).toContain(`@update:open="emit('update:open', $event)"`);
    expect(source).toContain("open: boolean;");
  });

  test("keeps its words at the room's width instead of a scroll of its own", () => {
    expect(source).toContain("max-h-none overflow-visible whitespace-pre-wrap break-keep wrap-anywhere");
  });

  test("keeps the bubble's inner room round its title line and words", () => {
    expect(source).toContain("px-(--chat-pad-x) py-(--chat-pad-y)");
  });

  test("stands as a block of its own, keeping the photo's room and sliding as a row does while choosing", () => {
    expect(source).toContain(':class="asideSlide(props.selecting)" data-reasoning');
    expect(source).toContain('<span class="size-(--chat-face) shrink-0" aria-hidden="true" />');
    expect(source).toContain("gap-(--chat-face-gap)");
    expect(source).toContain("max-w-[calc(100%-var(--chat-choose-room))]");
  });

  test("wears nothing of a message", () => {
    for (const mark of ["RoomMessage", "data-message", "data-bubble", "UAvatar", "RoomMetaLine", "data-meta", "Menu"]) {
      expect(source).not.toContain(mark);
    }
  });
});

describe("the room screen's reasoning blocks", () => {
  test("reads the rounds at work alone while the record is the bot's current word, one block to a round saying something", () => {
    expect(room).toContain("const { runs, running, current, outcome } = useRoomRun(chatId, {");
    expect(room).toContain("current.value\n    ? running.value.flatMap((run) => {\n        const line = roundSaid(run.progress);\n\n        return line === null ? [] : [{ key: runFeedKey(run), ...runShown(run), line }];\n      })\n    : []");
    expect(room).toContain("  runFeedKey,\n");
    expect(room).toContain("import { outcomeLine, roundSaid } from \"~/domain/working\";");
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
  });

  test("stands each block in a sender run wearing its speaker's photo and the screen's fold for its round", () => {
    // The block stands in a keyed element the moving list can fold: a component child is not transitioned on
    // its way out, so the run is wrapped the way every component in a moving list is.
    expect(room).toMatch(
      /<MovingList tag="div" filling="unfolds" class="flex flex-col">\s*<div v-for="entry in reasoningRuns" :key="entry\.key" data-reasoning-run>\s*<RoomSenderRun side="left" :sender-name="entry\.speaker\.name" :avatar="entry\.avatar" :selecting="selecting">\s*<RoomReasoning :line="entry\.line" :open="reasoningOpenOf\(entry\.key\)" :selecting="selecting" @update:open="foldReasoning\(entry\.key, \$event\)" \/>\s*<\/RoomSenderRun>\s*<\/div>/s
    );
  });

  test("keeps its list standing so a block folds away rather than vanishing with the list", () => {
    expect(room).toMatch(/<MovingList tag="div" filling="unfolds" class="flex flex-col">/);
    expect(room).not.toMatch(/<MovingList[^>]*v-if="reasoningRuns/);
    expect(room).not.toMatch(/<MovingList[^>]*class="[^"]*mt-4[^"]*"[^>]*>\s*<RoomSenderRun v-for="entry in reasoningRuns/);
  });

  test("keeps each block's fold by the round's key, standing open until the reader folds it", () => {
    expect(room).toContain("const reasoningFolds = ref(new Map<string, boolean>());");
    expect(room).toContain("return reasoningFolds.value.get(key) ?? true;");
    expect(room).toContain("reasoningFolds.value.set(key, open);");
  });

  test("leaves the message row itself untouched", () => {
    expect(message).not.toContain("RoomReasoning");
    expect(message).not.toContain("UChatReasoning");
  });
});
