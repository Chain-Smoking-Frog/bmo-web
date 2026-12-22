import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, BrowserContext, Page } from "playwright-core";
import type { ArchivedMessage } from "../../apps/web/shared/types";

// A bubble's tail moves only as a round's message arrives (docs/web.md, 「The run's last bubble carries the
// tail」): the sent bubble's grows as it flies, the one above draws its own back in once, and a room opening or
// read back changes tails at once, as does a reader who asked for less movement. Every frame the page draws says
// each tail's share. It drives the console tests/support/browser-console.ts stands up, serving the room's page
// through the page's own routes; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "agent-topbar", password: "fixture-password-1558" };
const ROOM = 43;
const OWNER = 42;
const OWNER_SENDER = 1;

const said = (messageId: number, senderId: number, senderName: string, sentAt: number, text: string): ArchivedMessage =>
  ({ chatId: ROOM, messageId: String(messageId), senderId, senderName, sentAt, text, imagePath: null, replyToMessageId: null });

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

// Every share each bubble and each flying ground has stood at, in the order drawn, a repeat left out.
const SAMPLER = `(() => {
  const ids = new WeakMap();
  window.__tails = [];
  const look = () => {
    for (const element of document.querySelectorAll("[data-bubble], [data-rise-ground]")) {
      let tail = ids.get(element);

      if (tail === undefined) {
        const row = element.closest("[data-message]");

        tail = { flying: element.hasAttribute("data-rise-ground"), row: row?.getAttribute("data-message") ?? "", shares: [] };
        ids.set(element, tail);
        window.__tails.push(tail);
      }

      const share = Number(getComputedStyle(element).getPropertyValue("--chat-tail"));

      if (tail.shares[tail.shares.length - 1] !== share) tail.shares.push(share);
    }

    requestAnimationFrame(look);
  };

  requestAnimationFrame(look);
})()`;

interface Tail {
  flying: boolean;
  row: string;
  shares: number[];
}

const tails = async (page: Page): Promise<Tail[]> => (await page.evaluate("window.__tails")) as Tail[];
const between = (shares: readonly number[]): number[] => shares.filter((share) => share > 0 && share < 1);
const frames = (page: Page): Promise<void> => page.evaluate(() => new Promise((resolve) => setTimeout(() => requestAnimationFrame(() => resolve()), 500)));

// A room of the console whose archive is the one handed in, read by the page's own routes.
async function room(archive: ArchivedMessage[], motion: "no-preference" | "reduce"): Promise<{ context: BrowserContext; page: Page; reads: () => number }> {
  const context = await browser!.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block", reducedMotion: motion });
  const at = cookie.indexOf("=");
  let reads = 0;
  let next = 9000;

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.addInitScript(`document.addEventListener("DOMContentLoaded", () => ${SAMPLER})`);
  await context.route(/\/api\/control$/, (route) => route.fulfill({ json: { reachable: true, ownerChatId: OWNER } }));
  await context.route(new RegExp(`/api/rooms/${ROOM}/messages(\\?|$)`), (route) => {
    const query = new URL(route.request().url()).searchParams;
    const [one, before, after] = [query.get("at"), query.get("before"), query.get("after")];
    const limit = Number(query.get("limit") ?? 50);
    const held = archive.filter((message) =>
      (one === null || message.messageId === one) &&
      (before === null || Number(message.messageId) < Number(before)) &&
      (after === null || Number(message.messageId) > Number(after)));
    const messages = after === null ? held.slice(-limit) : held.slice(0, limit);

    reads += 1;

    return route.fulfill({ json: { messages, judgements: [], hasMore: held.length > messages.length } });
  });
  await context.route(new RegExp(`/api/rooms/${ROOM}/say$`), async (route) => {
    const text = String((route.request().postDataJSON() as { text?: unknown }).text ?? "");
    const messageId = next++;

    archive.push(said(messageId, OWNER_SENDER, "owner", Math.floor(Date.now() / 1000), text));
    await route.fulfill({ json: { messageId: String(messageId) } });
  });

  return { context, page: await context.newPage(), reads: () => reads };
}

const ownRoom = (): ArchivedMessage[] => {
  const now = Math.floor(Date.now() / 1000);

  return [said(100, 7, "person-b", now - 120, "said before"), said(101, OWNER_SENDER, "owner", now - 60, "mine before")];
};

