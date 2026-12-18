import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { HIGH_LINE, HIGH_ROOM } from "../support/high-room";

import type { Browser, BrowserContext, Page, Request } from "playwright-core";

// A room given another number, as a screen of its old one meets it (docs/web.md, 「A room given another number」): a saved
// link goes to the message it names in the new room, and a page open on the room goes there at the stream's word with
// the words, the file and the line it had not sent. The new room is the harness's own; the old number is answered
// through the page's routes, as the same room until it moves and as none from then on. It drives the console
// tests/support/browser-console.ts stands up; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "room-moved", password: "fixture-password-4498" };
const OLD = 4_498;
const OLD_MESSAGE = "41";
const LED = HIGH_LINE[5]!;
const TEST_MS = 120_000;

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

interface Standing {
  context: BrowserContext;
  // The room moved, and the stream says it from here on.
  move: () => void;
  // The words sent into the new room.
  said: { text: string; key: string }[];
  // The words tried under the old number, where no app answered.
  tried: { text: string; key: string }[];
}

async function standing(moved: boolean): Promise<Standing> {
  const context = await browser!.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");
  const said: Standing["said"] = [];
  const tried: Standing["tried"] = [];
  const words = (request: Request): Standing["said"][number] => request.postDataJSON() as Standing["said"][number];

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route(/\/api\/events(\?|$)/, (route) => {
    const event = { id: 9, at: Math.ceil(Date.now() / 1000), type: "room-moved", chatId: OLD, messageId: null };

    return route.fulfill({
      contentType: "text/event-stream",
      body: `retry: 300\n\nevent: run\ndata: {"run":"fixture"}\n\n${moved ? `event: bot\ndata: ${JSON.stringify(event)}\n\n` : ""}`
    });
  });
  await context.route(new RegExp(`/api/rooms/${OLD}/`), async (route) => {
    const url = new URL(route.request().url());

    if (url.pathname.endsWith("/moved") && moved) {
      const named = url.searchParams.get("at");

      return await route.fulfill({ json: { chatId: HIGH_ROOM, messageId: named === OLD_MESSAGE ? LED : named } });
    }

    if (moved || url.pathname.endsWith("/moved")) return await route.fulfill({ status: 404, json: { statusCode: 404, statusMessage: "Not Found" } });

    if (url.pathname.endsWith("/say")) {
      tried.push(words(route.request()));

      return await route.abort();
    }

    return await route.fulfill({ response: await route.fetch({ url: route.request().url().replace(`/rooms/${OLD}/`, `/rooms/${HIGH_ROOM}/`) }) });
  });
  await context.route(new RegExp(`/api/rooms/${HIGH_ROOM}/say$`), async (route) => {
    said.push(words(route.request()));
    await route.fulfill({ json: { chatId: HIGH_ROOM, messageId: HIGH_LINE.at(-1)! } });
  });

  return { context, said, tried, move: () => { moved = true; } };
}

const box = (page: Page) => page.locator("[data-composer-words]").first();

describe.skipIf(!origin || !touchReady())("a room given another number", () => {
  test("is opened by a link to its old one at the message the link names, the rest of the query kept", async () => {
    const { context } = await standing(true);

    try {
      const page = await context.newPage();

      await page.goto(`${origin}/rooms/${OLD}?at=${OLD_MESSAGE}&kept=1`, { waitUntil: "load" });
      await page.waitForURL(`${origin}/rooms/${HIGH_ROOM}?kept=1`, { timeout: 60_000 });

      const row = page.locator(`[data-message="m${LED}"]`);

      await row.waitFor({ timeout: 30_000 });

      const top = await row.evaluate((element) => element.getBoundingClientRect().top);

      expect(top).toBeGreaterThanOrEqual(0);
      expect(top).toBeLessThan(900);
    } finally {
      await context.close();
    }
  }, TEST_MS);

  test("takes an open page there with its words, its file and the line it had not sent", async () => {
    const { context, said, tried, move } = await standing(false);

    try {
      const page = await context.newPage();

      await page.addInitScript((key) => {
        if (localStorage.getItem("seeded") === null) localStorage.setItem(key, "new words");

        localStorage.setItem("seeded", "1");
      }, `bmo-web.draft.room.${HIGH_ROOM}`);
      await page.goto(`${origin}/rooms/${OLD}`, { waitUntil: "load" });
      await page.locator(`[data-message="m${HIGH_LINE.at(-1)!}"]`).waitFor({ timeout: 60_000 });

      const trying = page.waitForRequest(new RegExp(`/api/rooms/${OLD}/say$`));

      await box(page).fill("a line on its way");
      await page.locator("form [type='submit']").first().click();
      await trying;
      await box(page).fill("old words");
      await page.locator("[data-attach-picker]").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("kept") });
      await page.locator("[data-picked]").waitFor();

      const sending = page.waitForRequest(new RegExp(`/api/rooms/${HIGH_ROOM}/say$`), { timeout: 60_000 });

      move();
      await page.waitForURL(`${origin}/rooms/${HIGH_ROOM}`, { timeout: 60_000 });
      await sending;

      expect(await box(page).innerText()).toBe("new words\nold words");
      expect(await page.locator("[data-picked]").count()).toBe(1);
      expect(said.map((one) => [one.text, one.key])).toEqual([["a line on its way", tried[0]!.key]]);
      expect(await page.evaluate((key) => localStorage.getItem(key), `bmo-web.draft.room.${OLD}`)).toBeNull();
    } finally {
      await context.close();
    }
  }, TEST_MS);
});
