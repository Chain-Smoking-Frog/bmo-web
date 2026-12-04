import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { placeOf } from "../support/item-place";

import type { Browser, BrowserContext, Page } from "playwright-core";
import type { JobQuestion, TodoBoard, TodoItem } from "../../apps/web/shared/types";

// The TODO modal's head row (docs/web.md, the TODO modal): the number and the title, the state chips and the close
// mark stand on one row, the close mark at the head's top right corner, the create button just before it. Where the
// title wraps the row grows to its lines and the close mark stays at the top. Nothing stands over another, the close
// mark is what a press on it reaches, and the press closes the item. The close mark is still what the dialog focuses
// first, though the running state's chip now stands before it on the row. The row is drawn full: a running item
// carrying an unfinished note and a question waiting on its answer. Read off the page at 1280 pixels, where the item
// is a dialog, and at 360 on a touch screen, where it is a drawer, in the title's own language and, at 360, in another
// one, where the line reading the title stands over it in the same column.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up, and
// serves the board through the page's own route.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "stepper", password: "fixture-password-2206" };
const ITEM = 1;
const NOW = Math.floor(Date.now() / 1000);
const QUESTION: JobQuestion = {
  id: 71,
  todoId: ITEM,
  asker: "job-1",
  question: "Which way?",
  options: ["way-a", "way-b"],
  recommended: 0,
  recommendation: null,
  why: "Both work.",
  askedAt: NOW - 60,
  dueAt: NOW + 3_600,
  chosen: null,
  answer: null,
  pausedLeft: null,
  settledAt: null,
  settledBy: null
};
const LONG_TITLE = "item-title that runs on long enough to wrap onto several lines of the head at a phone's width";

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
    progress: null,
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
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

