import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, fingerOn, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";
import { withPlace } from "../support/item-place";

import type { Browser, BrowserContext, Locator, Page } from "playwright-core";
import type { TodoBoard, TodoItem } from "../../apps/web/shared/types";

// The TODO panel's queue lines are the layer's sortable list (docs/web.md, 「Changing an order」 and the TODO panel's
// section): a waiting line stands a handle named for its number, a running line stands none. Space picks a line up,
// the arrows move it and Space sets it down, the whole queue order reaching the bot and the focus resting on the
// line where it lands; Escape puts it back and sends nothing. A mouse carries a line with the other lines sliding to
// make room while it is held, and at a phone's width a finger carries one by a long press on its handle.
// It drives the console tests/support/browser-console.ts stands up, serving its board through the page's own
// routes; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "todo-order-handle", password: "fixture-password-3961" };
const FIRST = 3961;
const SECOND = 3962;
const RUNNING = 3963;
const NOW = Math.floor(Date.now() / 1000);

function line(id: number, over: Partial<TodoItem> = {}): TodoItem {
  return withPlace({
    id,
    title: `item-${id}`,
    instruction: "Do the thing.",
    goal: null,
    background: null,
    conversation: [],
    requester: "requester-a",
    requesterId: null,
    chatId: null,
    approved: true,
    awaitingApproval: false,
    recommended: false,
    done: false,
    running: false,
    worker: null,
    priority: id - FIRST + 1,
    position: 0,
    status: "open",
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
    progress: null,
    stopped: null,
    holding: null,
    waiting: null,
    deployWaits: false,
    closing: null,
    deployHeld: false,
    holdPending: false,
    orderActive: false,
    seconds: null,
    spans: [],
    createdAt: NOW - 4_000,
    doneAt: null,
    ...over
  });
}

const LINES = [line(FIRST), line(SECOND), line(RUNNING, { liveState: "running", running: true, worker: "worker-a" })];

let browser: Browser | null = null;
let cookie = "";

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...ACCOUNT }) });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

// The bot's queue, kept in the order the panel last wrote it, so the read after a move answers the order that
// move left and every order the panel sends is held for the test to read.
async function standingBoard(context: BrowserContext): Promise<{ writes: { id: number; order: number[] }[] }> {
  let queue = LINES.map((one) => one.id);
  const writes: { id: number; order: number[] }[] = [];

  await context.route(/\/api\/todos(\?|$)/, async (route) => {
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON() as { action?: string; id?: number; order?: number[] };

      if (body.action === "reorder" && body.id !== undefined && Array.isArray(body.order)) {
        queue = body.order;
        writes.push({ id: body.id, order: body.order });
      }

      try {
        await route.fulfill({ json: {} });
      } catch {
        // A write the page let go of mid-flight answers nothing.
      }

      return;
    }

    try {
      const board = (await (await route.fetch()).json()) as TodoBoard;

      await route.fulfill({ json: { ...board, queue: queue.map((id) => LINES.find((one) => one.id === id)!) } });
    } catch {
      // A read the page let go of mid-flight — a reload landing while it stands — is nobody's news.
    }
  });

  return { writes };
}

// The panel's queue lines as they stand, by their numbers. The panel can stand twice over in the page, the
// drawer and the side beside it, so only the visible line is read.
async function stood(page: Page): Promise<number[]> {
  const ids = await page.locator("[data-todo-id]:visible").evaluateAll((rows) => rows.map((row) => Number(row.dataset.todoId)));

  return ids.filter((id) => LINES.some((one) => one.id === id));
}

const handleOf = (page: Page, id: number): Locator => page.locator(`[data-todo-id="${id}"]:visible`).getByRole("button", { name: wording("common.aria.move_named", { name: `#${id}` }), exact: true });

// The vertical shift the list item holding a line stands at now.
async function shiftOf(page: Page, id: number): Promise<number> {
  return await page.locator(`[data-todo-id="${id}"]:visible`).evaluate((row) => {
    const [, y] = getComputedStyle(row.closest("[data-sortable-item]")!).translate.split(" ");

    return Math.round(Number.parseFloat(y ?? "0"));
  });
}

// Space picks the line up once the list takes a carry again: while an order is on its way to the bot it takes none.
async function pickUp(page: Page, id: number): Promise<void> {
  const pressed = async (): Promise<string | null> => await handleOf(page, id).getAttribute("aria-pressed");

  await until(async () => {
    if ((await pressed()) !== "true") await page.keyboard.press("Space");

    return await pressed();
  }, (now) => now === "true");
}

async function centreOf(locator: Locator): Promise<{ x: number; y: number; height: number }> {
  const box = (await locator.boundingBox())!;

  return { x: box.x + box.width / 2, y: box.y + box.height / 2, height: box.height };
}

// Waits a bounded while for a read to hold, so an order sent on the keyboard is settled before the next key.
async function until<T>(read: () => Promise<T>, holds: (value: T) => boolean, ms = 10_000): Promise<T> {
  const stop = Date.now() + ms;

  for (;;) {
    const value = await read();

    if (holds(value) || Date.now() >= stop) return value;
    await new Promise((done) => setTimeout(done, 100));
  }
}

