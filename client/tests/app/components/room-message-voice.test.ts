import { describe, expect, test } from "bun:test";

// A voice note in a bubble (docs/web.md, the room screen's sound messages): the words heard in it, and one line saying
// it could not be heard where it could not. The words are the bubble's own to mark, so the room's find marks them where
// they stand.

const read = async (path: string) => await Bun.file(new URL(`../../../apps/web/${path}`, import.meta.url)).text();

const bubble = await read("app/components/RoomMessage.vue");

describe("a voice note's bubble", () => {
  test("stands the words heard in it, or one line saying it could not be heard", () => {
    expect(bubble).toContain("{{ transcript }}");
    expect(bubble).toContain('$t("room.label.voice_failed")');
    expect(bubble).toContain("voiceState === \"failed\"");
  });
});