async function open(width: number, height: number, title: string, locale = "ko-KR"): Promise<BrowserContext> {
  const phone = width < 640;
  const context = await browser!.newContext({ viewport: { width, height }, locale, isMobile: phone, hasTouch: phone, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route(/\/api\/todos(\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return await route.continue();

    const board = (await (await route.fetch()).json()) as TodoBoard;

    await route.fulfill({ json: { ...board, queue: [item(title)], standing: { ...board.standing, queue: 1 } } });
  });
  await context.route(/\/api\/questions(\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return await route.continue();

    await route.fulfill({ json: [QUESTION] });
  });
  await context.route(new RegExp(`/api/todos/${ITEM}/work-order$`), (route) => route.fulfill({ status: 204, body: "" }));

  return context;
}

interface Box {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

// The head's parts as the browser drew them in the open item, with the line height the title is set at and what a
// press at the close mark's centre lands on.
async function head(page: Page) {
  const sheet = page.locator('[role="dialog"][data-state="open"]:has([data-item-head])');

  await sheet.locator("[data-item-close]").waitFor({ state: "visible", timeout: 20_000 });
  await sheet.locator("[data-item-state] [data-awaiting-question]").waitFor({ state: "visible", timeout: 20_000 });

  return await sheet.evaluate((root) => {
    const rect = (selector: string): Box => {
      const box = root.querySelector(selector)!.getBoundingClientRect();

      return { top: box.top, bottom: box.bottom, left: box.left, right: box.right };
    };
    const headBox = root.querySelector("[data-item-head]") as HTMLElement;
    const close = rect("[data-item-close]");
    const title = root.querySelector("[data-item-title]") as HTMLElement;
    const create = root.querySelector("[data-item-top] [data-item-state] ~ *") as HTMLElement;
    const pressed = document.elementFromPoint((close.left + close.right) / 2, (close.top + close.bottom) / 2);

    return {
      head: { ...rect("[data-item-head]"), paddingTop: parseFloat(getComputedStyle(headBox).paddingTop), paddingRight: parseFloat(getComputedStyle(headBox).paddingRight) },
      heading: rect("[data-item-heading]"),
      title: rect("[data-item-title]"),
      titleLine: parseFloat(getComputedStyle(title).lineHeight),
      reading: root.querySelector("[data-item-heading] [data-reading]") !== null,
      state: rect("[data-item-state]"),
      firstChip: rect("[data-item-state] > :first-child"),
      create: create.getBoundingClientRect().toJSON() as Box,
      close,
      closeReached: pressed?.closest("[data-item-close]") !== null
    };
  });
}

const CASES = [
  { width: 1280, height: 900, title: "item-title", locale: "en-US", wraps: false, reading: false },
  { width: 360, height: 780, title: LONG_TITLE, locale: "en-US", wraps: true, reading: false },
  { width: 360, height: 780, title: LONG_TITLE, locale: "ko-KR", wraps: true, reading: true }
];

describe.skipIf(!origin || !touchReady())("the TODO modal's head row", () => {
  for (const one of CASES) {
    test(`stands the title, the state and the close on one row, the close at the top right, ${one.width}px wide, ${one.locale}`, async () => {
      const context = await open(one.width, one.height, one.title, one.locale);

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/?todo=${ITEM}`, { waitUntil: "load" });

        const drawn = await head(page);

        // One row: the state, the create button and the close mark each stand within the title's own lines, or the
        // line reading the title where one stands over it. The create button and the close share one centre line,
        // and the state's first chip stands within it; where the chips stand on one line, they share it too.
        expect(drawn.reading).toBe(one.reading);
        const lineOne = one.reading ? drawn.heading : drawn.title;
        const centre = (box: Box) => (box.top + box.bottom) / 2;

        for (const part of [drawn.state, drawn.create, drawn.close]) {
          expect(part.top).toBeLessThan(lineOne.bottom);
          expect(part.bottom).toBeGreaterThan(lineOne.top);
        }
        expect(Math.abs(centre(drawn.create) - centre(drawn.close))).toBeLessThanOrEqual(1);
        expect(drawn.firstChip.top).toBeGreaterThanOrEqual(drawn.close.top - 1);
        expect(drawn.firstChip.bottom).toBeLessThanOrEqual(drawn.close.bottom + 1);
        if (drawn.state.bottom - drawn.state.top <= drawn.close.bottom - drawn.close.top + 1) {
          expect(Math.abs(centre(drawn.firstChip) - centre(drawn.close))).toBeLessThanOrEqual(1);
        }
        // Left to right with nothing over another: the title, the state, the create button, the close mark. The
        // chips wrap onto lines of their own before the title is narrowed below a quarter of the head's width.
        expect(drawn.heading.right).toBeLessThanOrEqual(drawn.state.left);
        expect(drawn.title.right - drawn.title.left).toBeGreaterThanOrEqual((drawn.head.right - drawn.head.left) / 4);
        expect(drawn.state.right).toBeLessThanOrEqual(drawn.create.left);
        expect(drawn.create.right).toBeLessThanOrEqual(drawn.close.left);
        // The close mark at the head's top right corner, inside its padding.
        expect(Math.abs(drawn.head.right - drawn.head.paddingRight - drawn.close.right)).toBeLessThanOrEqual(1);
        expect(Math.abs(drawn.close.top - drawn.head.top - drawn.head.paddingTop)).toBeLessThanOrEqual(4);
        // Where the title wraps, the row grows to its lines and the close mark stays at the top.
        const lines = Math.round((drawn.title.bottom - drawn.title.top) / drawn.titleLine);

        expect(lines > 1).toBe(one.wraps);
        expect(drawn.close.bottom).toBeLessThanOrEqual(drawn.title.top + 2 * drawn.titleLine);
        // A press at the close mark reaches it, and closes the item.
        expect(drawn.closeReached).toBe(true);
        await page.locator('[role="dialog"][data-state="open"] [data-item-close]').click();
        await page.locator('[role="dialog"][data-state="open"]:has([data-item-head])').waitFor({ state: "detached", timeout: 10_000 });
      } finally {
        await context.close();
      }
    }, 60_000);
  }

  test("still puts the first focus on the close, with the running state's chip before it, at 1280px", async () => {
    const context = await open(1280, 900, "item-title");

    try {
      const page = await context.newPage();

      await page.goto(`${origin}/?todo=${ITEM}`, { waitUntil: "load" });
      await page.locator("[data-item-state-log]").waitFor({ state: "visible", timeout: 20_000 });
      await page.waitForFunction(() => document.activeElement?.hasAttribute("data-item-close") === true, null, { timeout: 20_000 });
    } finally {
      await context.close();
    }
  }, 60_000);
});
