import { describe, expect, test } from "bun:test";
import { computed, createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";

import { globalsRestoredAfter } from "../../support/globals";
import "../../support/render-page";

import type { Component } from "vue";
import type { MessagePlace } from "../../../apps/web/shared/types";
import type { TelegramFragment } from "../../../apps/web/app/domain/telegram-fragments";

// The foot of the bubble, read from the files that ship: the meta line carries the time and its marks alone, and
// the reactions stand on a line of their own inside the bubble, outside the meta line. Where an element stands and
// which slots a row hands it are what a rendered screen would not name, so the rule is read off the file.

const source = await Bun.file(new URL("../../../apps/web/app/components/RoomMessage.vue", import.meta.url)).text();
const fit = await Bun.file(new URL("../../../apps/web/app/domain/bubble-fit.ts", import.meta.url)).text();
const template = source.slice(0, source.indexOf("<script"));

// The one element the mark stands in, with its attributes and nothing of what it holds.
function tagOf(mark: string): string {
  const at = template.indexOf(mark);

  expect(at).toBeGreaterThan(-1);

  const opened = template.lastIndexOf("<", at);

  return template.slice(opened, template.indexOf(">", opened) + 1);
}

// The bubble's own clock slot, on its own.
function slotOf(name: string): string {
  const opened = template.indexOf(`#${name}>`);

  expect(opened).toBeGreaterThan(-1);

  return template.slice(opened, template.indexOf("</template>", opened));
}

const meta = await Bun.file(new URL("../../../apps/web/app/components/RoomMetaLine.vue", import.meta.url)).text();
const metaTemplate = meta.slice(0, meta.indexOf("<script"));

describe("the meta line a row wears", () => {
  test("there is a template to read, so nothing below passes on an empty string", () => {
    expect(template.length).toBeGreaterThan(500);
    expect(template).toContain("{{ clock }}");
  });

  test("the row hands the line its clock alone, and the line carries nothing but the clock slot", () => {
    expect(slotOf("clock")).toContain("{{ clock }}");
    expect(template).not.toContain("#lead>");
    expect(template).not.toContain("#took>");
    expect(template).not.toContain("answerSeconds");
    expect(metaTemplate).not.toContain('<slot name="lead"');
    expect(metaTemplate).not.toContain('<slot name="took"');
  });

  // A notice the chat agent voices or a job's report often lands minutes after another line of its, inside the
  // same run, and is still read for when it came: the time and the sent mark are every message's,
  // never only the run's last.
  test("the time and the sent mark stand on every message, wherever it stands in its run", () => {
    const clock = tagOf("data-clock");
    const sendMark = tagOf("data-send-mark");
    const handed = tagOf("<RoomMetaLine");

    expect(clock).toContain('v-if="message"');
    expect(`${clock}${sendMark}`).not.toContain("place");
    expect(handed).toContain(':clock="message"');
    expect(source).toContain("const markShown = computed<boolean>(() => mark.value !== null);");
  });
});

// A bubble on the owner's side sticks to the trailing edge of the message column whatever it holds,
// since the column takes the whole row's width.
describe("where a bubble on the right stands", () => {
  test("sticks to the trailing edge of the message column, whatever the row holds", () => {
    const bubble = tagOf("data-bubble");

    expect(bubble).toContain("props.item.look.side === 'right' ? 'ms-auto' : ''");
    expect(bubble).not.toContain("!bare && stuck && props.item.look.side === 'right'");
  });
});

describe("the reactions a row wears", () => {
  test("stand on a line of their own inside the bubble, above the meta line and outside it", () => {
    const at = template.indexOf("<RoomReactions");

    expect(at).toBeGreaterThan(-1);
    expect(at).toBeLessThan(template.indexOf("<RoomMetaLine"));
    expect(template).toContain('<RoomReactions v-if="reactions.length > 0" class="basis-full pt-(--chat-meta-gap)"');
    // The line holds no room for them: no lead slot, and no reactions of its own.
    expect(metaTemplate).not.toContain("RoomReactions");
    const handed = template.slice(template.indexOf("<RoomMetaLine"), template.indexOf("</RoomMetaLine>"));

    expect(handed).not.toContain("RoomReactions");
  });

  test("a picture whose message was reacted to keeps the meta line under the picture, not over it", () => {
    expect(source).toMatch(/const overPicture = computed<boolean>\(\s*\(\) =>[\s\S]*?reactions\.value\.length === 0\s*\)/);
  });
});

// What the row's own padding is for. It is the breathing room of the box the row becomes when it
// is hovered, chosen or brought into view, and it stands outside the column the words read in: the
// row gives back on each side what it pads, so the words keep the column's full width and never
// touch the box's edge. It is not where the space between two messages comes from: a tail hung under each row is drawn inside the
// row it belongs to, so a chosen message would light up the empty ground beneath it and the gap
// would read as the upper message's rather than as the space between the two. The feed's own
// spacing is what separates them.
describe("the padding a row keeps", () => {
  const row = tagOf('class="group/row');
  const padding = [...row.matchAll(/\b(p[tbxy]?)-(\d+|\[[^\]]+\])/g)].map((found) => `${found[1]}-${found[2]}`);

  test("there is a row to read, so nothing below passes on an empty string", () => {
    expect(row).toContain("group/row");
    expect(padding.length).toBeGreaterThan(0);
  });

  test("is the same top and bottom, and the side room stands outside the column", () => {
    // A quarter of the step on each side, so two bubbles of a run stand half a step apart; the run keeps the other
    // quarter round its rows, so two runs stand a whole step apart.
    expect(padding).toEqual(["px-3", "py-[calc(var(--chat-message-gap)/4)]"]);
    expect(row).toContain("-mx-3");
  });

  test("and never a tail hung under the row alone", () => {
    expect(padding.some((one) => one.startsWith("pb-"))).toBe(false);
    expect(padding.some((one) => one.startsWith("pt-"))).toBe(false);
  });
});

