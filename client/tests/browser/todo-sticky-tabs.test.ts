import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, fingerOn, touchReady } from "./touch";
import { withPlace } from "../support/item-place";

import type { Browser, BrowserContext, Locator, Page } from "playwright-core";
import type { TodoBoard, TodoItem } from "../../apps/web/shared/types";

// The TODO sheet on a phone as one scroll (docs/web.md, the TODO modal): the head scrolls away with the reading, the
// one row of tabs holds to the sheet's top once it reaches it, the instruction's last line is reached by scrolling
// with nothing standing over it, and the talk tab then fills the sheet under the row with its box on the sheet's bottom edge.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up, and
// serves the board and the item through the page's own routes.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "todo-sticky-tabs", password: "fixture-password-4317" };
const ITEM = 4317;
const NOW = Math.floor(Date.now() / 1000);
const LAST_LINE = "Line 80 of the brief.";
const BRIEF = ["Lay the sheet out as one scroll.", "", ...Array.from({ length: 80 }, (_, index) => `- Line ${index + 1} of the brief.`)].join("\n");

function item(): TodoItem {
  return withPlace({ goal: null, background: null, conversation: [],
    id: ITEM, title: "sticky-tabs item", instruction: BRIEF, requester: "requester-a", requesterId: null, chatId: null, approved: true,
    awaitingApproval: false, recommended: false, done: false, running: false, liveState: null, worker: "worker-a", priority: 1, position: 0, status: "open",
    model: null, agent: null, ranOn: null, note: null, reports: [], unfinished: null, rejections: 0, dropReason: null, unfinishedResolvedAt: null,
    unfinishedResolution: null, heldAt: null, heldReason: null, heldKind: null, noticesOff: null, mergedInto: null, mergedAt: null,
    mergedIntoTitle: null, mergedFrom: [], attempts: 0, progress: null, stopped: null, holding: null, waiting: null, deployWaits: false,
    closing: null, deployHeld: false, holdPending: false, orderActive: false, seconds: null, spans: [], createdAt: NOW - 600, doneAt: null
  });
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

async function open(): Promise<BrowserContext> {
  const context = await browser!.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route(/\/api\/todos(\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return await route.continue();

    const board = (await (await route.fetch()).json()) as TodoBoard;

    await route.fulfill({ json: { ...board, queue: [item()] } });
  });
  await context.route(new RegExp(`/api/todos/${ITEM}$`), (route) => route.fulfill({ json: item() }));
  await context.route(new RegExp(`/api/todos/${ITEM}/runs(\\?|$)`), (route) => route.fulfill({ json: { attempts: 0, seconds: null, ranOn: null, plan: [], latest: null } }));
  await context.route(new RegExp(`/api/todos/${ITEM}/(notes|approvals|reports|reviews)$`), (route) => route.fulfill({ json: [] }));
  await context.route(new RegExp(`/api/todos/${ITEM}/talk$`), (route) => route.fulfill({ json: { turns: [], answering: false, unanswered: null } }));
  await context.route(new RegExp(`/api/todos/${ITEM}/work-order$`), (route) => route.fulfill({ status: 204, body: "" }));

  return context;
}

async function rect(locator: Locator): Promise<{ top: number; bottom: number }> {
  const box = (await locator.boundingBox())!;

  return { top: box.y, bottom: box.y + box.height };
}

// A finger's swipes along the sheet's middle, `times` of them: up carries the reading down, down brings it back.
async function swipe(page: Page, scroll: Locator, times: number, way: "up" | "down"): Promise<void> {
  const finger = await fingerOn(page);
  const box = (await scroll.boundingBox())!;
  const x = box.x + box.width / 2;
  const [from, to] = way === "up" ? [0.75, 0.35] : [0.35, 0.75];

  for (let made = 0; made < times; made += 1) {
    await finger.swipe({ x, y: box.y + box.height * from }, { x, y: box.y + box.height * to }, { steps: 12 });
  }

  await page.waitForTimeout(300);
}

// Whether the element a finger lands on at a box's middle is inside `locator`.
async function reached(page: Page, locator: Locator): Promise<boolean> {
  const handle = await locator.elementHandle();
  const box = (await locator.boundingBox())!;

  return await page.evaluate(
    ([target, x, y]) => {
      const top = document.elementFromPoint(x as number, y as number);

      return top !== null && (target as Element).contains(top);
    },
    [handle, box.x + box.width / 2, box.y + box.height / 2] as const
  );
}

describe.skipIf(!origin || !touchReady())("the TODO sheet on a phone", () => {
  test("scrolls its head away, holds the tab row to its top and lets the talk fill the sheet under it", async () => {
    const context = await open();

    try {
      const page = await context.newPage();

      await page.goto(`${origin}/?todo=${ITEM}`, { waitUntil: "load" });
      await page.waitForFunction(() => {
        const app = window.useNuxtApp?.();

        return app?.$router !== undefined && app.isHydrating !== true;
      }, null, { timeout: 60_000 });

      const dialog = page.getByRole("dialog").filter({ has: page.locator("[data-item-scroll]") });
      const scroll = dialog.locator("[data-item-scroll]");
      const tabs = dialog.locator("[data-item-tabs]");

      await tabs.waitFor({ state: "visible", timeout: 30_000 });

      // Opened, the tab row stands under the head. The sheet is measured once it has slid into place.
      await page.waitForTimeout(800);
      const sheet = await rect(scroll);

      expect((await rect(tabs)).top).toBeGreaterThan(sheet.top + 40);

      // The instruction's tab, and a swipe down the reading: the row holds to the sheet's top.
      await tabs.getByRole("tab", { name: wording("todo.label.field_instruction"), exact: true }).tap();
      await swipe(page, scroll, 4, "up");
      expect(Math.abs((await rect(tabs)).top - sheet.top)).toBeLessThanOrEqual(1);

      // The brief's last line is reached by scrolling, under the row and pressed through nothing.
      const last = dialog.getByText(LAST_LINE, { exact: true });

      await last.scrollIntoViewIfNeeded();
      expect((await rect(last)).top).toBeGreaterThanOrEqual((await rect(tabs)).bottom - 1);
      expect(await reached(page, last)).toBe(true);

      // The talk tab fills the sheet under the row once the head has gone, its box on the sheet's bottom edge.
      await tabs.getByRole("tab", { name: wording("todo.label.discussion"), exact: true }).tap();

      const box = dialog.locator("textarea").first();

      await box.waitFor({ state: "visible", timeout: 10_000 });
      // Brought back to the head and carried on again by a finger on the talk itself, the head goes and the row holds.
      await swipe(page, scroll, 3, "down");
      expect((await rect(tabs)).top).toBeGreaterThan(sheet.top + 40);
      await swipe(page, scroll, 2, "up");
      expect(Math.abs((await rect(tabs)).top - sheet.top)).toBeLessThanOrEqual(1);

      const typed = await rect(box);

      expect(typed.bottom).toBeLessThanOrEqual(sheet.bottom + 1);
      expect(sheet.bottom - typed.bottom).toBeLessThan(80);
      expect(await reached(page, box)).toBe(true);
    } finally {
      await context.close();
    }
  }, 180_000);
});