async function openPanel(page: Page): Promise<void> {
  await page.goto(`${origin}/`, { waitUntil: "load" });
  await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false, null, { timeout: 30_000 });

  const row = page.locator(`[data-todo-id="${FIRST}"]:visible`).first();

  if (!(await row.waitFor({ timeout: 10_000 }).then(() => true, () => false))) {
    await page.getByRole("button", { name: wording("todo.action.open_todo") }).click();
    await row.waitFor({ timeout: 10_000 });
  }

  await row.waitFor({ timeout: 10_000 });
  // At a phone's width the panel slides in as a sheet: it is measured once it stands still.
  await page.waitForFunction(() => document.getAnimations().every((one) => one.playState !== "running" || one.effect?.getComputedTiming().endTime === Infinity), null, { timeout: 10_000 });
}

describe.skipIf(!origin || !touchReady())("the TODO panel's queue lines carried by their handle", () => {
  for (const [width, height, phone] of [
    [1280, 900, false],
    [360, 780, true]
  ] as const) {
    test(`stand one handle per waiting line, and carry a line by the keys, the mouse${phone ? " and the finger" : ""}, sending the whole order, at ${width}px`, async () => {
      const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, serviceWorkers: "block", reducedMotion: "reduce" });
      const at = cookie.indexOf("=");

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
      const { writes } = await standingBoard(context);

      try {
        const page = await context.newPage();
        const named = (id: number): string => wording("common.aria.move_named", { name: `#${id}` });

        await openPanel(page);
        // The running line stands at the queue's head, pinned there whatever is written.
        expect(await stood(page)).toEqual([RUNNING, FIRST, SECOND]);

        // One compact handle at each waiting line, named by its number; the running line stands no handle.
        for (const id of [FIRST, SECOND]) expect(await handleOf(page, id).count()).toBe(1);
        expect(await page.getByRole("button", { name: named(RUNNING), exact: true }).count()).toBe(0);

        const boxes = await Promise.all([FIRST, SECOND].map(async (id) => (await handleOf(page, id).boundingBox())!));

        expect(boxes.map((one) => Math.round(one.width))).toEqual([24, 24]);
        expect(boxes[0]!.x).toBe(boxes[1]!.x);

        // Picked up, moved down a place and set down: the whole queue order is what the bot is asked for, the
        // running head included, and the focus rests on the line where it landed.
        await handleOf(page, FIRST).focus();
        await pickUp(page, FIRST);
        await page.keyboard.press("ArrowDown");
        // Still carried, nothing is sent; past the end the key holds it there.
        await page.keyboard.press("ArrowDown");
        expect(writes.length).toBe(0);
        await page.keyboard.press("Space");
        expect(await until(async () => await writes.length, (n) => n === 1)).toBe(1);
        expect(writes[0]).toEqual({ id: FIRST, order: [RUNNING, SECOND, FIRST] });
        expect(await until(async () => await page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? ""), (label) => label === named(FIRST))).toBe(named(FIRST));
        expect(await stood(page)).toEqual([RUNNING, SECOND, FIRST]);

        // Escape puts a carried line back and sends nothing, and the running head takes no line above it.
        await pickUp(page, FIRST);
        await page.keyboard.press("ArrowUp");
        await page.keyboard.press("ArrowUp");
        await page.keyboard.press("Escape");
        expect(await stood(page)).toEqual([RUNNING, SECOND, FIRST]);
        expect(writes.length).toBe(1);

        const from = await centreOf(handleOf(page, FIRST));
        const own = await centreOf(page.locator(`[data-todo-id="${FIRST}"]:visible`));
        const onto = await centreOf(page.locator(`[data-todo-id="${SECOND}"]:visible`));
        // The carried row lands once its own middle passes the other row's middle, wherever on it the handle stands.
        const aim = { x: from.x, y: from.y - (own.y - onto.y) - onto.height / 4 };

        if (!phone) {
          // The mouse lifts the last line and carries it up: while it is held the line it passed has slid down to
          // make room and the carried one stands under the pointer; set down, the order goes out.
          await page.mouse.move(from.x, from.y);
          await page.mouse.down();
          await page.mouse.move(aim.x, aim.y, { steps: 12 });
          expect(await page.locator("[data-sortable-carried]:visible").count()).toBe(1);
          expect(await shiftOf(page, SECOND)).toBeGreaterThan(0);
          expect(await shiftOf(page, FIRST)).toBeLessThan(0);
          expect(await shiftOf(page, RUNNING)).toBe(0);
          await page.mouse.up();
        } else {
          // A finger held on the handle carries the line up past the other one.
          await (await fingerOn(page)).swipe({ x: from.x, y: from.y }, aim, { holdMs: 700, steps: 14, restMs: 200 });
        }

        expect(await until(async () => await writes.length, (n) => n === 2)).toBe(2);
        expect(writes[1]).toEqual({ id: FIRST, order: [RUNNING, FIRST, SECOND] });
        expect(await until(async () => await stood(page), (ids) => ids[1] === FIRST)).toEqual([RUNNING, FIRST, SECOND]);

        // Let go outside the list, a carried line goes back and nothing is sent.
        const again = await centreOf(handleOf(page, FIRST));
        const away = { x: again.x + width, y: again.y + again.height };

        if (!phone) {
          await page.mouse.move(again.x, again.y);
          await page.mouse.down();
          await page.mouse.move(away.x, away.y, { steps: 8 });
          await page.mouse.up();
        } else {
          await (await fingerOn(page)).swipe({ x: again.x, y: again.y }, away, { holdMs: 700, steps: 10, restMs: 200 });
        }

        expect(await until(async () => await page.locator("[data-sortable-carried]").count(), (n) => n === 0)).toBe(0);
        expect(await stood(page)).toEqual([RUNNING, FIRST, SECOND]);
        expect(writes.length).toBe(2);

        // The wider handle column takes no sideways travel out of the panel.
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
