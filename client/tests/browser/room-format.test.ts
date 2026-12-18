import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser } from "playwright-core";

// What a person's message sent with Telegram formatting stands as in a room (docs/web.md, 「Telegram
// formatting」): the inline styles, a spoiler that uncovers on a press, a text link and a bare address, a pre
// block, a plain and an expandable quote, and inline URL buttons under the words. The harness browser-console.ts
// seeds those messages into MEDIA_CHAT (ids 8, 9, 10, 33, 34, 35, 36 → rows m8, m9, m10, m33, m34, m35, m36); it drives the console that
// harness stands up, so the suite skips this where no console is served.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "pictures", password: "fixture-password-2262" };
const MEDIA_CHAT = 44;

let browser: Browser | null = null;
let cookie = "";

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ACCOUNT) });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  browser = await chromium.launch({ args: ["--use-angle=swiftshader"] });
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

// The styles the browser ends up drawing for one selector inside a row, and what it holds.
async function drawn(page: import("playwright-core").Page, selector: string) {
  return page.evaluate((one) => {
    const element = document.querySelector(one);

    if (element === null) return null;

    const style = getComputedStyle(element);

    return {
      text: element.textContent ?? "",
      weight: style.fontWeight,
      face: style.fontStyle,
      line: style.textDecorationLine,
      family: style.fontFamily,
      mono: element.tagName === "CODE" || /mono/i.test(style.fontFamily)
    };
  }, selector);
}

