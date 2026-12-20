import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { placeOf } from "../support/item-place";
import { wording } from "../../apps/web/shared/wording";

import type { Browser } from "playwright-core";
import type { ListedRoom, TodoBoard, TodoItem } from "../../apps/web/shared/types";

// The side drawer on a phone (docs/web.md, 「The side panel」): closed, it stays built and hidden, so opening it again
// shows the same list at the place it was scrolled to, reading nothing again. Off the screen it is no layer the back
// gesture waits on, and opened again it is one the back gesture closes. Closed, the focus goes back to what opened it
// that time, never to what opened it first.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "side-drawer-kept", password: "fixture-password-4739" };
const ITEMS = 30;
const SCROLLED = 240;
const ROOMS = 40;
const NOW = Math.floor(Date.now() / 1000);

function item(id: number): TodoItem {
  return {
    id,
    title: `item-title-${id}`,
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
    priority: 1, position: id,
    status: "approved",
    model: null,
    agent: null,
    ranOn: null,
    note: null,
    reports: [],
    unfinished: null,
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
    place: placeOf(id, "working", { job: id })
  };
}

function room(chatId: number): ListedRoom {
  return {
    chatId,
    title: `room-title-${chatId}`,
    agent: null,
    messageCount: 1,
    lastMessageAt: NOW - chatId,
    pinned: false,
    unread: 0,
    firstUnread: null,
    readTo: null,
    writable: true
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

describe.skipIf(!origin || !touchReady())("the phone's side drawer, closed", () => {
  test("keeps its list and scroll place and reads nothing again as it reopens, 390px wide", async () => {
    const context = await browser!.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block" });
    const at = cookie.indexOf("=");

    await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
    await context.route(/\/api\/todos(\?|$)/, async (route) => {
      if (route.request().method() !== "GET") return await route.continue();

      const board = (await (await route.fetch()).json()) as TodoBoard;
      const queue = Array.from({ length: ITEMS }, (_, index) => item(index + 1));

      await route.fulfill({ json: { ...board, queue, standing: { ...board.standing, queue: ITEMS } } });
    });

    try {
      const page = await context.newPage();
      let reads = 0;

      page.on("request", (request) => {
        if (request.method() === "GET" && new URL(request.url()).pathname.endsWith("/api/todos")) reads++;
      });
      await page.goto(`${origin}/`, { waitUntil: "load" });

      const opener = page.locator('button[aria-label*="TODO"]:visible').first();
      const drawer = page.locator(".side-drawer");
      const list = drawer.locator("[aria-busy].overflow-y-auto");

      await opener.waitFor({ state: "visible", timeout: 20_000 });
      // Nothing of the drawer stands before its first opening.
      expect(await drawer.count()).toBe(0);
      // The first opening is made while another element holds the focus, as a link in the page would.
      await opener.evaluate((button) => {
        const other = document.body.appendChild(document.createElement("button"));

        other.dataset.firstHolder = "";
        other.focus();
        (button as HTMLElement).click();
      });
      await list.locator("[data-todo-id]").nth(ITEMS - 1).waitFor({ state: "attached", timeout: 20_000 });
      await list.evaluate((element, top) => {
        element.scrollTop = top;
        element.setAttribute("data-kept-mark", "");
      }, SCROLLED);

      await page.keyboard.press("Escape");
      await drawer.waitFor({ state: "hidden", timeout: 20_000 });
      await page.waitForFunction(() => !document.documentElement.hasAttribute("data-sheet-closing"), null, { timeout: 5_000 });

      await page.locator(".side-drawer:not([data-dismissable-layer])").waitFor({ state: "attached", timeout: 5_000 });

      const before = reads;
      const address = page.url();

      await opener.tap();
      await drawer.waitFor({ state: "visible", timeout: 20_000 });
      await page.waitForTimeout(600);

      expect(await list.evaluate((element) => ({ kept: element.hasAttribute("data-kept-mark"), top: element.scrollTop }))).toEqual({ kept: true, top: SCROLLED });
      expect(reads).toBe(before);

      await page.goBack();
      await drawer.waitFor({ state: "hidden", timeout: 20_000 });
      expect(page.url()).toBe(address);
      await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label")?.includes("TODO"), null, { timeout: 5_000 });

      // Opened again, a tap beside the drawer closes it, and so does its own close button.
      for (const close of [() => page.touchscreen.tap(20, 420), () => drawer.getByRole("button", { name: wording("side.action.close"), exact: true }).tap()]) {
        await opener.tap();
        await drawer.waitFor({ state: "visible", timeout: 20_000 });
        await page.waitForTimeout(600);
        await close();
        await drawer.waitFor({ state: "hidden", timeout: 20_000 });
        expect(page.url()).toBe(address);
      }
    } finally {
      await context.close();
    }
  }, 120_000);

  test("keeps the sidebar's scroll place as it reopens, and the back gesture and a tap beside close it, 390px wide", async () => {
    const context = await browser!.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block" });
    const at = cookie.indexOf("=");

    await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
    await context.route(/\/api\/rooms(\?|$)/, async (route) => {
      if (route.request().method() !== "GET") return await route.continue();

      await route.fulfill({ json: Array.from({ length: ROOMS }, (_, index) => room(index + 1)) });
    });

    try {
      const page = await context.newPage();

      await page.goto(`${origin}/`, { waitUntil: "load" });

      const opener = page.locator("[data-title-bar] button[aria-label]").first();
      const drawer = page.locator("[data-vaul-drawer-direction=left]");
      const scrolling = "[data-kept-scroll]";

      await opener.waitFor({ state: "visible", timeout: 20_000 });
      // A tap before the console has hydrated opens nothing.
      await page.waitForLoadState("networkidle");
      await opener.tap();
      await drawer.waitFor({ state: "visible", timeout: 20_000 });
      await drawer.getByText(`room-title-${ROOMS}`).waitFor({ state: "attached", timeout: 20_000 });
      await page.waitForTimeout(600);

      const top = await drawer.evaluate((root) => {
        const target = [root, ...root.querySelectorAll("*")].find((element) => element.scrollHeight > element.clientHeight + 40 && ["auto", "scroll"].includes(getComputedStyle(element).overflowY));

        if (!target) return -1;

        target.scrollTop = 60;
        target.setAttribute("data-kept-scroll", "");

        return target.scrollTop;
      });

      expect(top).toBeGreaterThan(0);

      await page.keyboard.press("Escape");
      await drawer.waitFor({ state: "hidden", timeout: 20_000 });
      await page.waitForFunction(() => !document.querySelector("[data-vaul-drawer-direction=left][data-dismissable-layer]"), null, { timeout: 5_000 });

      const address = page.url();

      await opener.tap();
      await drawer.waitFor({ state: "visible", timeout: 20_000 });
      await page.waitForTimeout(600);
      expect(await drawer.locator(scrolling).evaluate((element) => element.scrollTop)).toBe(top);

      await page.goBack();
      await drawer.waitFor({ state: "hidden", timeout: 20_000 });
      expect(page.url()).toBe(address);

      await opener.tap();
      await drawer.waitFor({ state: "visible", timeout: 20_000 });
      await page.waitForTimeout(600);
      await page.touchscreen.tap(385, 180);
      await drawer.waitFor({ state: "hidden", timeout: 20_000 });
      expect(page.url()).toBe(address);
    } finally {
      await context.close();
    }
  }, 120_000);
});
