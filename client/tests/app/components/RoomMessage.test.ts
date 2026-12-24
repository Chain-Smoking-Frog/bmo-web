import { describe, expect, test } from "bun:test";
import { computed, createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";

import { globalsRestoredAfter } from "../../support/globals";
import "../../support/render-page";

import type { Component } from "vue";
import type { MessagePlace } from "../../../apps/web/shared/types";
import type { TelegramFragment } from "../../../apps/web/app/domain/telegram-fragments";

// A bubble's parts as the server renders them (docs/web.md, the room screen's messages).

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