async function send(page: Page, words: string): Promise<void> {
  const box = page.locator("[data-composer-words]").first();

  await box.fill(words);
  await box.press("Enter");
  await page.locator("[data-message]", { hasText: words }).waitFor();
  await page.locator("[data-rise-ground]").waitFor({ state: "detached" });
  await frames(page);
}

describe.skipIf(!origin || !touchReady())("a room's tails", () => {
  test("grow on the sent bubble and draw back once on the one above, and stay put as the archived row takes its place", async () => {
    const { context, page } = await room(ownRoom(), "no-preference");

    try {
      await page.goto(`${origin}/rooms/${ROOM}`, { waitUntil: "load" });
      await page.locator('[data-message="m101"]').waitFor({ timeout: 30_000 });
      await frames(page);

      // Opening the room moves nothing.
      expect((await tails(page)).flatMap((tail) => between(tail.shares))).toEqual([]);

      await send(page, "first line");
      await send(page, "second line");
      await page.waitForFunction(() => [...document.querySelectorAll("[data-message]")].every((row) => row.getAttribute("data-message")!.startsWith("m")), undefined, { timeout: 30_000 });
      await frames(page);

      const all = await tails(page);
      const flown = all.filter((tail) => tail.flying);

      expect(flown).toHaveLength(2);

      for (const { shares } of flown) {
        expect(shares).toEqual([...shares].sort((a, b) => a - b));
        expect(shares[0]).toBeLessThan(0.5);
        expect(between(shares).length).toBeGreaterThan(1);
      }

      const standing = all.filter((tail) => !tail.flying);

      // No standing bubble's share ever turns back: each only holds or falls, and ends merged but the last.
      for (const { shares } of standing) {
        expect(shares).toEqual([...shares].sort((a, b) => b - a));
      }

      const above = standing.find((tail) => tail.row === "m101")!;

      expect([above.shares[0], above.shares.at(-1)]).toEqual([1, 0]);
      expect(between(above.shares).length).toBeGreaterThan(1);
      // The other sender's run keeps its tail, and of the owner's run the last line alone.
      expect(await page.locator("[data-message]:has([data-bubble].chat-tailed)").evaluateAll((rows) => rows.map((row) => row.getAttribute("data-message")))).toEqual(["m100", "m9001"]);
    } finally {
      await context.close();
    }
  }, 180_000);

  test("change at once while a room standing back is read down to newer lines", async () => {
    const now = Math.floor(Date.now() / 1000);
    const archive = Array.from({ length: 90 }, (_, at) => said(1000 + at, 7, "person-b", now - 300 + at, `line ${at}`));
    const { context, page } = await room(archive, "no-preference");

    try {
      await page.goto(`${origin}/rooms/${ROOM}?at=1030`, { waitUntil: "load" });
      await page.locator('[data-message="m1030"]').waitFor({ timeout: 30_000 });
      await frames(page);
      expect(await page.locator('[data-message="m1089"]').count()).toBe(0);

      for (let turn = 0; turn < 10 && await page.locator('[data-message="m1089"]').count() === 0; turn += 1) {
        await page.locator("[data-message]").last().scrollIntoViewIfNeeded();
        await page.mouse.move(640, 450);
        await page.mouse.wheel(0, 4000);
        await frames(page);
      }

      expect(await page.locator('[data-message="m1089"]').count()).toBe(1);

      const all = await tails(page);

      // A row that was the last one held lost its tail to the page read under it.
      expect(all.some((tail) => tail.shares.join() === "1,0")).toBe(true);
      expect(all.flatMap((tail) => between(tail.shares))).toEqual([]);
    } finally {
      await context.close();
    }
  }, 180_000);

  test("change at once for a reader who asked for less movement", async () => {
    const { context, page } = await room(ownRoom(), "reduce");

    try {
      await page.goto(`${origin}/rooms/${ROOM}`, { waitUntil: "load" });
      await page.locator('[data-message="m101"]').waitFor({ timeout: 30_000 });
      await send(page, "first line");

      const all = await tails(page);

      expect(all.find((tail) => tail.row === "m101")!.shares).toEqual([1, 0]);
      expect(all.flatMap((tail) => between(tail.shares))).toEqual([]);
    } finally {
      await context.close();
    }
  }, 180_000);
});
