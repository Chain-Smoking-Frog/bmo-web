import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, Page } from "playwright-core";
import KO from "../fixtures/browser/meta-inline.test.ko.json";

// The meta line carrying only its time and marks stands at the bubble's trailing foot on a blank
// kept beside the last line, without taking a line of its own (docs/web.md, the room screen's meta
// line section). It is read on a bubble built to the conversation's measures, carrying the message
// component's own reservation rule and fitted as the console fits it, and the browser says where the
// line and the words ended up.

const source = await Bun.file(new URL("../../apps/web/app/components/RoomMessage.vue", import.meta.url)).text();
const rules = source.slice(source.lastIndexOf("<style>") + "<style>".length, source.lastIndexOf("</style>"));

const ready = touchReady();
const built = ready ? await Bun.build({ entrypoints: [new URL("../../apps/web/app/domain/bubble-fit.ts", import.meta.url).pathname], target: "browser" }) : null;
const script = built === null ? "" : (await Promise.all(built.outputs.map((output) => output.text()))).join("\n");

// A bubble at the conversation's measures: 12px sides, 8px foot, a 16px text on a 24px line, and the
// line laid at the trailing foot as the room lays it, 52px wide.
const ROOM = 52;
const RESERVE = ROOM + 8;
const style = `
  :root { --spacing: 0.25rem; --chat-meta-gap: 4px; --chat-meta-line: 20px; }
  body { margin: 0; font: 16px/24px monospace; }
  [data-bubble] { display: inline-block; width: fit-content; max-width: 240px; }
  .body { position: relative; display: flex; flex-wrap: wrap; align-items: flex-end; padding: 8px 12px; }
  [data-words] { min-width: 0; max-width: 100%; flex-grow: 1; }
  p { margin: 0; white-space: pre-wrap; } ul { margin: 0; padding-left: 20px; }
  [data-meta] { position: absolute; right: 12px; bottom: 8px; width: ${ROOM}px; height: 20px; }
  ${rules}`;

interface Laid {
  bubble: { left: number; right: number; top: number; bottom: number; width: number; height: number };
  words: number;
  // The lines the words' letters stand on, as their foot and reach from the words' corner.
  lines: string[];
  lastReach: number;
  lastFoot: number;
  // How many letter line boxes overlap the meta line's box.
  overlap: number;
  // Whether the meta line's top stands above the last letter line's foot, so they share its row.
  sameRow: boolean;
  reserved: boolean;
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

// The bubble laid and fitted, with or without its meta line; a fixed width lays it without fitting,
// so a line can be read before the reservation is made.
async function laid(words: string, withMeta: boolean, fixedWidth?: number): Promise<Laid> {
  return page.evaluate(
    ([content, metaShown, width]) => {
      const main = document.querySelector("main")!;

      main.innerHTML = `<div data-bubble${width === null ? "" : ` style="width:${width}px"`}><div class="body"><div data-words>${content}</div>${metaShown ? "<span data-meta></span>" : ""}</div></div>`;

      const bubble = main.querySelector<HTMLElement>("[data-bubble]")!;
      const scope: Window & { fit?: { fitBubbles: (bubbles: HTMLElement[]) => void } } = window;

      if (width === null) {
        scope.fit!.fitBubbles([bubble]);
      }

      const frame = bubble.getBoundingClientRect();
      const wordBox = main.querySelector<HTMLElement>("[data-words]")!;
      const words = wordBox.getBoundingClientRect();
      const metaEl = main.querySelector<HTMLElement>("[data-meta]");
      const meta = metaEl === null ? null : metaEl.getBoundingClientRect();
      const feet = new Map<number, number>();
      const lineBoxes: DOMRect[] = [];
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
          lineBoxes.push(line);
        }
      }

      const overlap =
        meta === null
          ? 0
          : lineBoxes.filter(
              (line) =>
                line.right > meta.left + 0.5 && line.left < meta.right - 0.5 && line.bottom > meta.top + 0.5 && line.top < meta.bottom - 0.5
            ).length;
      const lastBottom = Math.max(...lineBoxes.map((line) => line.bottom));
      const lastFoot = Math.round(lastBottom - words.top);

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
        lastReach: feet.get(lastFoot) ?? 0,
        lastFoot,
        overlap,
        sameRow: meta !== null && meta.top < lastBottom - 0.5,
        reserved: wordBox.hasAttribute("data-meta-reserve"),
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
    },
    [words, withMeta, fixedWidth ?? null] as const
  );
}

