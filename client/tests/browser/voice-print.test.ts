import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, BrowserContext } from "playwright-core";

// The voice section of the settings, its audio devices among it, and a live talk's speaker chip (docs/web.md, 「Settings」, the voice section, and
// 「Live talk」): the saved voices read and deleted through the page's own routes, each delete confirmed in its own
// row, and the chip drawn under the name of a message heard in another voice, at a desktop's width and a
// phone's. It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "voice-print", password: "fixture-password-5290" };
const CHAT = -9_000_000_000_098;
const NOW = 1_800_000_000_000;

function said(messageId: number, over: Record<string, unknown>): Record<string, unknown> {
  return { chatId: CHAT, messageId: String(messageId), senderId: 1, senderName: "owner", sentAt: NOW - messageId, text: "said aloud", imagePath: null, replyToMessageId: null, agent: false, ...over };
}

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

const VOICES = [
  { key: "7", name: "owner", seconds: 1_234.4, consentedAt: NOW },
  { key: "sender:-92", name: "guest-a", seconds: 3, consentedAt: NOW }
];

async function open(width: number, height: number, kept: { voices: typeof VOICES }): Promise<BrowserContext> {
  const context = await browser!.newContext({ viewport: { width, height }, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route(/\/api\/account\/voiceprint/, (route) => {
    const asked = route.request();

    if (asked.method() === "DELETE") kept.voices = kept.voices.filter((voice) => voice.key !== new URL(asked.url()).searchParams.get("key"));

    return route.fulfill({ json: kept.voices });
  });
  await context.route(new RegExp(`/api/rooms/${CHAT}/messages(\\?|$)`), (route) =>
    route.fulfill({
      json: { messages: [said(9_301, { heardSpeaker: "guest-a" }), said(9_302, { heardUnknown: 2 }), said(9_303, {})], judgements: [], hasMore: false }
    })
  );

  return context;
}

describe.skipIf(!origin || !touchReady())("the saved voices and the speaker chip", () => {
  for (const [width, height] of [[1280, 900], [360, 780]] as const) {
    test(`lists the saved voices and deletes one after its row's own step at ${width}`, async () => {
      const kept = { voices: VOICES };
      const context = await open(width, height, kept);
      const page = await context.newPage();

      try {
        await page.goto(`${origin}/?settings=voice`, { waitUntil: "domcontentloaded" });

        const rows = page.locator("[data-voice-row]");

        await rows.first().waitFor({ timeout: 30_000 });
        expect(await rows.count()).toBe(2);
        const focused = (mark: string): Promise<boolean> => rows.last().locator(mark).evaluate((button) => button === document.activeElement);

        await rows.last().locator("[data-voice-delete]").click();
        expect(await focused("[data-voice-keep]")).toBe(true);
        await rows.last().locator("[data-voice-keep]").click();
        expect(await focused("[data-voice-delete]")).toBe(true);
        expect(kept.voices.length).toBe(2);
        await rows.last().locator("[data-voice-delete]").click();

        const fits = await rows.last().locator("button").evaluateAll((buttons) => buttons.every((button) => button.getBoundingClientRect().right <= window.innerWidth));

        expect(fits).toBe(true);
        expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
        await rows.last().locator("[data-voice-confirm]").click();
        await page.waitForFunction(() => document.querySelectorAll("[data-voice-row]").length === 1, undefined, { timeout: 10_000 });
        expect(kept.voices.map((voice) => voice.key)).toEqual(["7"]);

        await rows.first().locator("[data-voice-delete]").click();
        await rows.first().locator("[data-voice-confirm]").click();
        await page.locator("[data-voice-list]").getByText(wording("voiceprint.message.none")).waitFor({ timeout: 10_000 });
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`draws the chip under the sender's name and none where no voice was shown at ${width}`, async () => {
      const context = await open(width, height, { voices: [] });
      const page = await context.newPage();

      try {
        await page.goto(`${origin}/rooms/${CHAT}`, { waitUntil: "domcontentloaded" });
        await page.locator('[data-message="m9301"] [data-heard-speaker]').waitFor({ timeout: 30_000 });

        expect((await page.locator('[data-message="m9301"] [data-heard-speaker]').innerText()).trim()).toBe(wording("room.label.heard_speaker", { name: "guest-a" }));
        expect((await page.locator('[data-message="m9302"] [data-heard-speaker]').innerText()).trim()).toBe(wording("room.label.heard_unknown", { number: 2 }));
        expect(await page.locator('[data-message="m9303"] [data-heard-speaker]').count()).toBe(0);

        const fits = await page.locator("[data-heard-speaker]").evaluateAll((chips) => chips.every((chip) => chip.getBoundingClientRect().right <= window.innerWidth));

        expect(fits).toBe(true);
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
