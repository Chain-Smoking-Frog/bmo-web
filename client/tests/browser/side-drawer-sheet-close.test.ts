import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { placeOf } from "../support/item-place";

import type { Browser } from "playwright-core";
import type { TodoBoard, TodoItem } from "../../apps/web/shared/types";

// The side drawer on a phone (docs/web.md, 「The side panel」): an item opened from it rises as a sheet, and a tap made
// on the drawer while that sheet is still closing leaves the drawer standing rather than closing it, and a tap on a row
// then opens that row's sheet again.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "stepper", password: "fixture-password-2206" };
const ITEM = 1;
const NOW = Math.floor(Date.now() / 1000);

function item(title: string): TodoItem {
  return {
    id: ITEM,
    title,
    instruction: "item-instruction",
    goal: null,
    background: null,
    conversation: [],
    requester: "Owner",
    requesterId: 42,
    chatId: 42,
    approved: true, awaitingApproval: false,
    recommended: false,
    done: false,
    worker: "worker-a",
    priority: 1, position: 0,
    status: "approved",
    model: null,
    agent: null,
    ranOn: null,
    note: null,
    reports: [],
    unfinished: "unfinished-note",
    rejections: 0,
    unfinishedResolvedAt: null,
    unfinishedResolution: null,
    heldAt: null,
    heldReason: null,
    dropReason: null,
    heldKind: null,
    noticesOff: null,
    mergedInto: null,
    mergedAt: null,
    mergedIntoTitle: null,
    mergedFrom: [],
    attempts: 0,
    stopped: null,
    holding: null,
    waiting: null,
    deployWaits: false,
    orderActive: false,
    seconds: null,
    spans: [],
    createdAt: NOW - 120,
    doneAt: null,
    // A job of it is at work, so its state chip opens that job's log.
    place: placeOf(ITEM, "working", { job: 1 })
  };
}

let browser: Browser | null = null;
let cookie = "";

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const login = await fetch(`${origin}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(ACCOUNT)
  });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

describe.skipIf(!origin || !touchReady())("the side drawer under a closing item sheet", () => {
  test("stays open and opens the row again when it is tapped while the item's sheet is still closing, 360px wide", async () => {
    const context = await browser!.newContext({ viewport: { width: 360, height: 780 }, locale: "en-US", isMobile: true, hasTouch: true, serviceWorkers: "block" });
    const at = cookie.indexOf("=");

    await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
    await context.route(/\/api\/todos(\?|$)/, async (route) => {
      if (route.request().method() !== "GET") return await route.continue();

      const board = (await (await route.fetch()).json()) as TodoBoard;

      await route.fulfill({ json: { ...board, queue: [item("item-title")], standing: { ...board.standing, queue: 1 } } });
    });
    await context.route(new RegExp(`/api/todos/${ITEM}$`), (route) => route.fulfill({ json: item("item-title") }));

    try {
      const page = await context.newPage();
      const open = async (): Promise<string[]> =>
        await page.evaluate(() =>
          [...document.querySelectorAll('[role="dialog"][data-state="open"]')].map((dialog) => (dialog.querySelector("[data-item-head]") ? "item" : "drawer"))
        );

      await page.goto(`${origin}/`, { waitUntil: "load" });
      const opener = page.locator('button[aria-label*="TODO"]:visible').first();

      await opener.waitFor({ state: "visible", timeout: 20_000 });
      await opener.tap();

      const row = page.locator('[role="dialog"] [data-todo-id]').first();

      await row.waitFor({ state: "visible", timeout: 20_000 });
      await row.tap();
      await page.locator("[data-item-close]").last().waitFor({ state: "visible", timeout: 20_000 });
      await page.locator("[data-item-close]").last().tap();
      await page.waitForTimeout(120);
      await row.tap({ force: true });
      await page.waitForTimeout(900);

      expect((await open()).sort()).toEqual(["drawer", "item"]);

      // A tap on the shade above the sheet opened that way still closes the sheet alone.
      await page.touchscreen.tap(180, 20);
      await page.waitForTimeout(900);

      expect(await open()).toEqual(["drawer"]);
    } finally {
      await context.close();
    }
  }, 120_000);
});
