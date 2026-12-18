import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser } from "playwright-core";
import type { ArchivedMessage } from "../../apps/web/shared/types";

// Several files sent with one caption go out as one message (docs/web.md, the room screen's input box): on a phone's
// width, two photos and a document pressed off together stand as one row while they go — the album of the photos, the
// document's file line with a spinner in its button's place and the words once — and the one archived message carrying them takes that row's place, its album
// loading each photo by its place in the message. It drives the console tests/support/browser-console.ts stands up,
// serving the room's page through the page's own routes; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
// The owner's account, the harness's first, to which the owner's sender is linked.
const ACCOUNT = { name: "agent-topbar", password: "fixture-password-1558" };
const ROOM = 43;
const OWNER = 42;
const OWNER_SENDER = 1;
const SENT_ID = "9101";
const WORDS = "Both trips.";
// A four-pixel checker, a PNG.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAGElEQVR4nGNwaHjwwMEBQjLAWUCSAacMAHBSGAE11lAnAAAAAElFTkSuQmCC", "base64");

const earlier: ArchivedMessage = {
  chatId: ROOM, messageId: "9100", senderId: 7, senderName: "person-b", sentAt: Math.floor(Date.now() / 1000) - 600, text: "said before",
  imagePath: null, replyToMessageId: null
};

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

