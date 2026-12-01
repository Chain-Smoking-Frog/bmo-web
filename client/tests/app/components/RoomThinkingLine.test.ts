import { describe, expect, test } from "bun:test";

// What the room stands while more than one of its agents thinks (docs/web.md, the room screen's
// thinking line): the one line under the running rows, the thinking agents' faces overlapped the
// typing picture's way, pressed open each agent's own thinking and closed again, and its rows left
// standing no preview while it holds them. The screen's own parts are read off the files that ship,
// the way the chip line's are; what only a driven screen can show is left to the browser file.

const line = await Bun.file(new URL("../../../apps/web/app/components/RoomThinkingLine.vue", import.meta.url)).text();
const template = line.slice(0, line.indexOf("<script"));
const page = await Bun.file(new URL("../../../apps/web/app/pages/rooms/[chatId].vue", import.meta.url)).text();
const room = await Bun.file(new URL("../../../apps/web/app/domain/room.ts", import.meta.url)).text();
const row = await Bun.file(new URL("../../../apps/web/app/components/RoomMessage.vue", import.meta.url)).text();

describe("the room's thinking line", () => {
  test("is one press over the whole of it, named by the agents it holds and which way it opens", () => {
    expect(template).toMatch(/<HintTip\s+press\s+as="button"/);
    expect(template).toContain(`@click="emit('toggle')"`);
    expect(template).toContain(':aria-expanded="props.open"');
    expect(line).toContain('`${namesSaid.value} ${t(props.open ? "common.action.collapse" : "common.action.expand")}`');
    // It answers a pointer the way every press that spreads what is under it does, and leads nowhere else.
    expect(template).toContain(':class="chipLook(props.open)"');
    expect(template).not.toContain("<UButton");
    expect(template).not.toContain("router.push");
  });

  test("overlaps the thinking agents' faces the typing picture's way and says the thinking word", () => {
    // The same group, the same cap and the same face size as the typing picture; the reading is shared,
    // the displays are not.
    expect(template).toContain('<AvatarGroup :faces="faces" :max="TYPING_FACES_MOST" size="2xs" data-thinking-faces />');
    expect(template).toContain('$t("room.label.thinking")');
    expect(line).toContain('t("room.label.thinking_names", { names: props.agents.map((agent) => agent.name).join(", ") })');
    // The faces are the ones the agents' running rows wear, keyed by their rows' keys.
    expect(line).toContain("props.agents.map((agent) => ({ id: agent.key, avatar: agent.face }))");
  });

  test("opens to each agent's own thinking under the line, in the order the turns began", () => {
    const open = template.slice(template.indexOf("<MovingList"));

    expect(template).toContain('<MovingList v-if="props.open" :id="listId" tag="div" filling="unfolds"');
    expect(template).toContain(':aria-controls="props.open ? listId : undefined"');
    expect(open).toContain('v-for="agent in props.agents" :key="agent.key"');

    // Face and name above the block's own preview, the same component the row carries it with.
    const face = open.indexOf("<UAvatar");
    const name = open.indexOf("data-thinking-name");
    const preview = open.indexOf("<ThinkingPreview :text=\"agent.text\" />");

    expect(face).toBeGreaterThan(-1);
    expect(face).toBeLessThan(name);
    expect(name).toBeLessThan(preview);
  });

  test("keeps no size of its own on the chevron's turn, and no reading of its own on the open state", () => {
    // The chevron answers the open state at the shared quick token; no length is written beside it.
    expect(template).toContain("duration-(--bmo-motion-quick)");
    expect(template).toContain("'rotate-180'");
    // A reader who asked for less movement sees the chevron stand turned, not turning.
    expect(template).toContain("motion-reduce:transition-none");
    expect(line).not.toMatch(/duration-\[\d+m?s\]/);
    // The room holds whether the line stands spread, not the line; the reader's place is held where the
    // feed's place is always held.
    expect(line).not.toContain("ref(false)");
    expect(page).toContain("thinkingOpen.value = !thinkingOpen.value");
    expect(page).toContain("keepFeedStill(() => {\n    thinkingOpen.value");
  });

  test("is no message: nothing chooses it, numbers it or announces it over the conversation", () => {
    expect(template).not.toContain("data-message");
    expect(template).not.toContain("tabindex");
    expect(template).not.toContain('role="status"');
  });
});

describe("the room around the thinking line", () => {
  test("stands it under the conversation's rows, at its foot, over what else the foot says", () => {
    const days = page.indexOf('v-for="entry in dayRuns"');
    const thinking = page.indexOf("<RoomThinkingLine");
    const loadingNewer = page.indexOf('v-if="roomFeed.loadingNewer.value"');

    expect(days).toBeGreaterThan(-1);
    expect(days).toBeLessThan(thinking);
    expect(thinking).toBeLessThan(loadingNewer);
    // It is there only while the room has two thinking, and it is the line's own press that spreads it.
    expect(page).toContain('<RoomThinkingLine v-if="thinkingAgents.length > 0" key="thinking"');
    expect(page).toContain('@toggle="toggleThinking"');
    // The typing picture stands on, a display of its own over the input bar: the two never merge.
    expect(page).toContain("<RoomTypingPicture");
  });

  test("takes the previews off the grouped rows and gives each its row's name and face", () => {
    expect(page).toContain("thinkingGroup(runs.value)");
    expect(page).toContain("thinkingKeys.value.has(item.key) ? { ...item, thinkingGrouped: true } : item");
    expect(room).toContain("thinkingGrouped?: boolean;");
    expect(row).toContain(':thinking-grouped="props.item.thinkingGrouped === true"');
    // The line's agents are keyed by the very keys their rows stand under.
    expect(room).toContain("export function runFeedKey(run: RunState): string");
  });
});