// A bubble holding a sound player is as wide as the player or its words, and the player takes its
// whole width, so no blank stands past the waveform; the overlay meta line stands over the bubble's
// trailing foot, and the player keeps clear room for it at its own trailing end (docs/web.md, the
// room screen's sound section and the meta line).
describe("a voice bubble", () => {
  const player = tagOf('v-else-if="heard(attachment)"');

  test("stands its parts in one column, so it asks for its widest part rather than all of them side by side", () => {
    expect(source).toContain('voiced.value || carded.value ? "relative flex flex-col gap-y-(--chat-meta-gap)"');
  });

  test("hands the player the bubble's whole width, asking for 320 px", () => {
    // The sound's column asks for 320 px, and the player takes it whole beside the recording's length.
    expect(player).toContain('class="flex w-80 max-w-full min-w-full flex-col gap-1"');
    expect(source).toContain('class="min-w-0 flex-1"');
  });

  test("keeps the meta line clear at the last player's trailing end, and reserves a blank beside the last line for it", () => {
    expect(source).toContain(':trail-room="playerLast && index === filed.length - 1 ? metaWidth : null"');
    expect(source).toContain("[data-meta-reserve]::before");
    expect(source).toContain("--chat-meta-reserve-width");
    expect(source).toContain("--chat-meta-reserve-top");
    expect(source).toContain("--chat-meta-reserve-height");
    expect(source).toContain("[data-meta-float] {");
    expect(source).toContain("clear: inline-end");
    expect(fit).toContain('const RESERVED_TARGETS = "[data-words]:not([data-name]), [data-transcript], [data-voice-failed]";');
    expect(template).toContain("data-transcript");
    expect(template).toContain("data-voice-failed");
    expect(template).not.toContain("after-words");
    expect(template).not.toContain("data-meta-room");
    expect(source).not.toContain("--chat-meta-room");
    expect(source).not.toContain("[data-meta-room]");
    expect(source).not.toContain("data-meta-room");
    expect(source).not.toContain("[data-sound][data-meta-room]");
  });

  test("hands the meta line only the clock slot and its marks, over the trailing foot", () => {
    const handed = template.slice(template.indexOf("<RoomMetaLine"), template.indexOf("</RoomMetaLine>"));

    expect(handed).toContain(':over-picture="overPicture"');
    expect(handed).toContain(':beside-picture="bare && stuck"');
    expect(handed).toContain(':clock="message"');
    expect(handed).toContain('@room="metaWidth = $event"');
    expect(handed).not.toContain("after-words");
    expect(handed).not.toContain("data-meta-room");
    expect(slotOf("clock")).toContain("{{ clock }}");
    expect(template).not.toContain("data-meta-inline");
  });
});