describe("the blank's rules", () => {
  test("are the message component's unscoped floats, a strut and the blank under it", () => {
    expect(rules).toContain("[data-meta-reserve]::before");
    expect(rules).toContain("float: inline-end");
    expect(rules).toContain("--chat-meta-reserve-width");
    expect(rules).toContain("--chat-meta-reserve-top");
    expect(rules).toContain("--chat-meta-reserve-height");
    expect(rules).toContain("[data-meta-float] {");
    expect(rules).toContain("clear: inline-end");
    expect(source).not.toContain("[data-meta-room]");
    expect(source).not.toContain("var(--chat-meta-room)");
    expect(source).not.toContain("data-meta-inline");
  });
});

const LONG = Array.from({ length: 12 }, () => "word").join(" ");

describe.skipIf(!ready)("a meta line of its time and marks alone", () => {
  test("stands at the bubble's trailing foot, inside the bubble's box", async () => {
    const one = await laid(KO.line_102, true);

    expect(one.meta).not.toBeNull();
    expect(one.meta!.inside).toBe(true);
    expect(Math.abs(one.meta!.rightInset - 12)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(one.meta!.bottomInset - 8)).toBeLessThanOrEqual(0.5);
    // The bubble is wide enough for the words and the blank beside them, so the line does not spill past its leading edge.
    expect(one.meta!.left).toBeGreaterThanOrEqual(one.bubble.left);
    expect(one.bubble.width).toBeGreaterThanOrEqual(RESERVE + 24 - 0.5);
  });

  test("widens a short message by the blank beside its line, keeping its one line and height", async () => {
    for (const words of ["hi", KO.line_102]) {
      const bare = await laid(words, false);
      const covered = await laid(words, true);

      expect(covered.lines).toHaveLength(1);
      expect(covered.lines).toEqual(bare.lines);
      expect(covered.bubble.height).toBe(bare.bubble.height);
      expect(covered.bubble.width - bare.bubble.width).toBeGreaterThanOrEqual(RESERVE - 1);
      expect(covered.bubble.width - bare.bubble.width).toBeLessThanOrEqual(RESERVE + 1);
      expect(covered.overlap).toBe(0);
      expect(covered.meta!.inside).toBe(true);
    }
  });

  test("leaves every letter line clear of the meta line on a long message, shortening the last line where the room is capped", async () => {
    const raw = await laid(LONG, false, 240);
    const covered = await laid(LONG, true);
    const inner = covered.bubble.width - 24;

    expect(covered.reserved).toBe(true);
    expect(covered.meta!.inside).toBe(true);
    expect(covered.overlap).toBe(0);
    expect(covered.bubble.width).toBeLessThanOrEqual(240 + 0.5);
    // The last line stands in the meta line's vertical span, and no separate meta row adds height.
    expect(covered.sameRow).toBe(true);
    expect(Math.abs(covered.bubble.height - (covered.words + 16))).toBeLessThanOrEqual(1);
    // The reservation shortened the last line against the same column without one.
    expect(raw.lastReach).toBeGreaterThan(inner - RESERVE);
    expect(covered.lastReach).toBeLessThanOrEqual(inner - RESERVE + 1);
  });

  test("reserves the blank beside a markdown list's last line too", async () => {
    const content = `<div class="markdown"><ul><li>${KO.line_102}</li><li>${LONG}</li></ul></div>`;
    const covered = await laid(content, true);

    expect(covered.reserved).toBe(true);
    expect(covered.meta!.inside).toBe(true);
    expect(covered.overlap).toBe(0);
    expect(covered.sameRow).toBe(true);
    expect(covered.lastReach).toBeLessThanOrEqual(covered.bubble.width - 24 - RESERVE + 1);
  });
});
