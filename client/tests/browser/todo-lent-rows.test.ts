import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";
import { withPlace } from "../support/item-place";

import type { Browser, BrowserContext, Page } from "playwright-core";
import type { TodoBoard, TodoItem } from "../../apps/web/shared/types";

// The TODO panel's rows lent to a unit's screen (bmo-ui's `docs/console-bundles.md`, the job queue rows): the items
// the screen names and no other, under no head, with the panel's own drag, ordering only those items, and its item
// window, at a phone's width and a desktop's. The stand-in screen lends the side panel a tab that holds the rows,
// and asked for one, a tab of its own ahead of it: an item the address names opens there all the same, once.
// It drives the console tests/support/browser-console.ts stands up, serving its board through the page's own
// routes; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "stepper", password: "fixture-password-2206" };
const FIRST = 4101;
const SECOND = 4102;
const NOW = Math.floor(Date.now() / 1000);

function line(id: number): TodoItem {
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
    worker: null,
    priority: 1,
    position: id,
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
    stopped: null,
    holding: null,
    waiting: null,
    deployWaits: false,
    orderActive: false,
    seconds: null,
    spans: [],
    createdAt: NOW - 4_000,
    doneAt: null
  });
}

const LINES = [line(FIRST), line(SECOND)];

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

interface Seen {
  asked: string[];
  writes: unknown[];
}

async function open(width: number, height: number): Promise<{ context: BrowserContext; seen: Seen }> {
  const phone = width < 640;
  const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");
  const seen: Seen = { asked: [], writes: [] };
  let queue = LINES;

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route(/\/api\/todos(\?|$)/, async (route) => {
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON() as { order?: number[] };

      seen.writes.push(body);
      if (body.order !== undefined) queue = body.order.map((id, place) => ({ ...LINES.find((one) => one.id === id)!, position: place }));

      return await route.fulfill({ json: { ok: true } });
    }

    seen.asked.push(new URL(route.request().url()).searchParams.get("ids") ?? "");

    const board: TodoBoard = {
      queue,
      pending: [],
      held: [],
      merged: [],
      done: [],
      doneTotal: 0,
      dropped: [],
      droppedTotal: 0,
      choices: { workers: [], chats: [], requesters: [] },
      standing: { queue: queue.length, running: 0, deploy: 0, deploying: 0, pending: 0, held: 0, merged: 0 },
      paused: false,
      deployHold: null
    };

    await route.fulfill({ json: board });
  });
  await context.route(/\/api\/todos\/\d+$/, (route) => route.fulfill({ json: LINES.find((one) => route.request().url().endsWith(`/${one.id}`))! }));
  await context.route(/\/api\/todos\/\d+\/(notes|reports|reviews)(\?|$)/, (route) => route.fulfill({ json: [] }));

  return { context, seen };
}

// The lent rows, where the panel stands open beside the page, or behind the panel's button where it does not.
async function showRows(page: Page): Promise<void> {
  const row = page.locator(`[data-todo-id="${FIRST}"]:visible`);
  const opener = page.getByRole("button", { name: wording("todo.action.open_todo") });

  await row.or(opener).first().waitFor({ timeout: 30_000 });

  if (!(await row.isVisible())) {
    await opener.click();
    await row.waitFor({ timeout: 10_000 });
  }
}

const itemWindow = (page: Page, title: string) => page.getByRole("dialog").filter({ has: page.locator("[data-item-top]") }).getByText(title).first();

const itemWindows = (page: Page) => page.getByRole("dialog").filter({ has: page.locator("[data-item-top]") });

const stood = (page: Page): Promise<number[]> => page.locator("[data-todo-id]:visible").evaluateAll((rows) => rows.map((row) => Number(row.dataset.todoId)));

