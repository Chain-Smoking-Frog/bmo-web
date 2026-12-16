import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, BrowserContext } from "playwright-core";

// A voice note's bubble (docs/web.md, the room screen's sound messages): the recording's length beside its player, the
// words heard in it under the player, and one line where it could not be heard. It drives the console given in
// BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up, serving the room's messages through the page's
// own route.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "voice-transcript", password: "fixture-password-2361" };
const CHAT = -9_000_000_000_099;
const NOW = 1_800_000_000_000;

function voice(messageId: number, over: Record<string, unknown>): Record<string, unknown> {
  return {
    chatId: CHAT,
    messageId: String(messageId),
    senderId: 1,
    senderName: "owner",
    sentAt: NOW - messageId,
    text: "",
    imagePath: null,
    replyToMessageId: null,
    agent: false,
    attachments: [{ id: 0, kind: "audio", name: "voice.ogg", bytes: 1_024, type: "audio/ogg", available: true }],
    transcript: null,
    voiceSeconds: null,
    voiceState: null,
    ...over
  };
}

// A caption whose last line runs to the bubble's trailing edge, so the meta line laid over the
// bubble's trailing foot covers its end.
const LONG_CAPTION = "a voice note whose heard words run long enough that their last line reaches the bubble's trailing edge and the send time would stand over them were no blank kept there for it";
const HEARD = voice(9_201, { transcript: "the deploy is held until dawn", voiceSeconds: 7, voiceState: "heard" });
const FAILED = voice(9_202, { voiceSeconds: 4, voiceState: "failed" });
const LONG = voice(9_203, { transcript: LONG_CAPTION, voiceSeconds: 24, voiceState: "heard" });

let browser: Browser | null = null;
let cookie = "";

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ACCOUNT) });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

