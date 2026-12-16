import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import KO from "../fixtures/browser/bubble-fit.test.ko.json";
import { sideLayout } from "../../apps/web/app/domain/room";

import type { Browser, Page } from "playwright-core";

// A bubble is as wide as the longest line it actually stands on (docs/web.md, 「A bubble is as wide as
// its widest line」), with the blank its meta line keeps beside the last line counted in. The bubbles
// below are laid as the room lays them, carrying the message component's own reservation rule, and
// fitted by the fitting the console ships; the browser says how wide each stood, where its lines broke
// and how much room was left past the longest.

const source = await Bun.file(new URL("../../apps/web/app/components/RoomMessage.vue", import.meta.url)).text();
const rules = source.slice(source.lastIndexOf("<style>") + "<style>".length, source.lastIndexOf("</style>"));

const ready = touchReady();
const built = ready ? await Bun.build({ entrypoints: [new URL("../../apps/web/app/domain/bubble-fit.ts", import.meta.url).pathname], target: "browser" }) : null;
const script = built === null ? "" : (await Promise.all(built.outputs.map((output) => output.text()))).join("\n");

const ROOM = 52;
const RESERVE = ROOM + 8;
const style = `
  :root { --spacing: 0.25rem; --chat-meta-gap: 4px; --chat-meta-line: 20px; }
  body { margin: 0; font: 16px/24px monospace; }
  [data-bubble] { display: block; width: fit-content; max-width: 240px; }
  .body { position: relative; display: flex; flex-wrap: wrap; align-items: flex-end; column-gap: 8px; row-gap: 4px; padding: 8px 12px; }
  [data-words] { min-width: 0; max-width: 100%; flex-grow: 1; }
  p { margin: 0; white-space: pre-wrap; }
  [data-meta] { position: absolute; right: 12px; bottom: 8px; width: ${ROOM}px; height: 20px; }
  .room { width: 360px; }
  .room .container { position: relative; display: flex; align-items: flex-start; flex-direction: row-reverse; justify-content: flex-start; margin-inline-start: auto; gap: 8px; max-width: min(calc(100% - 24px), 75%); }
  .room .leading { display: inline-flex; align-items: center; justify-content: center; min-height: 24px; flex-shrink: 0; }
  .room .face { display: block; width: 32px; height: 32px; }
  .room .chat-body { min-width: 0; }
  .room .chat-content { position: relative; }
  .room .w-full { width: 100%; }
  .room .ms-auto { margin-inline-start: auto; }
  .room [data-bubble] { display: block; width: fit-content; max-width: 100%; }
  .room .clip { position: relative; display: flex; flex-direction: column; overflow: hidden; border-radius: 8px; }
  ${rules}`;

// Words with the time standing on the blank beside the bubble's last line, as a short message of the owner's stands.
const bubbleOf = (words: string) =>
  `<div data-bubble><div class="body"><div data-words><p>${words}</p></div><div data-meta></div></div></div>`;

// The same short message on the owner's side, laid as the room lays a right-hand row: the row's
// column capped at the room's width, its picture's room on the outer edge, and the bubble at the
// trailing end of the message column.
const layout = sideLayout("right");
const rightBubbleOf = (words: string) =>
  `<div class="room"><div class="container"><div class="leading"><span class="face"></span></div><div class="chat-body ${layout.body}"><div class="chat-content ${layout.content}"><div data-bubble class="ms-auto"><div class="clip"><div class="body"><div data-words><p>${words}</p></div><div data-meta></div></div></div></div></div></div></div></div>`;

interface Laid {
  width: number;
  height: number;
  // The lines the words' letters stand on, by their foot, and how far each reaches from the content's start.
  lines: number;
  reaches: number[];
  // The room left between the longest line and the bubble's inner edge.
  slack: number;
  // The bubble's height and line count with the meta line taken out of the picture.
  plainHeight: number;
  plainLines: number;
  // Whether the meta line stands inside the bubble's box.
  metaInside: boolean;
  // How far the meta line's trailing and foot edges stand in from the bubble's.
  metaRight: number;
  metaBottom: number;
  // How many letter line boxes overlap the meta line's box.
  overlap: number;
  // Whether the words carry the reservation hook.
  reserved: boolean;
  // The last letter line's foot and the meta line's top and foot, on the page.
  lastFoot: number;
  metaTop: number;
  metaBottomEdge: number;
  // The bubble's trailing edge and the trailing edge of the column it stands in.
  right: number;
  columnRight: number;
}