describe.skipIf(!origin || !touchReady())("the TODO rows lent to a unit's screen", () => {
  for (const viewport of [{ width: 1500, height: 950 }, { width: 390, height: 844 }]) {
    test(`lists the named items, reorders them among themselves and opens one at ${viewport.width}px`, async () => {
      const { context, seen } = await open(viewport.width, viewport.height);

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/screen-a?rows=${FIRST},${SECOND}`, { waitUntil: "load" });
        await showRows(page);
        expect(await stood(page)).toEqual([FIRST, SECOND]);
        // The console's own panel may have read its whole board before the screen lent its tab.
        expect([...new Set(seen.asked.filter((ids) => ids !== ""))]).toEqual([`${FIRST},${SECOND}`]);
        expect(await page.getByRole("searchbox").filter({ visible: true }).count()).toBe(0);
        expect(await page.getByRole("button", { name: wording("todo.action.auto_pause") }).filter({ visible: true }).count()).toBe(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

        const handle = page.locator(`[data-todo-id="${FIRST}"]:visible`).getByRole("button", { name: wording("common.aria.move_named", { name: `#${FIRST}` }), exact: true });

        await handle.focus();
        await page.keyboard.press("Space");
        await page.keyboard.press("ArrowDown");
        await page.keyboard.press("Space");
        // The hidden copy of the panel stands first in the page, so only the rows on screen are read.
        await page.waitForFunction(
          ([second]) => [...document.querySelectorAll<HTMLElement>("[data-todo-id]")].find((row) => row.checkVisibility())?.dataset.todoId === String(second),
          [SECOND] as const
        );
        expect(seen.writes).toEqual([{ action: "reorder", id: FIRST, order: [SECOND, FIRST], among: true }]);

        await page.locator(`[data-todo-id="${SECOND}"]:visible`).getByText(`item-${SECOND}`).click();
        // The drawer is a dialog holding the same words, so the item window is told by its own head.
        await itemWindow(page, `item-${SECOND}`).waitFor({ timeout: 10_000 });
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`opens the item an address names at ${viewport.width}px`, async () => {
      const { context } = await open(viewport.width, viewport.height);

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/screen-a?rows=${FIRST},${SECOND}`, { waitUntil: "load" });
        await showRows(page);
        await page.goto(`${origin}/screen-a?rows=${FIRST},${SECOND}&todo=${FIRST}`, { waitUntil: "load" });
        // The drawer is a dialog holding the same words, so the item window is told by its own head.
        await itemWindow(page, `item-${FIRST}`).waitFor({ timeout: 30_000 });
        expect(await itemWindows(page).count()).toBe(1);
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`opens one window for an item the address names while the screen's tabs show no rows at ${viewport.width}px`, async () => {
      const { context } = await open(viewport.width, viewport.height);

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/screen-a?tabs=on&rows=${FIRST},${SECOND}&todo=${FIRST}`, { waitUntil: "load" });
        await itemWindow(page, `item-${FIRST}`).waitFor({ timeout: 30_000 });
        expect(await itemWindows(page).count()).toBe(1);
        expect(await page.locator("[data-todo-id]:visible").count()).toBe(0);
        await itemWindows(page).locator("[data-item-close]").click();
        await page.waitForURL((url) => !url.searchParams.has("todo"));
        await itemWindows(page).waitFor({ state: "detached" });
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`opens one window once the rows were shown and the screen's other tab is chosen at ${viewport.width}px`, async () => {
      const { context } = await open(viewport.width, viewport.height);

      try {
        const page = await context.newPage();
        const tab = (name: string) => page.getByRole("tab", { name }).filter({ visible: true });

        await page.goto(`${origin}/screen-a?tabs=on&rows=${FIRST},${SECOND}`, { waitUntil: "load" });

        const opener = page.getByRole("button", { name: wording("todo.action.open_todo") });

        await tab("rows").or(opener).first().waitFor({ timeout: 30_000 });
        if (!(await tab("rows").isVisible())) await opener.click();
        await tab("rows").click();
        await page.locator(`[data-todo-id="${FIRST}"]:visible`).waitFor({ timeout: 10_000 });
        await tab("own").click();
        if (viewport.width < 1280) {
          await page.getByRole("button", { name: wording("side.action.close") }).click();
          await tab("own").waitFor({ state: "detached" });
        }
        // The road an item link pressed in an embedded page takes, which moves the address without loading the page.
        await page.evaluate((item) => window.postMessage({ kind: "bmo-todo-open", item }, window.location.origin), FIRST);
        await itemWindow(page, `item-${FIRST}`).waitFor({ timeout: 10_000 });
        expect(await itemWindows(page).count()).toBe(1);
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