async function open(width: number, height: number): Promise<BrowserContext> {
  const context = await browser!.newContext({ viewport: { width, height }, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route(new RegExp(`/api/rooms/${CHAT}/messages(\\?|$)`), (route) => route.fulfill({ json: { messages: [HEARD, FAILED, LONG], judgements: [], hasMore: false } }));

  return context;
}

describe.skipIf(!origin || !touchReady())("a voice note's bubble", () => {
  for (const [width, height] of [[1280, 900], [360, 780]] as const) {
    test(`stands the length, the words and the failed line at ${width}`, async () => {
      const context = await open(width, height);
      const page = await context.newPage();

      try {
        await page.goto(`${origin}/rooms/${CHAT}`, { waitUntil: "domcontentloaded" });
        await page.locator('[data-message="m9201"] [data-transcript]').waitFor({ timeout: 30_000 });

        expect((await page.locator('[data-message="m9201"] [data-transcript]').innerText()).trim()).toBe("the deploy is held until dawn");
        expect(await page.locator('[data-message="m9201"] [data-voice-seconds]').innerText()).toBe("00:07");
        await page.locator('[data-message="m9202"] [data-voice-failed]').waitFor({ timeout: 10_000 });
        expect((await page.locator('[data-message="m9202"] [data-voice-failed]').innerText()).trim()).toBe(wording("room.label.voice_failed"));
        expect(await page.locator("[data-transcript]").count()).toBe(2);
        await page.screenshot({ path: `/tmp/voice-transcript-${width}.png` });
      } finally {
        await context.close();
      }
    }, 120_000);
  }

  // The heard words stand under the player, and the meta line lies over the bubble's trailing foot:
  // it moves neither the caption's lines nor its height, and stands inside the bubble's right-bottom
  // corner (docs/web.md, the room screen's sound section and the meta line).
  for (const [width, height] of [[1280, 900], [360, 780]] as const) {
    test(`lays the meta line over a long caption's trailing foot without moving its lines at ${width}`, async () => {
      const context = await open(width, height);
      const page = await context.newPage();

      try {
        await page.goto(`${origin}/rooms/${CHAT}`, { waitUntil: "domcontentloaded" });
        await page.locator('[data-message="m9203"] [data-transcript]').waitFor({ timeout: 30_000 });

        const read = await page.evaluate(() => {
          const message = document.querySelector('[data-message="m9203"]')!;
          const bubble = message.querySelector("[data-bubble]")!;
          const words = message.querySelector("[data-transcript]")!;
          const meta = message.querySelector<HTMLElement>("[data-meta]")!;
          const snapshot = () => {
            const box = bubble.getBoundingClientRect();
            const wordBox = words.getBoundingClientRect();
            const metaBox = meta.getBoundingClientRect();
            // The lines the caption's letters stand on, read off their text alone.
            const walker = document.createTreeWalker(words, NodeFilter.SHOW_TEXT);
            const feet = new Map<number, number>();

            for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
              const range = document.createRange();

              range.selectNodeContents(node);

              for (const line of range.getClientRects()) {
                if (line.width === 0) {
                  continue;
                }

                const foot = Math.round(line.bottom - wordBox.top);

                feet.set(foot, Math.max(feet.get(foot) ?? 0, Math.round(line.right - wordBox.left)));
              }
            }

            return {
              bubble: { left: box.left, right: box.right, top: box.top, bottom: box.bottom, height: box.height },
              wordHeight: wordBox.height,
              lines: [...feet].sort(([one], [other]) => one - other).map(([foot, reach]) => `${foot}:${reach}`),
              meta: { left: metaBox.left, right: metaBox.right, top: metaBox.top, bottom: metaBox.bottom }
            };
          };
          const shown = snapshot();
          const sound = message.querySelector("[data-sound]")!;
          const trail = message.querySelector<HTMLElement>("[data-trail-room]");
          const controls = [...sound.querySelectorAll("button, a")].map((control) => control.getBoundingClientRect());
          const shownMeta = shown.meta;
          const covered = controls.filter(
            (box) =>
              box.right > shownMeta.left + 0.5 &&
              box.left < shownMeta.right - 0.5 &&
              box.bottom > shownMeta.top + 0.5 &&
              box.top < shownMeta.bottom - 0.5
          ).length;

          meta.style.display = "none";

          const hidden = snapshot();

          meta.style.display = "";

          const { bubble: box, meta: metaBox } = shown;

          return {
            inside:
              metaBox.left >= box.left - 0.5 &&
              metaBox.right <= box.right + 0.5 &&
              metaBox.top >= box.top - 0.5 &&
              metaBox.bottom <= box.bottom + 0.5,
            rightInset: box.right - metaBox.right,
            bottomInset: box.bottom - metaBox.bottom,
            overWords: metaBox.left < words.getBoundingClientRect().right && metaBox.top < words.getBoundingClientRect().bottom,
            sameLines: JSON.stringify(shown.lines) === JSON.stringify(hidden.lines),
            sameHeight: shown.bubble.height === hidden.bubble.height && shown.wordHeight === hidden.wordHeight,
            lineCount: shown.lines.length,
            lines: shown.lines,
            hiddenLines: hidden.lines,
            height: shown.bubble.height,
            hiddenHeight: hidden.bubble.height,
            controls: controls.length,
            covered,
            trailWidth: trail === null ? 0 : trail.getBoundingClientRect().width,
            metaWidth: metaBox.right - metaBox.left
          };
        });

        expect(read.inside).toBe(true);
        expect(Math.abs(read.rightInset - 12)).toBeLessThanOrEqual(1);
        expect(Math.abs(read.bottomInset - 8)).toBeLessThanOrEqual(1);
        expect(read.overWords).toBe(true);
        expect({ lines: read.lines, height: read.height }).toEqual({ lines: read.hiddenLines, height: read.hiddenHeight });
        expect(read.sameLines).toBe(true);
        expect(read.sameHeight).toBe(true);
        expect(read.lineCount).toBeGreaterThan(1);
        // The player's buttons stand clear of the meta line through the trailing room it keeps.
        expect(read.controls).toBeGreaterThanOrEqual(3);
        expect(read.covered).toBe(0);
        expect(read.trailWidth).toBeGreaterThan(0);
        expect(read.trailWidth).toBeGreaterThanOrEqual(read.metaWidth - 1);
        await page.screenshot({ path: `/tmp/voice-transcript-long-${width}.png` });
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