let browser: Browser | undefined;
let page: Page;

beforeAll(async () => {
  if (!ready) {
    return;
  }

  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 360, height: 640 } });
  await page.setContent(`<!doctype html><style>${style}</style><main></main>`);
  await page.addScriptTag({ type: "module", content: `${script}\nwindow.fit = { fitBubbles };` });
  await page.waitForFunction(() => "fit" in window);
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

// The bubble laid as it stands, and again once fitted.
async function laid(html: string): Promise<{ before: Laid; after: Laid }> {
  return page.evaluate((markup) => {
    document.querySelector("main")!.innerHTML = markup;

    const bubble = document.querySelector<HTMLElement>("[data-bubble]")!;
    const read = (): Laid => {
      const body = bubble.querySelector<HTMLElement>(".body")!.getBoundingClientRect();
      const words = bubble.querySelector<HTMLElement>("[data-words]")!;
      const metaEl = bubble.querySelector<HTMLElement>("[data-meta]")!;
      const meta = metaEl.getBoundingClientRect();
      const range = document.createRange();
      const boxes: DOMRect[] = [];
      const feet = new Map<number, number>();

      range.selectNodeContents(bubble.querySelector("p")!.firstChild!);

      for (const line of range.getClientRects()) {
        if (line.width === 0) {
          continue;
        }

        const foot = Math.round(line.bottom);

        feet.set(foot, Math.max(feet.get(foot) ?? 0, line.right - body.left - 12));
        boxes.push(line);
      }

      const reaches = [...feet]
        .sort(([one], [other]) => one - other)
        .map(([, reach]) => Math.round(reach * 10) / 10);
      const frame = bubble.getBoundingClientRect();
      const column = bubble.parentElement!.getBoundingClientRect();
      const width = frame.width;
      const reach = Math.max(...reaches);
      const shown = metaEl.style.display;
      const lastFoot = Math.max(...boxes.map((box) => box.bottom));
      const overlap = boxes.filter(
        (line) => line.right > meta.left + 0.5 && line.left < meta.right - 0.5 && line.bottom > meta.top + 0.5 && line.top < meta.bottom - 0.5
      ).length;

      metaEl.style.display = "none";

      const plain = new Map<number, number>();

      range.selectNodeContents(bubble.querySelector("p")!.firstChild!);

      for (const line of range.getClientRects()) {
        if (line.width > 0) {
          plain.set(Math.round(line.bottom), 1);
        }
      }

      const plainHeight = bubble.getBoundingClientRect().height;

      metaEl.style.display = shown;

      return {
        width,
        height: frame.height,
        lines: feet.size,
        reaches,
        slack: width - 24 - reach,
        plainHeight,
        plainLines: plain.size,
        metaInside: meta.left >= frame.left - 0.5 && meta.right <= frame.right + 0.5 && meta.bottom <= frame.bottom + 0.5,
        metaRight: frame.right - meta.right,
        metaBottom: frame.bottom - meta.bottom,
        overlap,
        reserved: words.hasAttribute("data-meta-reserve"),
        lastFoot,
        metaTop: meta.top,
        metaBottomEdge: meta.bottom,
        right: frame.right,
        columnRight: column.right
      };
    };
    const before = read();

    const scope: Window & { fit?: { fitBubbles: (bubbles: HTMLElement[]) => void } } = window;

    scope.fit!.fitBubbles([bubble]);

    return { before, after: read() };
  }, html);
}

const LONG = Array.from({ length: 12 }, () => "word").join(" ");