describe("a file line whose file cannot be taken", () => {
  test("turns a spinner in the button's place while the file is awaited, and says it cannot be received otherwise", () => {
    const awaited = tagOf("data-attachment-awaiting");

    expect(awaited).toContain('v-else-if="attachment.awaiting"');
    expect(awaited).toContain(':aria-label="$t(\'room.label.file_awaited\')"');
    expect(tagOf("data-attachment-unreceivable")).toContain("v-else ");
  });
});

// The choosing mark stands on the centre of its row's first line (docs/web.md, choosing and copying):
// its cell is one line of that line's own type tall with the mark centred in it, and keeps no room
// of its own above the line, so a system line of one line has its mark at its middle.
describe("the choosing mark", () => {
  const cell = tagOf("absolute -start-(--chat-choose-hang)");

  test("stands in a cell one line tall, centred in it", () => {
    expect(cell).toContain("h-lh");
    expect(cell).toContain("items-center");
    expect(cell).toContain(':class="markLine"');
  });

  test("keeps no inset of its own above the line", () => {
    expect(cell).not.toMatch(/\btop-/);
    expect(source).toMatch(/if \(props\.item\.notice\) \{\s*return "top-0 text-sm";/);
  });
});

// An agent's answer that went out in the owner's own account names the agent at the bubble's head and, beside it and
// smaller, the account it went out in (docs/web.md, 「An answer sent in the owner's own account wears the agent's
// face」). A row that went out under its own name wears no such mark.
describe("the account an answer went out in", () => {
  test("stands beside the name, small and muted, only on a row that carries one", () => {
    const head = template.slice(template.indexOf('v-if="head"'), template.indexOf("<RoomQuote"));
    const voice = tagOf("data-voice");

    // A message stands under its name alone: no account marker beside it.
    expect(head).toContain('v-if="named"');
    expect(head).not.toContain("data-voice");
    expect(head).not.toContain("voiced_as");
  });
});

describe("a shared place", () => {
  test("stands as its card in place of the words, with no preview card for the address in them", () => {
    expect(template).toContain('<MessagePlace v-else-if="props.item.place !== undefined" :place="props.item.place" />');
    expect(template.indexOf("<MessagePlace")).toBeLessThan(template.indexOf('v-else-if="worded"'));
    expect(source).toContain("const worded = computed<boolean>(() => !placed.value && ");
    expect(source).toContain("props.item.place === undefined ? previewLinks(");
  });
});

describe("a message's inline URL buttons", () => {
  function declaration(name: string): string {
    const at = source.indexOf(`const ${name} = computed`);

    expect(at).toBeGreaterThan(-1);

    return source.slice(at, source.indexOf("\n);", at));
  }

  test("stands under the bubble's content as links opening in a new tab, outside the words", () => {
    const anchor = tagOf("data-button :href");

    expect(template.indexOf("data-buttons")).toBeGreaterThan(template.indexOf("data-attachment"));
    expect(template.indexOf("data-buttons")).toBeLessThan(template.indexOf("<RoomReactions"));
    expect(template).toContain('<div v-if="buttonLinks.length > 0" data-buttons');
    expect(anchor).toContain('v-for="(button, at) in buttonLinks"');
    expect(anchor).toContain(':href="button.url"');
    expect(anchor).toContain('target="_blank"');
    expect(anchor).toContain('rel="noopener noreferrer"');
    expect(template).toContain(">{{ button.text }}</a>");
    expect(source).toContain("const buttonLinks = computed<TelegramButton[]>(() => props.item.buttons ?? []);");
  });

  test("counts as content, so a message carrying one is not empty, not words only, and keeps the meta line below a picture", () => {
    expect(declaration("empty")).toContain("buttonLinks.value.length === 0");
    expect(declaration("wordsOnly")).toContain("buttonLinks.value.length === 0");
    expect(declaration("overPicture")).toContain("buttonLinks.value.length === 0");
    expect(source).toContain("placed.value || buttonLinks.value.length > 0 || voiced.value || carded.value ? \"relative flex flex-col gap-y-(--chat-meta-gap)\"");
  });
});

globalsRestoredAfter(["computed", "useI18n"]);
Object.assign(globalThis, { computed, useI18n: () => ({ t: (key: string) => key }) });

const Fragment = ((await import(new URL("../../../apps/web/app/components/TelegramFragment.vue", import.meta.url).pathname)) as { default: Component }).default;

const PlaceCard = ((await import(new URL("../../../apps/web/app/components/MessagePlace.vue", import.meta.url).pathname)) as { default: Component }).default;

async function card(place: MessagePlace): Promise<string> {
  const app = createSSRApp({ render: () => h(PlaceCard, { place }) });

  app.config.globalProperties.$t = (key: string) => key;
  app.component("UIcon", { render: () => null });

  return renderToString(app);
}

describe("a place's card", () => {
  test("leads to the place on the map in a new tab, under the name and address a service gives it", async () => {
    const html = await card({ latitude: 37.5665, longitude: 126.978, live: false, title: "A venue", address: "1 Example Street" });

    expect(html).toContain('href="https://www.google.com/maps/search/?api=1&amp;query=37.5665,126.978" target="_blank" rel="noopener noreferrer"');
    expect(html).toContain(">A venue</span>");
    expect(html).toContain(">1 Example Street</span>");
  });

  test("stands an unnamed place under what it is and its coordinates", async () => {
    const still = await card({ latitude: -33.8568, longitude: 151.2153, live: false });
    const moving = await card({ latitude: -33.8568, longitude: 151.2153, live: true });

    expect(still).toContain(">room.label.location</span>");
    expect(still).toContain(">-33.85680, 151.21530</span>");
    expect(moving).toContain(">room.label.location_live</span>");
  });
});

async function drawn(fragment: TelegramFragment): Promise<string> {
  return renderToString(createSSRApp({ render: () => h(Fragment, { fragment, chatId: 1, messageId: "1", state: new Set<number>() }) }));
}

describe("an item number in a formatted bubble", () => {
  test("is a link to the item in the same tab, beside an address that opens in a new one", async () => {
    const html = await drawn({ kind: "words", text: "see Job#4984, not #77, at https://example.org/Job#14" });
    const links = html.match(/<a [^>]*>/g)!;

    expect(links).toHaveLength(2);
    expect(links[0]).toContain('href="?todo=4984" data-todo="4984"');
    expect(links[0]).not.toContain("target");
    expect(links[1]).toContain('href="https://example.org/Job#14" target="_blank"');
  });

  test("is left as written inside code or a link", async () => {
    expect(await drawn({ kind: "words", text: "Job#12", code: true })).not.toContain("<a ");
    expect(await drawn({ kind: "link", text: "", url: "https://example.org", children: [{ kind: "words", text: "Job#13" }] })).not.toContain("data-todo");
  });
});

describe("the reader's own photo", () => {
  test("a row on the trailing side hands no leading slot once the account hides its photo", () => {
    expect(template).toContain(`<template v-if="props.item.look.side !== 'right' || ownPhoto" #leading>`);
    expect(source).toContain("const ownPhoto = useOwnPhoto();");
  });
});
