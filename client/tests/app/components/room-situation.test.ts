import { describe, expect, test } from "bun:test";

// The room's situation note as a person reads it in the room information's situation tab (docs/web.md, the room
// screen's situation tab): the room's note as it stands now, in the reader's language.

const dialog = await Bun.file(new URL("../../../apps/web/app/components/RoomSituationPanel.vue", import.meta.url)).text();

describe("the room's note as it stands", () => {
  test("is read again each time the room information shows it", () => {
    expect(dialog).toContain("`/api/rooms/${props.chatId}/situation`");
    expect(dialog).toContain("onMounted(() => void read());");
  });

  test("says the note, when it changed, and that a room with none has none", () => {
    expect(dialog).toContain('data-situation-note');
    expect(dialog).toContain('$t("room.label.situation_updated"');
    expect(dialog).toContain("$t('room.status.situation_none')");
    expect(dialog).toContain('$t("room.error.situation_failed")');
  });

  test("stands the note or its reading in one place, through the translated text's toggle", () => {
    expect(dialog).toContain('<TranslatedText :text="text">');
    expect(dialog).toContain("{{ standing }}");
    expect(dialog).not.toContain("translation_of");
    expect(dialog).not.toContain("useAskedReading");
  });
});
