import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";
import { withPlace } from "../support/item-place";

import type { Browser, BrowserContext, Locator, Page } from "playwright-core";
import type { ItemPlace, ItemPlaceState, TodoBoard, TodoItem } from "../../apps/web/shared/types";

// Why a row in the queue with no job of the item under way says on a line of its own (docs/web.md, the TODO panel's
// section): the note its orderer left, standing as it was written, ahead of the reason the agency keeps on the item
// itself, in the console's own words for the code (the agency's `docs/api.md`, 「item states」). A row where no reason
// stands says nothing on the line, and so does a row that is not at the queue's `waiting` however a code is kept on
// the item; the queue standing's line keeps saying what it says.
//
// It drives the console tests/support/browser-console.ts stands up, serving its board through the page's own routes,
// at a desk's width and at a phone's. The suite stands up no console, so there it skips.

// The app configuration bmo-ui reads its zone and its date words from, as the console sets it (nuxt.config.ts), which
// a file that only drives a page does not bring with it.
Object.assign(globalThis, { useAppConfig: () => ({ bmoUi: { zone: "Asia/Seoul", locale: "ko-KR", dateLocale: "ko" } }) });

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "todo-wait-reason", password: "fixture-password-4791" };

const CLOSED = 7301; // a job of it ended and the item is not closed: the reason the end kept is the close's
const STOPPED = 7302; // its last Job stopped and the item went back to the queue for a rerun
const NOTED = 7303; // the note its orderer left, standing ahead of any code
const BARE = 7304; // no job of it ever ended and no note: the queue's reading is not this line's
const WORKING = 7305; // not at the queue's waiting, however a code is kept on the item

const NOTE = "the release is cut by hand before the door is fixed";
const WIDTHS = [
  { width: 1_280, height: 900, phone: false },
  { width: 360, height: 780, phone: true }
] as const;

// A place of a fixture's own: the code the fixture means, and the wait and the reason it lays down beside it.
function place(id: number, state: ItemPlaceState, over: Partial<ItemPlace> = {}): ItemPlace {
  return {
    item: id,
    state,
    job: null,
    stage: null,
    stages: null,
    liveStage: null,
    reviewWaits: null,
    repository: null,
    commit: null,
    waitingCommits: [],
    wait: null,
    waitReason: null,
    jobWaiting: null,
    jobStalled: null,
    jobLooping: null,
    heldBy: null,
    at: null,
    ...over
  };
}

function row(id: number, over: Partial<TodoItem> = {}): TodoItem {
  return withPlace({
    id,
    title: `item-title-${id}`,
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
    priority: id,
    position: id,
    status: "open",
    model: null,
    agent: null,
    ranOn: null,
    note: null,
    reports: [],
    unfinished: null,
    rejections: 0,
    dropReason: null,
    unfinishedResolvedAt: null,
    unfinishedResolution: null,
    heldAt: null,
    heldReason: null,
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
    createdAt: 1_790_000_000,
    doneAt: null,
    ...over
  });
}

// The board as the page reads it, its queue replaced with these rows: three waiting with a reason each, one waiting
// with none, and one at work with a code kept on it all the same.
const FIXTURES: TodoItem[] = [
  row(CLOSED, { place: place(CLOSED, "waiting", { waitReason: "close-wait" }) }),
  row(STOPPED, { place: place(STOPPED, "waiting", { waitReason: "job-stopped" }) }),
  row(NOTED, { place: place(NOTED, "waiting", { wait: { named: null, reason: NOTE }, waitReason: "hold-released" }) }),
  row(BARE, { place: place(BARE, "waiting") }),
  row(WORKING, { place: place(WORKING, "working", { waitReason: "close-wait" }) })
];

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

async function stood(viewport: (typeof WIDTHS)[number]): Promise<BrowserContext> {
  const context = await browser!.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    isMobile: viewport.phone,
    hasTouch: viewport.phone,
    serviceWorkers: "block",
    reducedMotion: "reduce"
  });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

  await context.route(/\/api\/todos(\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return await route.continue();

    const board = (await (await route.fetch()).json()) as TodoBoard;

    await route.fulfill({
      json: {
        ...board,
        queue: FIXTURES,
        pending: [],
        held: [],
        merged: []
      }
    });
  });
  // The row pressed open answers as the board's row does, so the item's window reads the same fixture row (the
  // press is taken by the title, and the window opens on the item the row is).
  await context.route(/\/api\/todos\/(\d+)($|\?)/, (route) => {
    if (route.request().method() !== "GET") return route.continue();

    const asked = Number(/\/api\/todos\/(\d+)/.exec(route.request().url())?.[1]);
    const found = FIXTURES.find((one) => one.id === asked);

    return found === undefined ? route.continue() : route.fulfill({ json: found });
  });

  return context;
}

