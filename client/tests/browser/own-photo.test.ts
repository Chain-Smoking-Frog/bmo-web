import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, BrowserContext, Page } from "playwright-core";
import type { ArchivedMessage } from "../../apps/web/shared/types";

// The switch for the reader's own photo, pressed by a finger at a phone's width: what the preview and the room then
// draw beside the reader's own bubbles (docs/web.md, 「One photo to a run」). The room's line is served by this file
// through the page's own routes; the console around it is the one BMO_CONSOLE_TEST_URL names, which
// tests/support/browser-console.ts stands up with this file's fixture account (docs/checks.md).

const origin = process.env.BMO_CONSOLE_TEST_URL;
const shots = process.env.BMO_TEST_SHOT_DIR;
const ACCOUNT = { name: "own-photo", password: "fixture-password-5146" };
const PHONE = { width: 360, height: 780 };
const CHAT = -100_000_005_146;
const OTHER = 777_001;
const TEST_MS = 90_000;

let browser: Browser | null = null;
let cookie = "";
let rows: ArchivedMessage[] = [];

// The room's line, the reader's own rows under the sender the console reads as theirs.
function line(own: number): ArchivedMessage[] {
  return [false, true, true, false, true].map((mine, at) => ({
    chatId: CHAT,
    messageId: String(5_000 + at),
    senderId: mine ? own : OTHER,
    senderName: mine ? "own-photo" : "tester",
    sentAt: 1_791_400_000 + at * 60,
    text: mine && at === 4 ? "a longer line of the reader's own that is wide enough to wrap at a phone's width" : `line ${at + 1}`,
    imagePath: null,
    replyToMessageId: null
  }));
}

async function keep(shown: boolean): Promise<void> {
  const saved = await fetch(`${origin}/api/account/own-photo`, {
    method: "PUT",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ shown })
  });

  expect(saved.ok).toBe(true);
}

beforeAll(async () => {
  if (!origin || !touchReady()) {
    return;
  }

  const login = await fetch(`${origin}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(ACCOUNT)
  });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  await keep(true);

  const asked = await fetch(`${origin}/api/owner`, { headers: { cookie } });

  rows = line(((await asked.json()) as { senders: number[] }).senders[0]!);
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  if (browser !== null) await keep(true);

  await browser?.close();
}, BROWSER_HOOK_MS);

async function phone(): Promise<BrowserContext> {
  const context = await browser!.newContext({ viewport: PHONE, isMobile: true, hasTouch: true, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route(/\/api\/control$/, (route) => route.fulfill({ json: { reachable: true, ownerChatId: null } }));
  await context.route(/\/api\/events(\?|$)/, (route) => route.abort());
  await context.route(/\/api\/rooms$/, (route) =>
    route.fulfill({
      json: [{ chatId: CHAT, title: "own-photo-room", messageCount: rows.length, lastMessageAt: rows.at(-1)!.sentAt, unread: 0, firstUnread: null, readTo: null }]
    })
  );
  await context.route(new RegExp(`/api/rooms/${CHAT}/`), (route) => {
    const path = new URL(route.request().url()).pathname;

    if (path.endsWith("/messages")) return route.fulfill({ json: { messages: rows, judgements: [], hasMore: false } });
    if (path.endsWith("/read")) return route.fulfill({ json: { unread: 0, firstUnread: null, readTo: null } });

    return route.fulfill({ status: 404, json: { message: "no such fixture" } });
  });

  return context;
}

async function hydrated(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const root: (Element & { __vue_app__?: { $nuxt?: { isHydrating?: boolean } } }) | null = document.querySelector("#__nuxt");

    return root?.__vue_app__?.$nuxt?.isHydrating === false;
  });
}

// Each run under a box: whose side it is on, how many photos it draws, and how far its widest bubble stops short of
// the run's trailing edge.
async function runs(page: Page, box: string): Promise<{ mine: boolean; photos: number; short: number }[]> {
  return page.evaluate((selector) =>
    [...document.querySelectorAll<HTMLElement>(`${selector} [data-run]`)].map((run) => {
      const edge = run.getBoundingClientRect().right;
      const bubbles = [...run.querySelectorAll<HTMLElement>("[data-bubble]")].map((bubble) => bubble.getBoundingClientRect().right);

      return {
        mine: run.querySelector("[data-mine]") !== null,
        photos: run.querySelectorAll(":scope > .absolute").length,
        short: Math.round(edge - Math.max(...bubbles))
      };
    }), box);
}

async function expectDrawn(page: Page, box: string, shown: boolean): Promise<void> {
  const drawn = await runs(page, box);
  const mine = drawn.filter((run) => run.mine);

  expect(mine.length).toBeGreaterThan(0);
  expect(drawn.length).toBeGreaterThan(mine.length);

  for (const run of drawn) {
    expect(run.photos).toBe(run.mine && !shown ? 0 : 1);
  }

  // The photo's room is the face and the gap beside it.
  for (const run of mine) {
    expect(run.short).toBe(shown ? 40 : 0);
  }
}

async function settings(page: Page): Promise<void> {
  await page.goto(`${origin}/?settings=palette`, { waitUntil: "load" });
  await hydrated(page);
  await page.locator("[data-palette-preview] [data-run]").first().waitFor();
}

async function room(page: Page): Promise<void> {
  await page.goto(`${origin}/rooms/${CHAT}`, { waitUntil: "load" });
  await hydrated(page);
  await page.locator(`[data-message="m${rows.at(-1)!.messageId}"]`).waitFor({ state: "attached", timeout: 20_000 });
}

describe.skipIf(!origin || !touchReady())("the reader's own photo at a phone's width", () => {
  test("goes from the preview and the room once switched off, stays off on another visit, and comes back", async () => {
    const context = await phone();
    const page = await context.newPage();

    await settings(page);
    await expectDrawn(page, "[data-palette-preview]", true);

    const toggle = page.locator("[data-own-photo-switch]");
    const saved = page.waitForResponse((answer) => answer.url().endsWith("/api/account/own-photo") && answer.request().method() === "PUT");

    await toggle.tap();
    expect((await saved).ok()).toBe(true);
    expect(await toggle.getAttribute("aria-checked")).toBe("false");
    await expectDrawn(page, "[data-palette-preview]", false);
    if (shots) await page.screenshot({ path: `${shots}/own-photo-settings-off.png` });

    await room(page);
    await expectDrawn(page, "body", false);
    if (shots) await page.screenshot({ path: `${shots}/own-photo-room-off.png` });

    await settings(page);
    expect(await toggle.getAttribute("aria-checked")).toBe("false");

    const again = page.waitForResponse((answer) => answer.url().endsWith("/api/account/own-photo") && answer.request().method() === "PUT");

    await toggle.tap();
    expect((await again).ok()).toBe(true);
    await expectDrawn(page, "[data-palette-preview]", true);
    if (shots) await page.screenshot({ path: `${shots}/own-photo-settings-on.png` });

    await room(page);
    await expectDrawn(page, "body", true);
    if (shots) await page.screenshot({ path: `${shots}/own-photo-room-on.png` });

    await context.close();
  }, TEST_MS);
});
