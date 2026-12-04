import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { touchReady } from "./touch";

import type { Browser, Page } from "playwright-core";

// What a turn still running has written stands on its row's token chip and climbs as the stream tells more
// (docs/web.md, 「What one answer spent stands as one figure」): the chip reads the stream's figure with its 「~」,
// and a later report of the same turn moves it up. Read at a desk's width and a phone's.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up, and
// serves the room's stream through the page's own route: the first serving opens the turn and reports what it wrote
// so far, then ends, and the stream the console opens again reports more of the same turn.

const TEST_MS = 120_000;

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "room-thinking", password: "fixture-password-3130" };
const CHAT = 44;
const SPEAKER = { id: null, name: "agent-b" };
const WIDTHS = [
  { width: 1280, height: 900, phone: false },
  { width: 360, height: 780, phone: true }
] as const;

let browser: Browser | null = null;
let cookie = "";

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ACCOUNT) });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  browser = await chromium.launch();
}, TEST_MS);

afterAll(async () => {
  await browser?.close();
}, TEST_MS);

function frame(event: Record<string, unknown>): string {
  return `event: bot\ndata: ${JSON.stringify(event)}\n\n`;
}

function progress(thinkingTokens: number, writtenTokens: number): Record<string, unknown> {
  return {
    phase: "writing",
    tool: null,
    thinkingTokens,
    contextTokens: null,
    cacheReadTokens: null,
    requestId: null,
    spent: null,
    writtenTokens,
    actions: [],
    droppedActions: 0,
    droppedContext: 0,
    said: []
  };
}

// Each serving of the stream: the first opens the turn and tells what it wrote so far, the next tells more. The
// reader takes a bot event only above the id it last read, so the ids climb across the servings.
const SERVINGS = [
  [
    frame({ id: 1, at: 1, type: "run-started", chatId: CHAT, messageId: null, speaker: SPEAKER }),
    frame({ id: 2, at: 1, type: "run-progress", chatId: CHAT, messageId: null, speaker: SPEAKER, progress: progress(200, 300) })
  ],
  [frame({ id: 3, at: 2, type: "run-progress", chatId: CHAT, messageId: null, speaker: SPEAKER, progress: progress(400, 1_800) })]
];

// The running row's token chip's words.
async function chipText(page: Page): Promise<string> {
  const chip = page.locator(`[aria-label^="${wording("room.label.chip_tokens")} "]`).last();

  await chip.waitFor({ timeout: 60_000 });

  return (await chip.innerText()).replace(/\s+/g, "");
}

describe.skipIf(!origin || !touchReady())("a running turn's token chip", () => {
  for (const viewport of WIDTHS) {
    test(`climbs as the stream tells more of what the turn wrote, at ${viewport.width}px`, async () => {
      const context = await browser!.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        isMobile: viewport.phone,
        hasTouch: viewport.phone,
        serviceWorkers: "block",
        reducedMotion: "reduce"
      });
      const at = cookie.indexOf("=");
      let served = 0;
      let release: () => void = () => {};
      const second = new Promise<void>((resolve) => (release = resolve));

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
      await context.route(/\/api\/events(\?|$)/, async (route) => {
        const index = served++;

        // The stream after the second serving stays empty, so the turn stands as the last report left it.
        if (index >= SERVINGS.length) return;
        if (index === 1) await second;

        const body = `event: run\ndata: ${JSON.stringify({ run: "token-chip-run" })}\n\n${SERVINGS[index]!.join("")}`;

        await route.fulfill({ status: 200, contentType: "text/event-stream", body });
      });

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/rooms/${CHAT}`, { waitUntil: "load" });
        await page.waitForFunction((want) => [...document.querySelectorAll<HTMLElement>(`[aria-label^="${want} "]`)].some((one) => one.innerText.replace(/\s+/g, "") === "~500"), wording("room.label.chip_tokens"), { timeout: 60_000 });
        expect(await chipText(page)).toBe("~500");

        // The stream comes back and tells more: the same chip climbs.
        release();
        await page.waitForFunction((want) => [...document.querySelectorAll<HTMLElement>(`[aria-label^="${want} "]`)].some((one) => one.innerText.replace(/\s+/g, "") === "~2.2K"), wording("room.label.chip_tokens"), { timeout: 60_000 });
        expect(await chipText(page)).toBe("~2.2K");
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      } finally {
        await context.close();
      }
    }, TEST_MS);
  }
});