describe.skipIf(!origin || !touchReady())("a message's formatting", () => {
  test("stands its inline styles, code, spoiler and links as the chat sent them", async () => {
    const context = await browser!.newContext({ viewport: { width: 1280, height: 1400 }, serviceWorkers: "block" });
    const at = cookie.indexOf("=");

    await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

    try {
      const page = await context.newPage();

      await page.goto(`${origin}/rooms/${MEDIA_CHAT}`, { waitUntil: "load" });
      await page.locator('[data-message="m8"] [data-words]').first().waitFor({ timeout: 30_000 });

      // Each style lands on its own word, and a bare address stands as a link beside the entity's own.
      expect(await drawn(page, '[data-message="m8"] .tg-quote')).toBeNull();
      expect(await drawn(page, '[data-message="m8"] .font-semibold')).toMatchObject({ text: "bold", weight: "600" });
      expect(await drawn(page, '[data-message="m8"] .italic')).toMatchObject({ text: "italic", face: "italic" });
      expect(await drawn(page, '[data-message="m8"] .underline')).toMatchObject({ text: "under", line: "underline" });
      expect(await drawn(page, '[data-message="m8"] .line-through')).toMatchObject({ text: "strike", line: "line-through" });
      expect((await drawn(page, '[data-message="m8"] .tg-code'))!.mono).toBe(true);

      // A text link opens its entity's address in a new tab; the bare web address opens its own.
      const entity = page.locator('[data-message="m8"] a[href="https://example.org/format"]');

      expect(await entity.innerText()).toBe("docs");
      expect(await entity.getAttribute("target")).toBe("_blank");
      expect(await entity.getAttribute("rel")).toContain("noopener");
      // The same message carries the bare web address of its words as a link beside the entity's, the address itself
      // standing in the words and its preview card below them (docs/web.md, the link and link-preview rules).
      expect(await page.locator('[data-message="m8"] [data-words] a[href="https://plain.example"]').count()).toBe(1);

      // A spoiler stands covered — its words held out of the reading — and uncovers on a press.
      const spoiler = page.locator('[data-message="m8"] .tg-spoiler');

      expect(await spoiler.getAttribute("aria-pressed")).toBe("false");
      expect(await spoiler.evaluate((one) => getComputedStyle(one).backgroundColor)).not.toBe("rgba(0, 0, 0, 0)");
      expect(await spoiler.evaluate((one) => getComputedStyle(one.querySelector(".tg-spoiler-words")!).filter)).toContain("blur");
      await spoiler.click();
      expect(await spoiler.getAttribute("aria-pressed")).toBe("true");
      expect(await spoiler.evaluate((one) => getComputedStyle(one.querySelector(".tg-spoiler-words")!).filter)).toBe("none");
    } finally {
      await context.close();
    }
  }, 120_000);

  test("stands a pre as a block of monospace, and a quote with its rule and an expandable one that opens", async () => {
    const context = await browser!.newContext({ viewport: { width: 1280, height: 1400 }, serviceWorkers: "block" });
    const at = cookie.indexOf("=");

    await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

    try {
      const page = await context.newPage();

      await page.goto(`${origin}/rooms/${MEDIA_CHAT}`, { waitUntil: "load" });
      await page.locator('[data-message="m9"] pre.tg-pre').first().waitFor({ timeout: 30_000 });

      // The pre is a block of the monospace face holding both code lines, and the plain words around it stay normal.
      const pre = await drawn(page, '[data-message="m9"] pre.tg-pre');

      expect(pre!.mono).toBe(true);
      expect(pre!.text).toContain("let x = 1");
      expect(pre!.text).toContain("y = 2");

      // A plain quote stands under its leading rule; the expandable one starts closed and opens on a press.
      const quoted = page.locator('[data-message="m10"] blockquote.tg-quote:not(.tg-quote--press)');

      expect((await quoted.innerText()).replace(/\s+/g, " ").trim()).toBe("quoted one quoted two");
      expect(await quoted.evaluate((one) => parseFloat(getComputedStyle(one).borderInlineStartWidth))).toBeGreaterThanOrEqual(2);

      const expandable = page.locator('[data-message="m10"] blockquote.tg-quote--press');

      expect(await expandable.getAttribute("aria-expanded")).toBe("false");
      expect(await expandable.evaluate((one) => parseFloat(getComputedStyle(one).borderInlineStartWidth))).toBeGreaterThanOrEqual(2);
      const closed = await expandable.evaluate((one) => one.getBoundingClientRect().height);

      await expandable.click();
      expect(await expandable.getAttribute("aria-expanded")).toBe("true");
      expect(await expandable.evaluate((one) => one.getBoundingClientRect().height)).toBeGreaterThan(closed);
    } finally {
      await context.close();
    }
  }, 120_000);

  test("stands a message's inline URL buttons under its words as links opening in a new tab", async () => {
    const context = await browser!.newContext({ viewport: { width: 1280, height: 1400 }, serviceWorkers: "block" });
    const at = cookie.indexOf("=");

    await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

    try {
      const page = await context.newPage();

      await page.goto(`${origin}/rooms/${MEDIA_CHAT}`, { waitUntil: "load" });
      await page.locator('[data-message="m33"] [data-buttons] a').first().waitFor({ timeout: 30_000 });

      // Each web button stands as its label linking its address in a new tab; a button opening no web page stands nowhere.
      const buttons = await page.locator('[data-message="m33"] [data-buttons] a').evaluateAll((links) =>
        links.map((link) => ({
          text: link.textContent ?? "",
          href: link.getAttribute("href"),
          target: link.getAttribute("target"),
          rel: link.getAttribute("rel"),
          decoration: getComputedStyle(link).textDecorationLine
        }))
      );

      expect(buttons).toEqual([
        { text: "the first page", href: "https://example.org/buttons/first", target: "_blank", rel: "noopener noreferrer", decoration: "underline" },
        { text: "the second page", href: "https://example.org/buttons/second", target: "_blank", rel: "noopener noreferrer", decoration: "underline" }
      ]);

      // The buttons stand inside the bubble under its words.
      const place = await page.evaluate(() => {
        const row = document.querySelector('[data-message="m33"]')!;
        const words = row.querySelector("[data-words]")!;
        const buttons = row.querySelector("[data-buttons]")!;

        return {
          inBubble: buttons.closest("[data-bubble]") !== null,
          underWords: Boolean(words.compareDocumentPosition(buttons) & Node.DOCUMENT_POSITION_FOLLOWING),
          nonWeb: row.querySelectorAll('a[href^="ftp://"]').length
        };
      });

      expect(place).toEqual({ inBubble: true, underWords: true, nonWeb: 0 });
    } finally {
      await context.close();
    }
  }, 120_000);

  // A Galaxy S25's portrait width: the formatting stays inside the bubble's own width, the pre scrolling within its
  // box rather than pushing the bubble wider (docs/web.md, 「A bubble is as wide as its widest line」).
  test("keeps the formatting inside the bubble at a phone's width", async () => {
    const context = await browser!.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, serviceWorkers: "block" });
    const at = cookie.indexOf("=");

    await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

    try {
      const page = await context.newPage();

      await page.goto(`${origin}/rooms/${MEDIA_CHAT}`, { waitUntil: "load" });
      await page.locator('[data-message="m9"] pre.tg-pre').first().waitFor({ timeout: 30_000 });

      const fits = await page.evaluate(() => {
        const bubble = document.querySelector('[data-message="m9"] [data-bubble]')!;
        const pre = document.querySelector('[data-message="m9"] pre.tg-pre')!;

        return {
          within: pre.getBoundingClientRect().right <= bubble.getBoundingClientRect().right + 1,
          keepsLines: getComputedStyle(pre).whiteSpace.startsWith("pre")
        };
      });

      expect(fits).toEqual({ within: true, keepsLines: true });

      // The inline button links stay inside their bubble and never widen the page.
      await page.locator('[data-message="m33"] [data-buttons] a').first().waitFor({ state: "attached", timeout: 30_000 });
      const buttons = await page.evaluate(() => {
        const row = document.querySelector('[data-message="m33"]')!;
        const bubble = row.querySelector("[data-bubble]")!.getBoundingClientRect();
        const links = [...row.querySelectorAll<HTMLAnchorElement>("[data-buttons] a")];

        return {
          count: links.length,
          within: links.every((link) => link.getBoundingClientRect().right <= bubble.right + 1),
          page: document.documentElement.scrollWidth <= window.innerWidth + 1
        };
      });

      expect(buttons).toEqual({ count: 2, within: true, page: true });

      // The spoiler's hover takes a colour of its own, apart from its rest.
      const cover = await page.locator('[data-message="m8"] .tg-spoiler').evaluate((one) => getComputedStyle(one).backgroundColor);

      await page.locator('[data-message="m8"] .tg-spoiler').hover();
      expect(await page.locator('[data-message="m8"] .tg-spoiler').evaluate((one) => getComputedStyle(one).backgroundColor)).not.toBe(cover);
    } finally {
      await context.close();
    }
  }, 120_000);

  // A long message with a quote that folds: the bubble ends where its words do, and the quote fills their width,
  // closed or open.
  test("ends a long message's bubble at its words, its expandable quote as wide as they are", async () => {
    const at = cookie.indexOf("=");

    for (const viewport of [{ width: 360, height: 780 }, { width: 1280, height: 1400 }]) {
      const context = await browser!.newContext({ viewport, isMobile: viewport.width < 640, hasTouch: viewport.width < 640, serviceWorkers: "block" });

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/rooms/${MEDIA_CHAT}`, { waitUntil: "load" });

        const quote = page.locator('[data-message="m34"] blockquote.tg-quote--press');

        await quote.waitFor({ timeout: 30_000 });

        const read = () =>
          page.evaluate(async () => {
            await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));

            const row = document.querySelector('[data-message="m34"]')!;
            const bubble = row.querySelector("[data-bubble]")!.getBoundingClientRect();
            const words = row.querySelector("[data-words]:not([data-name])")!;
            const wordsBox = words.getBoundingClientRect();
            const last = words.querySelector("blockquote ~ span")!;
            const range = document.createRange();

            range.selectNodeContents(last);

            return {
              width: bubble.width,
              footRoom: bubble.bottom - row.querySelector("[data-meta]")!.getBoundingClientRect().bottom,
              padding: Number.parseFloat(getComputedStyle(words.parentElement!).paddingBottom),
              // The room under the last line's letters, within a line's own leading.
              spare: wordsBox.bottom - Math.max(...[...range.getClientRects()].map((line) => line.bottom)),
              leading: Number.parseFloat(getComputedStyle(words).lineHeight) / 2,
              quoteWidth: words.querySelector("blockquote")!.getBoundingClientRect().width,
              wordsWidth: wordsBox.width
            };
          });
        const closed = await read();

        await quote.click();
        expect(await quote.getAttribute("aria-expanded")).toBe("true");

        const open = await read();

        for (const state of [closed, open]) {
          expect(state.footRoom).toBeLessThanOrEqual(state.padding + 0.5);
          expect(state.spare).toBeLessThanOrEqual(state.leading);
          expect(Math.abs(state.quoteWidth - state.wordsWidth)).toBeLessThanOrEqual(0.5);
        }

        expect(closed.width).toBe(open.width);
      } finally {
        await context.close();
      }
    }
  }, 120_000);

  // A note ending in an expandable quote: its fold mark stands in the quote's corner, so the time stands on a row
  // under the quote, clear of every letter and of the mark; a folded quote fades at its foot and an open one does not.
  test("keeps the time clear of the letters and the fold mark of a message ending in its quote, and fades the folded quote", async () => {
    const at = cookie.indexOf("=");

    for (const viewport of [{ width: 360, height: 780 }, { width: 1280, height: 1400 }]) {
      const context = await browser!.newContext({ viewport, isMobile: viewport.width < 640, hasTouch: viewport.width < 640, serviceWorkers: "block" });

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/rooms/${MEDIA_CHAT}`, { waitUntil: "load" });

        const quote = page.locator('[data-message="m35"] blockquote.tg-quote--press');

        await quote.waitFor({ timeout: 30_000 });

        // The fit follows the quote opening or closing a frame later, so the time is read once it has stood under the quote.
        const read = async () => {
          await page.waitForFunction(() => {
            const row = document.querySelector('[data-message="m35"]')!;

            return row.querySelector("[data-meta]")!.getBoundingClientRect().top >= row.querySelector("blockquote")!.getBoundingClientRect().bottom - 0.5;
          });

          return page.evaluate(() => {
            const row = document.querySelector('[data-message="m35"]')!;
            const words = row.querySelector("[data-words]:not([data-name])")!;
            const quote = words.querySelector("blockquote")!;
            const box = quote.getBoundingClientRect();
            const cut = quote.classList.contains("tg-quote--closed") ? box.bottom - Number.parseFloat(getComputedStyle(quote).paddingBottom) : Infinity;
            const range = document.createRange();
            const walker = document.createTreeWalker(words, NodeFilter.SHOW_TEXT);
            const letters: DOMRect[] = [];

            for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
              range.selectNodeContents(node);
              letters.push(...[...range.getClientRects()].filter((line) => line.width > 0 && !(quote.contains(node) && line.top >= cut)));
            }

            const touches = (one: DOMRect, other: DOMRect) =>
              one.right > other.left + 0.5 && one.left < other.right - 0.5 && one.bottom > other.top + 0.5 && one.top < other.bottom - 0.5;
            const clocks = [row.querySelector("[data-clock]")!.getBoundingClientRect(), row.querySelector("[data-meta]")!.getBoundingClientRect()];
            const mark = quote.querySelector(".tg-quote-mark")!.getBoundingClientRect();
            const after = getComputedStyle(quote, "::after");

            return {
              letters: letters.filter((line) => clocks.some((clock) => touches(line, clock))).length,
              mark: clocks.some((clock) => touches(mark, clock)),
              under: clocks[0]!.top >= box.bottom - 0.5,
              fade: after.backgroundImage,
              content: after.content
            };
          });
        };
        const closed = await read();

        await quote.click();
        expect(await quote.getAttribute("aria-expanded")).toBe("true");

        const open = await read();

        for (const state of [closed, open]) {
          expect({ letters: state.letters, mark: state.mark, under: state.under }).toEqual({ letters: 0, mark: false, under: true });
        }

        expect(closed.fade).toContain("linear-gradient");
        expect(open.fade).toBe("none");
        expect(open.content).toBe("none");
      } finally {
        await context.close();
      }
    }
  }, 120_000);

  // A note ending in its quote folds and unfolds twice: the bubble returns to its first size each time it is
  // folded again, and the time stands 8px clear under the quote, folded or open. A note ending in a code block keeps
  // the same gap under the block.
  test("returns the bubble to its first size when a quote is folded again and keeps 8px under a quote and a code block", async () => {
    const at = cookie.indexOf("=");

    for (const viewport of [{ width: 360, height: 780 }, { width: 1280, height: 1400 }]) {
      const context = await browser!.newContext({ viewport, isMobile: viewport.width < 640, hasTouch: viewport.width < 640, serviceWorkers: "block" });

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/rooms/${MEDIA_CHAT}`, { waitUntil: "load" });

        const quote = page.locator('[data-message="m35"] blockquote.tg-quote--press');

        await quote.waitFor({ timeout: 30_000 });
        await page.locator('[data-message="m36"] pre.tg-pre').first().waitFor({ timeout: 30_000 });

        // The gap between the foot of the last box in the words and the time's top.
        const read = async (id: string, box: string) => {
          await page.waitForTimeout(400);

          return page.evaluate(
            ({ message, selector }) => {
              const row = document.querySelector(`[data-message="${message}"]`)!;
              const bubble = row.querySelector("[data-bubble]")!.getBoundingClientRect();

              return {
                size: `${Math.round(bubble.width)}x${Math.round(bubble.height)}`,
                gap: row.querySelector("[data-meta]")!.getBoundingClientRect().top - row.querySelector(selector)!.getBoundingClientRect().bottom
              };
            },
            { message: id, selector: box }
          );
        };
        const first = await read("m35", "blockquote");
        const code = await read("m36", "pre.tg-pre");

        expect(code.gap).toBeGreaterThanOrEqual(8 - 0.5);
        expect(code.gap).toBeLessThanOrEqual(9 + 0.5);
        expect(first.gap).toBeGreaterThanOrEqual(8 - 0.5);
        expect(first.gap).toBeLessThanOrEqual(9 + 0.5);

        for (let round = 0; round < 2; round += 1) {
          await quote.click();
          expect(await quote.getAttribute("aria-expanded")).toBe("true");

          const open = await read("m35", "blockquote");

          expect(open.size).not.toBe(first.size);
          expect(open.gap).toBeGreaterThanOrEqual(8 - 0.5);
          expect(open.gap).toBeLessThanOrEqual(9 + 0.5);

          await quote.click();
          expect(await quote.getAttribute("aria-expanded")).toBe("false");
          expect(await read("m35", "blockquote")).toEqual(first);
        }
      } finally {
        await context.close();
      }
    }
  }, 120_000);
});
