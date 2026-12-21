import { describe, expect, test } from "bun:test";

// The live talk's status line offers the speaker mode only where the room says it can be had (docs/web.md,
// 「Live talk」). Read from the file that ships.

const source = await Bun.file(new URL("../../../apps/web/app/components/RoomLiveStatus.vue", import.meta.url)).text();
const template = source.slice(0, source.indexOf("<script"));

describe("the live status's speaker mode button", () => {
  test("shows only where the mode is offered, and tells whether it is on", () => {
    expect(source).toContain("speaker: boolean | null");
    expect(template).toContain('v-if="props.speaker !== null"');
    expect(template).toContain(':aria-pressed="props.speaker"');
    expect(template).toContain("$t('room.action.live_speaker')");
  });

  test("a press says so to the room", () => {
    expect(template).toContain("@click=\"emit('speaker')\"");
    expect(source).toContain("speaker: []");
  });
});