describe.skipIf(!ready)("a bubble fitted to its widest line in Chromium", () => {
  test("words that wrap keep every line where it broke and lose the room past the longest", async () => {
    const { before, after } = await laid(bubbleOf("one two three four five six seven eight nine ten"));

    expect(before.slack).toBeGreaterThan(8);
    expect(after.lines).toBe(before.lines);
    expect(after.reaches).toEqual(before.reaches);
    expect(after.slack).toBeLessThan(1);
    expect(after.width).toBeLessThan(before.width);
    expect(after.height).toBe(before.height);
    expect(after.overlap).toBe(0);
  });

  test("words shorter than the meta line widen the bubble by the words and the blank beside them", async () => {
    const { before, after } = await laid(bubbleOf("hi"));

    expect(after.width).toBeGreaterThan(before.width);
    expect(after.reserved).toBe(true);
    expect(after.reaches).toHaveLength(1);
    expect(after.width).toBeGreaterThanOrEqual(after.reaches[0]! + RESERVE + 24 - 1);
    expect(after.width).toBeLessThanOrEqual(after.reaches[0]! + RESERVE + 24 + 1);
    expect(after.metaInside).toBe(true);
    expect(Math.abs(after.metaRight - 12)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(after.metaBottom - 8)).toBeLessThanOrEqual(0.5);
    expect(after.overlap).toBe(0);
    expect(after.lines).toBe(1);
  });

  test("at the widest the bubble may stand, the last line wraps around the blank beside the meta line and stays on its row", async () => {
    const { before, after } = await laid(bubbleOf(LONG));

    expect(before.overlap).toBeGreaterThan(0);
    expect(after.reserved).toBe(true);
    expect(after.overlap).toBe(0);
    expect(after.metaInside).toBe(true);
    expect(after.width).toBeLessThanOrEqual(240 + 0.5);
    // The meta line's top stands above the last letter line's foot, on the same row.
    expect(after.lastFoot).toBeGreaterThan(after.metaTop + 0.5);
    expect(after.lastFoot).toBeLessThanOrEqual(after.metaBottomEdge + 1);
    // The last line stays clear of the meta line's width inside the bubble's inner room.
    expect(after.reaches.at(-1)!).toBeLessThanOrEqual(after.width - 24 - RESERVE + 1);
  });

  test("the meta line adds neither a line nor any height where there is room for its blank", async () => {
    const { before, after } = await laid(bubbleOf("one two three four five six seven eight nine ten"));

    expect(after.lines).toBe(after.plainLines);
    expect(after.height).toBe(after.plainHeight);
    expect(before.lines).toBe(before.plainLines);
    expect(before.height).toBe(before.plainHeight);
    expect(after.metaInside).toBe(true);
  });

  test("a sender's name wider than the words keeps the bubble wide enough to show it whole", async () => {
    const named = bubbleOf("one two three four five six").replace(
      '<div class="body"',
      '<span data-words data-name style="display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;padding:8px 12px 0">a-rather-long-sender</span><div class="body"'
    );
    const { after } = await laid(named);
    const cut = await page.evaluate(() => {
      const name = document.querySelector<HTMLElement>("[data-name]")!;

      return name.scrollWidth > name.clientWidth;
    });

    expect(after.width).toBeLessThan(240);
    expect(cut).toBe(false);
  });
});

// A right-hand row in the room's own layout: the bubble's widest is the room's column, not the
// bubble's own longest line, so a short Korean message is not squeezed into a narrow column.
describe.skipIf(!ready)("a bubble on the owner's side in the room's right-hand column", () => {
  test("a short message keeps its one line and height, widens for the meta line, and ends at the column's edge", async () => {
    for (const words of ["hi", KO.short, KO.no_space]) {
      const { before, after } = await laid(rightBubbleOf(words));

      expect(after.lines).toBe(1);
      expect(after.height).toBe(before.height);
      expect(after.reserved).toBe(true);
      expect(after.width).toBeGreaterThanOrEqual(after.reaches[0]! + RESERVE + 24 - 1);
      expect(after.width).toBeLessThanOrEqual(after.reaches[0]! + RESERVE + 24 + 1);
      expect(after.metaInside).toBe(true);
      expect(after.overlap).toBe(0);
      expect(Math.abs(after.right - after.columnRight)).toBeLessThanOrEqual(0.5);
    }
  });

  test("a wrapped sentence keeps its lines and reaches, its last line leaving the meta line's blank", async () => {
    const sentence = "hello world again alpha bravo gamma word term exit";
    const { before, after } = await laid(rightBubbleOf(sentence));

    expect(before.lines).toBeGreaterThan(1);
    expect(after.lines).toBe(before.lines);
    expect(after.reaches).toEqual(before.reaches);
    expect(after.reserved).toBe(true);
    expect(after.overlap).toBe(0);
    expect(after.metaInside).toBe(true);
    expect(after.reaches.at(-1)!).toBeLessThanOrEqual(after.width - 24 - RESERVE + 1);
    expect(Math.abs(after.right - after.columnRight)).toBeLessThanOrEqual(0.5);
  });
});