describe.skipIf(!origin || !touchReady())("several files sent with one caption", () => {
  test("stand as one row on a phone while they go and once they are kept, every photo by its place", async () => {
    const context = await browser!.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      serviceWorkers: "block",
      reducedMotion: "reduce"
    });
    const at = cookie.indexOf("=");
    const archive: ArchivedMessage[] = [earlier];
    const asked: string[] = [];
    let sentForm = "";
    let answer = (): void => undefined;
    const held = new Promise<void>((resolve) => {
      answer = resolve;
    });

    await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
    await context.route(/\/api\/control$/, (route) => route.fulfill({ json: { reachable: true, ownerChatId: OWNER } }));
    await context.route(new RegExp(`/api/rooms/${ROOM}/messages(\\?|$)`), (route) => {
      const after = new URL(route.request().url()).searchParams.get("after");

      return route.fulfill({ json: { messages: archive.filter((one) => after === null || Number(one.messageId) > Number(after)), judgements: [], hasMore: false } });
    });
    await context.route(new RegExp(`/api/rooms/${ROOM}/attach$`), async (route) => {
      sentForm = route.request().postDataBuffer()?.toString("latin1") ?? "";
      await held;
      await route.fulfill({
        json: { sent: ["a.png", "plan.pdf", "b.png"].map((name) => ({ name, messageId: SENT_ID })), failed: [], checking: [] }
      });
    });
    // The room's pictures as the console's walk answers them: the kept message's two, each by its place.
    await context.route(new RegExp(`/api/rooms/${ROOM}/pictures(\\?|$)`), (route) => {
      const one = { messageId: SENT_ID, album: null, senderName: "owner", sentAt: Math.floor(Date.now() / 1000), text: WORDS };

      return route.fulfill({
        json: {
          pictures: [
            { ...one, place: 0, file: { name: "a.png", bytes: PNG.length, type: "image/png" } },
            { ...one, place: 1, file: null }
          ],
          hasMore: false, before: 0, total: 2
        }
      });
    });
    await context.route(new RegExp(`/api/images/${ROOM}/${SENT_ID}`), (route) => {
      asked.push(new URL(route.request().url()).search);

      return route.fulfill({ body: PNG, contentType: "image/png" });
    });

    try {
      const page = await context.newPage();

      await page.goto(`${origin}/rooms/${ROOM}`, { waitUntil: "load" });
      await page.locator(`[data-message="m${earlier.messageId}"]`).waitFor({ timeout: 30_000 });

      await page.locator('input[type="file"]').first().setInputFiles([
        { name: "a.png", mimeType: "image/png", buffer: PNG },
        { name: "plan.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n") },
        { name: "b.png", mimeType: "image/png", buffer: PNG }
      ]);
      await page.locator("[data-picked]").nth(2).waitFor();
      await page.locator("[data-composer-words]").first().fill(WORDS);
      await page.locator("form [type='submit']").first().tap();
      await page.locator("[data-picked]").first().waitFor({ state: "detached" });

      // While the send is out: one row for it, holding the two photos, the document's file line and the words once.
      const going = page.locator("[data-message]").last();

      await going.locator("[data-album] img").nth(1).waitFor();
      expect(await page.locator("[data-message]").count()).toBe(2);
      expect(await going.locator("[data-album] img").count()).toBe(2);
      expect(await going.getByText("plan.pdf").count()).toBe(1);
      expect(await going.getByText(WORDS).count()).toBe(1);

      const line = going.locator("[data-attachment]");
      const spinner = line.locator("[data-attachment-awaiting]");

      expect(await line.locator("[data-attachment-size]").count()).toBe(1);
      expect(await line.locator("a[download]").count()).toBe(0);
      expect(await line.locator("[data-attachment-unreceivable]").count()).toBe(0);
      expect(await spinner.getAttribute("aria-label")).toBeTruthy();
      // It turns for a reader who did not ask for less movement, as the rest of this run does.
      await page.emulateMedia({ reducedMotion: "no-preference" });
      expect(await spinner.locator(":scope > *").evaluate((icon) => getComputedStyle(icon).animationName)).toBe("spin");
      await page.emulateMedia({ reducedMotion: "reduce" });

      const waiting = (await spinner.boundingBox())!;

      expect(waiting.x + waiting.width).toBeLessThanOrEqual(390);
      // The three files and the words went in one request.
      expect(sentForm.match(/filename="/g)?.length).toBe(3);

      // The receiver keeps them as one message, and the send answers every file with its number.
      archive.push({
        chatId: ROOM, messageId: SENT_ID, senderId: OWNER_SENDER, senderName: "owner", sentAt: Math.floor(Date.now() / 1000), text: WORDS,
        imagePath: `data/images/${ROOM}/${SENT_ID}.jpg`, pictureCount: 2, replyToMessageId: null,
        attachments: [{ id: 0, kind: "document", name: "plan.pdf", bytes: 9, type: "application/pdf", available: true }]
      });
      answer();

      const kept = page.locator(`[data-message="m${SENT_ID}"]`);

      await kept.waitFor({ timeout: 30_000 });
      // The line that stood for the send gives its place to the kept message.
      await page.waitForFunction(() => document.querySelectorAll('[data-message^="out-"]').length === 0, null, { timeout: 30_000 });
      await kept.locator("[data-album] img").nth(1).waitFor();

      expect(await page.locator("[data-message]").count()).toBe(2);
      expect(await kept.locator("[data-album] img").count()).toBe(2);
      expect(await kept.getByText(WORDS).count()).toBe(1);
      expect(await kept.locator("[data-attachment-awaiting]").count()).toBe(0);

      // The download takes the spinner's room, so the line does not move as the file lands.
      const taking = (await kept.locator("[data-attachment] a[download]").boundingBox())!;

      expect(Math.abs(taking.width - waiting.width)).toBeLessThan(1);
      expect(Math.abs(taking.height - waiting.height)).toBeLessThan(1);
      // Each photo of the message is asked for by its place in it.
      await page.waitForFunction(() => document.querySelectorAll("[data-album] img").length === 2);
      expect(asked.some((query) => query.includes("place=1"))).toBe(true);

      // The album runs to its bubble's edges inside the phone's width, the document's line and the words under it.
      const box = (await kept.locator("[data-album]").boundingBox())!;
      const bubble = (await kept.locator("[data-bubble]").first().boundingBox())!;
      const words = (await kept.getByText(WORDS).boundingBox())!;
      const file = (await kept.getByText("plan.pdf").first().boundingBox())!;

      expect(bubble.x).toBeGreaterThanOrEqual(0);
      expect(bubble.x + bubble.width).toBeLessThanOrEqual(390);
      expect(Math.abs(box.x - bubble.x)).toBeLessThan(1);
      expect(Math.abs(box.width - bubble.width)).toBeLessThan(1);
      expect(file.y).toBeGreaterThanOrEqual(box.y + box.height);
      expect(words.y).toBeGreaterThanOrEqual(box.y + box.height);

      // The second photo opens in the viewer as the second of the message's two, and the walk goes back to the first.
      await kept.locator("[data-album] img").nth(1).tap();

      const second = page.getByRole("dialog", { name: /2\/2$/ });

      await second.waitFor({ timeout: 30_000 });
      expect(await second.locator(`img[src*="/api/images/${ROOM}/${SENT_ID}?place=1"]`).count()).toBeGreaterThan(0);

      const shown = (await second.boundingBox())!;

      expect(shown.x).toBeGreaterThanOrEqual(0);
      expect(shown.x + shown.width).toBeLessThanOrEqual(390);

      await page.keyboard.press("ArrowLeft");

      const first = page.getByRole("dialog", { name: /1\/2$/ });

      await first.waitFor({ timeout: 30_000 });
      expect(await first.locator(`img[src*="/api/images/${ROOM}/${SENT_ID}"]:not([src*="place="])`).count()).toBeGreaterThan(0);
    } finally {
      await context.close();
    }
  }, 120_000);
});
