import { describe, expect, test } from "bun:test";

// The room's typing picture carries the agents answering a running turn beside the people writing, and the room screen
// hands it their turns with no guard for the owner's own chat (docs/web.md, 「Presence and typing」). What the picture
// draws and where the screen places it are read off the files that ship.

const source = await Bun.file(new URL("../../../apps/web/app/components/RoomTypingPicture.vue", import.meta.url)).text();
const room = await Bun.file(new URL("../../../apps/web/app/pages/rooms/[chatId].vue", import.meta.url)).text();
const message = await Bun.file(new URL("../../../apps/web/app/components/RoomMessage.vue", import.meta.url)).text();

describe("the room's typing picture with agents", () => {
  test("accepts the agents beside the room's id and adds them after the people the stream names", () => {
    expect(source).toContain("defineProps<{ chatId: number; agents?: readonly Typist[] }>()");

    const typists = "const typists = computed<Typist[]>(() => [...typistsOf(named.value, members.value, avatars.value), ...(props.agents ?? [])]);";

    expect(source).toContain(typists);
    expect(source.indexOf("typistsOf(named.value")).toBeLessThan(source.indexOf("...(props.agents ?? [])"));
    expect(source).toContain("const said = computed<string | null>(() => typingWords(t, typists.value));");
    expect(source).toContain("const writing = computed<boolean>(() => typists.value.length > 0);");
  });
});

describe("the room screen's typing picture", () => {
  test("hands the picture answererTypists' result for the room's answerer typing marks", () => {
    expect(room).toContain("const agentTypists = computed(() => answererTypists(typingAnswerers(typingHeld.value.get(chatId)), roomFeed.messages.value, avatars.value, t));");
    expect(room).toContain(':agents="agentTypists"');
  });

  test("takes the band's height from typingStanding alone, with no guard for the owner's own chat", () => {
    expect(room).not.toContain("ownersOwnChat");
    expect(room).toContain("const typingBand = computed<number>(() => (typingStanding.value ? TYPING_BAND_PX : 0));");
    expect(room).not.toMatch(/<RoomTypingPicture[^>]*v-if=/s);
  });

  test("feeds the conversation the listening runs alone and draws no RunProgress anywhere", () => {
    expect(room).toContain("listeningRuns(runs.value, listeningWindow.value).map((run) => {");
    expect(room).not.toContain("useHandOver");
    expect(room).not.toContain("RunProgress");
    expect(message).not.toContain("RunProgress");
  });
});

describe("the listening row in a message row", () => {
  test("draws the listening line in a box of its own, and nothing else in place of the words", () => {
    expect(message).toContain('<ListeningLine :name="listeningName" :closes-at="listening.closesAt" />');
    expect(message).not.toContain("RunProgress");
  });
});