// The panel stood open with every fixture row settled: on a desk beside the page, on a phone behind the title bar's
// button.
async function opened(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();

  await page.goto(`${origin}/`, { waitUntil: "domcontentloaded" });

  await page.waitForFunction(() => {
    const root: (Element & { __vue_app__?: { $nuxt?: { isHydrating?: boolean } } }) | null = document.querySelector("#__nuxt");

    return root?.__vue_app__?.$nuxt?.isHydrating === false;
  }, undefined, { timeout: 60_000 });

  const first = page.locator(`[data-todo-id="${CLOSED}"]:visible`).first();
  const opener = page.getByRole("button", { name: wording("todo.action.open_todo") });

  await first.or(opener).first().waitFor({ timeout: 30_000 });

  if (!(await first.isVisible())) {
    await opener.click();
    await first.waitFor({ timeout: 10_000 });
  }

  for (const id of [CLOSED, STOPPED, NOTED, BARE, WORKING]) await page.locator(`[data-todo-id="${id}"]:visible`).first().scrollIntoViewIfNeeded();

  await page.waitForFunction(() => document.getAnimations().every((one) => one.playState !== "running" || one.effect?.getComputedTiming().endTime === Infinity), null, { timeout: 10_000 });

  return page;
}

// The line of the row that says why the item waits, or nothing where no reason stands.
function line(page: Page, id: number): Locator {
  return page.locator(`[data-todo-id="${id}"]:visible [data-item-wait-reason]`).first();
}

// The dialogs laid out on the screen, the drawer among them: one drawn by a panel no one is looking at is on the
// page and not on the screen, so only what is laid out counts (tests/browser/todo-back.test.ts).
async function openSheets(page: Page): Promise<number> {
  return await page.evaluate(
    () =>
      [...document.querySelectorAll('[role="dialog"][data-state="open"]')]
        .filter((sheet) => (sheet as HTMLElement).offsetParent !== null || getComputedStyle(sheet).position === "fixed").length
  );
}

describe.skipIf(!origin || !touchReady())("why the waiting row waits, on its own line", () => {
  test("says the kept reason in the console's words, and the note ahead of any code, at a desk", async () => {
    const context = await stood(WIDTHS[0]!);

    try {
      const page = await opened(context);

      // The row waiting only for its close says so on its chip and says nothing again on the line.
      expect(await page.locator(`[data-todo-id="${CLOSED}"]:visible [data-item-wait-reason]`).count()).toBe(0);
      expect((await page.locator(`[data-todo-id="${CLOSED}"]:visible [data-item-state-chip]`).first().innerText()).trim()).toBe(
        wording("todo.label.state_close_wait")
      );
      expect((await line(page, STOPPED).innerText()).trim()).toBe(wording("todo.label.reason_job_stopped"));

      // The note the orderer left stands as it was written, ahead of the code the agency kept beside it.
      expect((await line(page, NOTED).innerText()).trim()).toBe(NOTE);

      // A row where no reason stands says nothing on this line, and neither does a row that is not at the queue's
      // waiting however a code is kept on the item.
      expect(await page.locator(`[data-todo-id="${BARE}"]:visible [data-item-wait-reason]`).count()).toBe(0);
      expect(await page.locator(`[data-todo-id="${WORKING}"]:visible [data-item-wait-reason]`).count()).toBe(0);
    } finally {
      await context.close();
    }
  }, 180_000);

  test("keeps the line on the row at a phone's width, inside the row's own width", async () => {
    const context = await stood(WIDTHS[1]!);

    try {
      const page = await opened(context);

      expect((await page.locator(`[data-todo-id="${CLOSED}"]:visible [data-item-state-chip]`).first().innerText()).trim()).toBe(
        wording("todo.label.state_close_wait")
      );

      // The line wraps inside the row and never runs past its edge: the row and the line are measured side by side.
      const boxes = await page.evaluate((id) => {
        const row = document.querySelector(`[data-todo-id="${id}"]`) as HTMLElement | null;
        const line = row?.querySelector("[data-item-wait-reason]") as HTMLElement | null;

        if (row === null || line === null) return null;

        return { row: row.getBoundingClientRect().width, line: line.getBoundingClientRect().width };
      }, String(STOPPED));

      expect(boxes).not.toBeNull();
      expect(boxes!.line).toBeLessThanOrEqual(boxes!.row + 0.5);

      // The page never scrolls sideways with the line standing: the document is no wider than the window.
      const wide = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, window: window.innerWidth }));

      expect(wide.scroll).toBeLessThanOrEqual(wide.window + 1);
    } finally {
      await context.close();
    }
  }, 180_000);

  test("keeps the row's press whole on a phone: the title opens the item, and Back closes it again", async () => {
    const context = await stood(WIDTHS[1]!);

    try {
      const page = await opened(context);
      const standing = await openSheets(page);

      // The press is taken by the title alone: the drag handle that stands before the row is no press of it (the
      // handle is the only thing that starts a carry, and a press anywhere else on the row opens it).
      await page.locator(`[data-todo-id="${CLOSED}"]:visible button:not([data-sortable-handle])`).first().tap();

      await page.waitForFunction(
        (count) =>
          [...document.querySelectorAll('[role="dialog"][data-state="open"]')]
            .filter((sheet) => (sheet as HTMLElement).offsetParent !== null || getComputedStyle(sheet).position === "fixed").length ===
          count,
        standing + 1,
        { timeout: 10_000 }
      );

      await page.evaluate(() => history.back());

      await page.waitForFunction(
        (count) =>
          [...document.querySelectorAll('[role="dialog"][data-state="open"]')]
            .filter((sheet) => (sheet as HTMLElement).offsetParent !== null || getComputedStyle(sheet).position === "fixed").length ===
          count,
        standing,
        { timeout: 10_000 }
      );
    } finally {
      await context.close();
    }
  }, 180_000);
});
