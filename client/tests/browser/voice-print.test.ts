import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, BrowserContext } from "playwright-core";

// The voice section of the settings, its audio devices among it, and a live talk's speaker chip (docs/web.md, 「Settings」, the voice section, and
// 「Live talk」): the registration read and deleted through the page's own routes, the recording held back until the
// consent is ticked, and the chip drawn under the name of a message heard in another voice, at a desktop's width and a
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

async function open(width: number, height: number, registered: { now: boolean }): Promise<BrowserContext> {
  const context = await browser!.newContext({ viewport: { width, height }, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route(/\/api\/account\/voiceprint/, (route) => {
    if (route.request().method() === "DELETE") registered.now = false;

    return route.fulfill({ json: registered.now ? { registered: true, seconds: 20, consentedAt: NOW } : { registered: false, seconds: null, consentedAt: null } });
  });
  await context.route(new RegExp(`/api/rooms/${CHAT}/messages(\\?|$)`), (route) =>
    route.fulfill({
      json: { messages: [said(9_301, { heardSpeaker: "guest-a" }), said(9_302, { heardUnknown: 2 }), said(9_303, {})], judgements: [], hasMore: false }
    })
  );

  return context;
}

describe.skipIf(!origin || !touchReady())("the voice registration and the speaker chip", () => {
  for (const [width, height] of [[1280, 900], [360, 780]] as const) {
    test(`reads, unlocks the recording by the consent and deletes at ${width}`, async () => {
      const registered = { now: true };
      const context = await open(width, height, registered);
      const page = await context.newPage();

      try {
        await page.goto(`${origin}/?settings=voice`, { waitUntil: "domcontentloaded" });
        await page.locator("[data-voice-delete]").waitFor({ timeout: 30_000 });
        await page.locator("[data-voice-record]").waitFor();

        await page.getByRole("heading", { name: wording("settings.label.voice"), exact: true }).last().waitFor();
        await page.locator('[data-audio-input] button[aria-haspopup="listbox"]').waitFor();
        await page.locator('[data-audio-output] button[aria-haspopup="listbox"]').waitFor();
        await page.locator("[data-audio-sensitivity]").getByRole("slider", { name: wording("audio.label.sensitivity") }).waitFor();

        expect(await page.locator("[data-voice-record]").isDisabled()).toBe(true);
        await page.locator("[data-voice-agree]").click();
        expect(await page.locator("[data-voice-record]").isDisabled()).toBe(false);

        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

        expect(overflow).toBe(false);

        const fits = await page
          .locator("[data-audio-devices]")
          .evaluate((group) => group.scrollWidth <= group.clientWidth && group.getBoundingClientRect().right <= window.innerWidth);

        expect(fits).toBe(true);
        await page.locator("[data-voice-delete]").click();
        await page.locator("[data-voice-status]").getByText(wording("voiceprint.message.not_registered")).waitFor({ timeout: 10_000 });
        expect(await page.locator("[data-voice-delete]").count()).toBe(0);
        expect(registered.now).toBe(false);
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`draws the chip under the sender's name and none where no voice was shown at ${width}`, async () => {
      const context = await open(width, height, { now: false });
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
