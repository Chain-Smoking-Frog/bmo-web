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
const textSource = await Bun.file(new URL("../../apps/web/app/components/TelegramText.vue", import.meta.url)).text();
const textRules = textSource.slice(textSource.lastIndexOf("<style>") + "<style>".length, textSource.lastIndexOf("</style>"));

const ready = touchReady();
const built = ready ? await Bun.build({ entrypoints: [new URL("../../apps/web/app/domain/bubble-fit.ts", import.meta.url).pathname], target: "browser" }) : null;
const script = built === null ? "" : (await Promise.all(built.outputs.map((output) => output.text()))).join("\n");

const ROOM = 52;
const RESERVE = ROOM + 8;
const style = `
  :root { --spacing: 0.25rem; --chat-meta-gap: 4px; --chat-meta-line: 20px; --bubble: rgb(34, 51, 68); --ui-bg-elevated: rgb(60, 80, 100); --ui-bg-accented: rgb(80, 100, 120); }
  *, ::before, ::after { box-sizing: border-box; }
  body { margin: 0; font: 16px/24px monospace; }
  .tg-message { white-space: pre-wrap; }
  .tg-quote-mark { width: 16px; height: 16px; }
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
  ${textRules}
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
  await page.addScriptTag({ type: "module", content: `${script}\nwindow.fit = { fitBubbles, keepFitted };` });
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

// A formatted message as TelegramText lays one with an expandable quote: words, the quote, and words after it.
const quoteBubbleOf = (after: string, held = "held") =>
  `<div data-bubble><div class="body"><div data-words><div class="tg-message"><span>one two\nthree\n</span><blockquote class="tg-quote tg-quote--press tg-quote--closed" data-meta-apart><span>${Array.from({ length: 8 }, (_, at) => `${held} ${at + 1}`).join("\n")}</span><span class="tg-quote-mark"></span></blockquote>${after === "" ? "" : `<span>${after}</span>`}</div></div><div data-meta></div></div></div>`;

interface Quoted {
  width: number;
  // The room between the foot of the last line or box shown and the foot of the words.
  spare: number;
  quoteWidth: number;
  wordsWidth: number;
  // How many lines the quote's words were laid on, those cut from sight among them.
  quoteLines: number;
  // How many lines in sight overlap the meta line's box.
  overlap: number;
}

// The quote bubble fitted closed, then opened and fitted again.
async function quoted(html: string): Promise<{ closed: Quoted; open: Quoted }> {
  return page.evaluate((markup) => {
    document.querySelector("main")!.innerHTML = markup;

    const bubble = document.querySelector<HTMLElement>("[data-bubble]")!;
    const scope: Window & { fit?: { fitBubbles: (bubbles: HTMLElement[]) => void } } = window;
    const fitted = (): Quoted => {
      scope.fit!.fitBubbles([bubble]);

      const words = bubble.querySelector<HTMLElement>("[data-words]")!.getBoundingClientRect();
      const quote = bubble.querySelector<HTMLElement>("blockquote")!;
      const box = quote.getBoundingClientRect();
      const cut = quote.classList.contains("tg-quote--closed") ? box.bottom - Number.parseFloat(getComputedStyle(quote).paddingBottom) : Infinity;
      const meta = bubble.querySelector<HTMLElement>("[data-meta]")!.getBoundingClientRect();
      const range = document.createRange();
      const lines = [...bubble.querySelectorAll("[data-words] span")].flatMap((span) => {
        range.selectNodeContents(span);

        return [...range.getClientRects()].filter((line) => line.width > 0 && (!quote.contains(span) || line.top < cut));
      });

      return {
        width: bubble.getBoundingClientRect().width,
        spare: words.bottom - Math.max(box.bottom, ...lines.filter((line) => line.top > box.bottom).map((line) => line.bottom)),
        quoteWidth: box.width,
        wordsWidth: words.width,
        quoteLines: (range.selectNodeContents(quote.querySelector("span")!), new Set([...range.getClientRects()].filter((line) => line.width > 0).map((line) => Math.round(line.bottom))).size),
        overlap: lines.filter(
          (line) => line.right > meta.left + 0.5 && line.left < meta.right - 0.5 && line.bottom > meta.top + 0.5 && line.top < meta.bottom - 0.5
        ).length
      };
    };
    const closed = fitted();

    bubble.querySelector("blockquote")!.classList.remove("tg-quote--closed");

    return { closed, open: fitted() };
  }, html);
}

// The meta line's row, rounded up, and the gap kept clear above it.
const META_ROW = 21 + 8;

describe.skipIf(!ready)("a bubble holding an expandable quote", () => {
  test("ends at its last shown line and its quote fills the words' width, closed or open", async () => {
    // The quote's own foot margin, the most that may stand under the last thing shown.
    const margin = 4;

    // The last holds the bubble's longest line inside the quote, which keeps room after it.
    for (const [after, held] of [[LONG, "held"], ["end", "held"], ["", "held"], ["end", "held in quote"]] as const) {
      const { closed, open } = await quoted(quoteBubbleOf(after, held));

      for (const state of [closed, open]) {
        // A quote ending the words holds the meta line in a row of its own under it.
        expect(state.spare).toBeLessThanOrEqual(margin + (after === "" ? META_ROW : 0) + 0.5);
        expect(Math.abs(state.quoteWidth - state.wordsWidth)).toBeLessThanOrEqual(0.5);
        expect(state.overlap).toBe(0);
        expect(state.quoteLines).toBe(8);
      }

      expect(closed.width).toBe(open.width);
    }
  });
});

// The boxes of their own the words may hold, which would narrow beside a float standing next to them: a code
// block, a table's scrolling box and a card laid out as a column.
const ROW = "abcdefghij klmnopqr";
const BOXES = {
  code: `<pre class="tg-pre" data-language="python">${ROW}\n${ROW}</pre>`,
  // A line wider than the bubble, scrolled inside its box, and lines too short to reach the meta line.
  wide: `<pre class="tg-pre" data-language="python">${ROW} ${ROW} ${ROW}\n${ROW}</pre>`,
  brief: `<pre class="tg-pre" data-language="python">${ROW}\nx</pre>`,
  plain: `<pre class="tg-pre" data-language="text">${ROW}\n${ROW}</pre>`,
  table: `<div style="overflow-x: auto"><table><tr><td>${ROW}</td></tr></table></div>`,
  card: `<div style="display: flex; flex-direction: column"><span>${ROW}</span></div>`
};

describe.skipIf(!ready)("a bubble holding a box of its own", () => {
  test("keeps the box as wide as the words, with the meta line clear of its letters", async () => {
    for (const [name, box] of Object.entries(BOXES)) {
      for (const after of [LONG, "end", ""]) {
        const found = await page.evaluate((markup) => {
          document.querySelector("main")!.innerHTML = markup;

          const bubble = document.querySelector<HTMLElement>("[data-bubble]")!;
          const scope: Window & { fit?: { fitBubbles: (bubbles: HTMLElement[]) => void } } = window;

          scope.fit!.fitBubbles([bubble]);

          const words = bubble.querySelector<HTMLElement>("[data-words]")!;
          const inner = words.querySelector<HTMLElement>(".tg-message > pre, .tg-message > div")!;
          const meta = bubble.querySelector<HTMLElement>("[data-meta]")!.getBoundingClientRect();
          const range = document.createRange();
          const walker = document.createTreeWalker(words, NodeFilter.SHOW_TEXT);
          const lines: DOMRect[] = [];

          for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
            range.selectNodeContents(node);
            lines.push(...[...range.getClientRects()].filter((line) => line.width > 0));
          }

          return {
            // Whether the meta line stands over the box.
            covered: meta.top < inner.getBoundingClientRect().bottom - 0.5,
            short: words.getBoundingClientRect().width - inner.getBoundingClientRect().width,
            // Room under both the last line and the box: the meta line's own row, rounded up to a whole pixel, at most.
            spare: words.getBoundingClientRect().bottom - Math.max(inner.getBoundingClientRect().bottom, ...lines.map((line) => line.bottom)),
            overlap: lines.filter(
              (line) => line.right > meta.left + 0.5 && line.left < meta.right - 0.5 && line.bottom > meta.top + 0.5 && line.top < meta.bottom - 0.5
            ).length
          };
        }, `<div data-bubble><div class="body"><div data-words><div class="tg-message">${box}${after === "" ? "" : `<span>${after}</span>`}</div></div><div data-meta></div></div></div>`);

        expect({ name, after, short: Math.round(found.short), overlap: found.overlap, covered: found.covered }).toEqual({ name, after, short: 0, overlap: 0, covered: false });
        expect(found.spare).toBeLessThanOrEqual(after === "" ? 29 : 4.5);
      }
    }
  });
});

interface Probed {
  metaTop: number;
  quoteFoot: number;
  // How many letter boxes in sight, and whether the fold's chevron, stand under the meta line.
  letterHits: number;
  markHit: boolean;
  // The bubble's height past the foot of its last letter: the bubble's padding and what stands under the words.
  below: number;
  width: number;
  height: number;
  fade: string;
  fadeContent: string;
}

// The bubble fitted, and every letter and mark checked against the meta line it ended up standing under.
async function probe(markup: string, options: { wide: boolean; open: boolean }): Promise<Probed> {
  return page.evaluate(
    ({ html, wide, open }) => {
      document.querySelector("main")!.innerHTML = html;

      const bubble = document.querySelector<HTMLElement>("[data-bubble]")!;
      const quote = bubble.querySelector<HTMLElement>("blockquote");
      const scope: Window & { fit?: { fitBubbles: (bubbles: HTMLElement[]) => void } } = window;

      if (wide) {
        bubble.style.maxWidth = "560px";
      }

      if (open) {
        quote?.classList.remove("tg-quote--closed");
      }

      scope.fit!.fitBubbles([bubble]);

      const meta = bubble.querySelector<HTMLElement>("[data-meta]")!.getBoundingClientRect();
      const quoteBox = quote?.getBoundingClientRect() ?? null;
      const cut = quote !== null && quote.classList.contains("tg-quote--closed") ? quoteBox!.bottom - Number.parseFloat(getComputedStyle(quote).paddingBottom) : Infinity;
      const touches = (box: DOMRect): boolean => box.width > 0 && box.height > 0 && box.right > meta.left + 0.5 && box.left < meta.right - 0.5 && box.bottom > meta.top + 0.5 && box.top < meta.bottom - 0.5;
      const range = document.createRange();
      const walker = document.createTreeWalker(bubble.querySelector("[data-words]")!, NodeFilter.SHOW_TEXT);
      const letters: DOMRect[] = [];

      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        range.selectNodeContents(node);
        letters.push(...[...range.getClientRects()].filter((box) => box.width > 0 && !(quote?.contains(node) && box.top >= cut)));
      }

      const mark = bubble.querySelector<HTMLElement>(".tg-quote-mark");
      const after = quote === null ? null : getComputedStyle(quote, "::after");

      return {
        metaTop: meta.top,
        quoteFoot: quoteBox?.bottom ?? 0,
        letterHits: letters.filter(touches).length,
        markHit: mark !== null && touches(mark.getBoundingClientRect()),
        below: bubble.getBoundingClientRect().bottom - Math.max(...letters.map((box) => box.bottom)),
        width: bubble.getBoundingClientRect().width,
        height: bubble.getBoundingClientRect().height,
        fade: after?.backgroundImage ?? "",
        fadeContent: after?.content ?? ""
      };
    },
    { html: markup, ...options }
  );
}

describe.skipIf(!ready)("the meta line standing clear of the last line", () => {
  test("a quote ending the words holds the meta line in a row under it, folded or open, at a phone and a wide bubble", async () => {
    const held = KO.quoted;

    for (const wide of [false, true]) {
      for (const open of [false, true]) {
        const found = await probe(quoteBubbleOf("", held), { wide, open });

        expect({ wide, open, hits: found.letterHits, mark: found.markHit }).toEqual({ wide, open, hits: 0, mark: false });
        expect(found.metaTop).toBeGreaterThanOrEqual(found.quoteFoot - 0.5);
      }
    }
  });

  test("a quote followed by words keeps the meta line beside the last line", async () => {
    for (const open of [false, true]) {
      const found = await probe(quoteBubbleOf("end"), { wide: false, open });

      expect({ open, hits: found.letterHits, mark: found.markHit }).toEqual({ open, hits: 0, mark: false });
      expect(found.metaTop).toBeLessThan(found.quoteFoot + 24);
      expect(found.below).toBeLessThanOrEqual(8 + 4.5);
    }
  });

  test("a last run that cannot break and cannot stand beside the meta line goes to a row of its own", async () => {
    // Wider than the room beside the meta line at the bubble's widest, narrower than its whole inner room.
    for (const run of ["a".repeat(20), KO.nowrap_run]) {
      const found = await probe(bubbleOf(`one two three four <span style="white-space: nowrap">${run}</span>`), { wide: false, open: false });

      expect({ run, hits: found.letterHits }).toEqual({ run, hits: 0 });
      expect(found.width).toBeLessThanOrEqual(240 + 0.5);
      // The bubble's padding, the two lines of the words, and the meta line's row and its gap under them.
      expect(found.height).toBeLessThanOrEqual(16 + 2 * 24 + 20 + 1);
    }
  });

  test("a folded quote fades at its foot and an open one does not", async () => {
    const closed = await probe(quoteBubbleOf("end"), { wide: false, open: false });
    const open = await probe(quoteBubbleOf("end"), { wide: false, open: true });

    expect(closed.fade).toContain("linear-gradient");
    expect(open.fade).toBe("none");
    expect(open.fadeContent).toBe("none");
  });
});

// A box ending the words, with the meta line's row under it.
const endedBy = (box: string) => `<div data-bubble><div class="body"><div data-words><div class="tg-message">${box}</div></div><div data-meta></div></div></div>`;

describe.skipIf(!ready)("the gap under a box ending the words", () => {
  test("the meta line stands 8px clear under every box and a quote, folded or open, narrow or wide", async () => {
    const quote = quoteBubbleOf("", "held");

    for (const [name, markup] of [...Object.entries(BOXES).map(([key, box]) => [key, endedBy(box)] as const), ["quote", quote] as const]) {
      for (const wide of [false, true]) {
        for (const open of [false, true]) {
          const gap = await page.evaluate(
            ({ html, wide: wideOne, open: openOne }) => {
              document.querySelector("main")!.innerHTML = html;

              const bubble = document.querySelector<HTMLElement>("[data-bubble]")!;
              const scope: Window & { fit?: { fitBubbles: (bubbles: HTMLElement[]) => void } } = window;

              if (wideOne) {
                bubble.style.maxWidth = "560px";
              }

              if (openOne) {
                bubble.querySelector("blockquote")?.classList.remove("tg-quote--closed");
              }

              scope.fit!.fitBubbles([bubble]);

              const inner = bubble.querySelector<HTMLElement>(".tg-message > *:last-child")!;

              return bubble.querySelector<HTMLElement>("[data-meta]")!.getBoundingClientRect().top - inner.getBoundingClientRect().bottom;
            },
            { html: markup, wide, open }
          );

          expect({ name, wide, open, gap: gap >= 8 && gap <= 9 }).toEqual({ name, wide, open, gap: true });
        }
      }
    }
  });
});

const LONG_AFTER = Array.from({ length: 30 }, (_, at) => `word${at}`).join(" ");

describe.skipIf(!ready)("a bubble kept fitted while a fold opens and shuts", () => {
  test("returns to its first width and height every time it is folded again", async () => {
    for (const after of ["", "end", LONG_AFTER]) {
      for (const max of [240, 560]) {
        const sizes = await page.evaluate(
          async ({ html, limit }) => {
            document.querySelector("main")!.innerHTML = html;

            const bubble = document.querySelector<HTMLElement>("[data-bubble]")!;
            const scope: Window & { fit?: { keepFitted: (bubble: HTMLElement, fitted: () => boolean) => { fit: () => void } } } = window;
            const frames = async (): Promise<void> => {
              for (let count = 0; count < 4; count += 1) {
                await new Promise((resolve) => requestAnimationFrame(resolve));
              }
            };
            const size = (): string => `${bubble.getBoundingClientRect().width}x${bubble.getBoundingClientRect().height}`;
            const quote = bubble.querySelector("blockquote")!;
            const found: string[] = [];

            bubble.style.maxWidth = `${limit}px`;
            scope.fit!.keepFitted(bubble, () => true).fit();
            await frames();
            found.push(size());

            for (let round = 0; round < 2; round += 1) {
              quote.classList.remove("tg-quote--closed");
              await frames();
              found.push(size());
              quote.classList.add("tg-quote--closed");
              await frames();
              found.push(size());
            }

            return found;
          },
          { html: quoteBubbleOf(after), limit: max }
        );

        expect({ after, max, shut: [sizes[0], sizes[2], sizes[4]] }).toEqual({ after, max, shut: [sizes[0], sizes[0], sizes[0]] });
        expect(sizes[1]).not.toBe(sizes[0]);
      }
    }
  });

  test("returns to its first width and height every time a paragraph comes and goes", async () => {
    for (const max of [240, 560]) {
      const sizes = await page.evaluate(
        async ({ html, limit, extra }) => {
          document.querySelector("main")!.innerHTML = html;

          const bubble = document.querySelector<HTMLElement>("[data-bubble]")!;
          const scope: Window & { fit?: { keepFitted: (bubble: HTMLElement, fitted: () => boolean) => { fit: () => void } } } = window;
          const frames = async (): Promise<void> => {
            for (let count = 0; count < 4; count += 1) {
              await new Promise((resolve) => requestAnimationFrame(resolve));
            }
          };
          const size = (): string => `${bubble.getBoundingClientRect().width}x${bubble.getBoundingClientRect().height}`;
          const words = bubble.querySelector("[data-words]")!;
          const found: string[] = [];

          bubble.style.maxWidth = `${limit}px`;
          scope.fit!.keepFitted(bubble, () => true).fit();
          await frames();
          found.push(size());

          for (let round = 0; round < 2; round += 1) {
            const paragraph = document.createElement("p");

            paragraph.textContent = extra;
            words.append(paragraph);
            await frames();
            found.push(size());
            paragraph.remove();
            await frames();
            found.push(size());
          }

          return found;
        },
        { html: quoteBubbleOf("end"), limit: max, extra: LONG_AFTER }
      );

      expect({ max, gone: [sizes[2], sizes[4]] }).toEqual({ max, gone: [sizes[0], sizes[0]] });
      expect(sizes[1]).not.toBe(sizes[0]);
    }
  });
});

describe.skipIf(!ready)("fitting again a conversation standing at its foot", () => {
  test("keeps every row's height and the scroll where it stood, and leaves no height held", async () => {
    const moved = await page.evaluate(() => {
      const ended = `<div data-bubble><div class="body"><div data-words><p>one two three</p><pre>code</pre></div><div data-meta></div></div></div>`;
      const plain = `<div data-bubble><div class="body"><div data-words><p>hi</p></div><div data-meta></div></div></div>`;
      const rows = Array.from({ length: 12 }, (_, index) => `<div data-row>${index % 2 === 0 ? ended : plain}</div>`).join("");

      document.querySelector("main")!.innerHTML = `<div id="box" style="height:300px;overflow-y:auto;overflow-anchor:none;width:360px">${rows}</div>`;

      const box = document.querySelector<HTMLElement>("#box")!;
      const bubbles = [...box.querySelectorAll<HTMLElement>("[data-bubble]")];
      const scope: Window & { fit?: { fitBubbles: (bubbles: HTMLElement[]) => void } } = window;
      const heights = (): number[] => [...box.querySelectorAll<HTMLElement>("[data-row]")].map((row) => row.getBoundingClientRect().height);

      scope.fit!.fitBubbles(bubbles);
      box.scrollTop = box.scrollHeight;

      const top = box.scrollTop;
      const before = heights();

      scope.fit!.fitBubbles(bubbles);

      return {
        top,
        after: box.scrollTop,
        same: heights().every((height, index) => height === before[index]),
        foot: box.scrollHeight - box.clientHeight - box.scrollTop,
        held: [...box.querySelectorAll<HTMLElement>("[data-row]")].filter((row) => row.style.minHeight !== "").length,
        reserved: box.querySelectorAll("[data-meta-reserve]").length
      };
    });

    expect(moved.reserved).toBeGreaterThan(0);
    expect(moved.top).toBeGreaterThan(0);
    expect(moved.after).toBe(moved.top);
    expect(moved.same).toBe(true);
    expect(moved.foot).toBeLessThanOrEqual(1);
    expect(moved.held).toBe(0);
  });
});
