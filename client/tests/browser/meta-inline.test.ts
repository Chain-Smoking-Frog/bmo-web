import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, Page } from "playwright-core";
import KO from "../fixtures/browser/meta-inline.test.ko.json";

// The meta line carrying only its time and marks stands over the bubble's content at its trailing
// foot, without taking a line in the flow (docs/web.md, the room screen's meta line section). It is
// read on a bubble built to the conversation's measures and fitted as the console fits it, and the
// browser says where the line and the words ended up.

const source = await Bun.file(new URL("../../apps/web/app/components/RoomMessage.vue", import.meta.url)).text();

const ready = touchReady();
const built = ready ? await Bun.build({ entrypoints: [new URL("../../apps/web/app/domain/bubble-fit.ts", import.meta.url).pathname], target: "browser" }) : null;
const script = built === null ? "" : (await Promise.all(built.outputs.map((output) => output.text()))).join("\n");

// A bubble at the conversation's measures: 12px sides, 8px foot, a 16px text on a 24px line, and the
// line laid at the trailing foot as the room lays it, 52px wide.
const ROOM = 52;
const style = `
  :root { --spacing: 0.25rem; --chat-meta-gap: 4px; --chat-meta-line: 20px; }
  body { margin: 0; font: 16px/24px monospace; }
  [data-bubble] { display: inline-block; width: fit-content; max-width: 240px; }
  .body { position: relative; display: flex; flex-wrap: wrap; align-items: flex-end; padding: 8px 12px; }
  [data-words] { min-width: 0; max-width: 100%; flex-grow: 1; }
  p { margin: 0; white-space: pre-wrap; } ul { margin: 0; padding-left: 20px; }
  [data-meta] { position: absolute; right: 12px; bottom: 8px; width: ${ROOM}px; height: 20px; }`;

interface Laid {
  bubble: { left: number; right: number; top: number; bottom: number; width: number; height: number };
  words: number;
  // The lines the words' letters stand on, as their foot and reach from the words' corner.
  lines: string[];
  meta: {
    inside: boolean;
    rightInset: number;
    bottomInset: number;
    left: number;
  } | null;
}

let browser: Browser | null = null;
let page: Page;

beforeAll(async () => {
  if (!ready) {
    return;
  }

  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 400, height: 400 } });
  await page.setContent(`<!doctype html><style>${style}</style><main></main>`);
  await page.addScriptTag({ type: "module", content: `${script}\nwindow.fit = { fitBubbles };` });
  await page.waitForFunction(() => "fit" in window);
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

// The bubble laid and fitted, with or without its meta line.
async function laid(words: string, withMeta: boolean): Promise<Laid> {
  return page.evaluate(([content, metaShown]) => {
    const main = document.querySelector("main")!;

    main.innerHTML = `<div data-bubble><div class="body"><div data-words>${content}</div>${metaShown ? "<span data-meta></span>" : ""}</div></div>`;

    const bubble = main.querySelector<HTMLElement>("[data-bubble]")!;
    const scope: Window & { fit?: { fitBubbles: (bubbles: HTMLElement[]) => void } } = window;

    scope.fit!.fitBubbles([bubble]);

    const frame = bubble.getBoundingClientRect();
    const wordBox = main.querySelector<HTMLElement>("[data-words]")!;
    const words = wordBox.getBoundingClientRect();
    const feet = new Map<number, number>();
    // The lines the words' own letters stand on, read off their text alone.
    const walker = document.createTreeWalker(wordBox, NodeFilter.SHOW_TEXT);

    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const range = document.createRange();

      range.selectNodeContents(node);

      for (const line of range.getClientRects()) {
        if (line.width === 0) {
          continue;
        }

        const foot = Math.round(line.bottom - words.top);

        feet.set(foot, Math.max(feet.get(foot) ?? 0, Math.round(line.right - words.left)));
      }
    }

    const metaEl = main.querySelector<HTMLElement>("[data-meta]");
    const meta = metaEl === null ? null : metaEl.getBoundingClientRect();

    return {
      bubble: {
        left: frame.left,
        right: frame.right,
        top: frame.top,
        bottom: frame.bottom,
        width: Math.round(frame.width),
        height: Math.round(frame.height)
      },
      words: Math.round(words.height),
      lines: [...feet].sort(([one], [other]) => one - other).map(([foot, reach]) => `${foot}:${reach}`),
      meta:
        meta === null
          ? null
          : {
              inside: meta.left >= frame.left - 0.5 && meta.right <= frame.right + 0.5 && meta.top >= frame.top - 0.5 && meta.bottom <= frame.bottom + 0.5,
              rightInset: frame.right - meta.right,
              bottomInset: frame.bottom - meta.bottom,
              left: meta.left
            }
    };
  }, [words, withMeta] as const);
}

describe("the blank's rules", () => {
  test("are gone from the room's message, which lays the meta line over the bubble instead", () => {
    expect(source).not.toContain("[data-meta-room]");
    expect(source).not.toContain("var(--chat-meta-room)");
    expect(source).not.toContain("data-meta-inline");
  });
});

describe.skipIf(!ready)("a meta line of its time and marks alone", () => {
  test("stands over the bubble's content at its trailing foot, inside the bubble's box", async () => {
    const one = await laid(KO.line_102, true);

    expect(one.meta).not.toBeNull();
    expect(one.meta!.inside).toBe(true);
    expect(Math.abs(one.meta!.rightInset - 12)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(one.meta!.bottomInset - 8)).toBeLessThanOrEqual(0.5);
    // The bubble is wide enough for the meta line, so the line does not spill past its leading edge.
    expect(one.meta!.left).toBeGreaterThanOrEqual(one.bubble.left);
    expect(one.bubble.width).toBeGreaterThanOrEqual(ROOM + 24 - 0.5);
  });

  test("leaves the words' line count, breaks and the bubble's height as they stand without it", async () => {
    for (const words of [KO.line_102, `<p>${"x".repeat(21)} yy</p>`, '<div class="markdown"><ul><li>a</li></ul></div>']) {
      const bare = await laid(words, false);
      const covered = await laid(words, true);

      expect(covered.lines).toEqual(bare.lines);
      expect(covered.words).toBe(bare.words);
      expect(covered.bubble.height).toBe(bare.bubble.height);
      expect(covered.meta!.inside).toBe(true);
    }
  });

  test("covers the trailing foot of a long message without pushing a line down", async () => {
    const some = await laid(`<p>${"x".repeat(21)} yy</p>`, true);

    expect(some.lines).toHaveLength(2);
    expect(some.meta!.inside).toBe(true);
    expect(some.meta!.left).toBeGreaterThan(some.bubble.left);
    expect(some.meta!.left).toBeLessThan(some.bubble.right);
  });
});
