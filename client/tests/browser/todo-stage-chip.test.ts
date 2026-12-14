import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";
import { placeOf, withPlace } from "../support/item-place";

import type { Browser, BrowserContext, Page } from "playwright-core";
import type { ItemPlace, TodoBoard, TodoItem } from "../../apps/web/shared/types";

// A TODO row's state chip says the kind of the stage its job stands in and that stage of how many, after the state
// word while its report is reviewed, and a one-stage job stands its word alone (docs/web.md, the TODO panel's section). The chip
// keeps its height and its place on the row either way, at 1280 pixels and at a phone's 360. The same item is drawn
// twice, once with stages and once without, and the chip's box is read off the row each time.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up, and
// serves the board through the page's own route.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "todo-stage-chip", password: "fixture-password-4578" };
const ITEM = 1;
const NOW = Math.floor(Date.now() / 1000);

const SEATS = Array.from({ length: 5 }, () => ({ key: "implementation", role: null, agent: null, provider: null, model: null, taken: true, part: null, partIndex: null, parts: null }));

function item(place: ItemPlace): TodoItem {
  return withPlace({ goal: null, background: null, conversation: [],
    id: ITEM, title: "stage-fixture", instruction: "stage-fixture-brief", requester: "Owner", requesterId: 42, chatId: 42, approved: true,
    awaitingApproval: false, recommended: false, done: false, place, worker: "worker-a", priority: 1, position: 0,
    status: "leased", model: null, agent: "agent-a", ranOn: null, note: null, reports: [], unfinished: null, rejections: 0,
    dropReason: null, unfinishedResolvedAt: null, unfinishedResolution: null, heldAt: null, heldReason: null, heldKind: null,
    noticesOff: null, mergedInto: null, mergedAt: null, mergedIntoTitle: null, mergedFrom: [], attempts: 1, stopped: null,
    holding: null, waiting: null, deployWaits: false, jobStageSeats: SEATS, orderActive: false, seconds: null, spans: [], createdAt: NOW - 30, doneAt: null
  });
}

interface Chip {
  text: string;
  height: number;
  top: number;
  left: number;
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

async function open(width: number, place: ItemPlace): Promise<BrowserContext> {
  const phone = width < 640;
  const context = await browser!.newContext({ viewport: { width, height: phone ? 780 : 900 }, locale: "ko-KR", isMobile: phone, hasTouch: phone, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route(/\/api\/todos(\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return await route.continue();

    const board = (await (await route.fetch()).json()) as TodoBoard;

    await route.fulfill({ json: { ...board, queue: [item(place)], standing: { ...board.standing, queue: 1, running: 1 } } });
  });

  return context;
}

// The row's state chip as the browser drew it: its words, its height, and where it stands from the row's own corner.
async function chip(page: Page): Promise<Chip> {
  await page.goto(`${origin}/`, { waitUntil: "load" });

  const row = page.locator(`[data-todo-id="${ITEM}"]:visible`).first();

  if (!(await row.waitFor({ timeout: 10_000 }).then(() => true, () => false))) {
    await page.getByRole("button", { name: wording("todo.action.open_todo") }).click();
    await row.waitFor({ timeout: 10_000 });
  }

  const mark = row.locator("[data-item-state-chip]");

  await mark.waitFor({ state: "visible", timeout: 20_000 });

  return await row.evaluate((node) => {
    const own = node.getBoundingClientRect();
    const box = node.querySelector("[data-item-state-chip]")!.getBoundingClientRect();

    return { text: (node.querySelector("[data-item-state-chip]") as HTMLElement).innerText.trim(), height: box.height, top: box.top - own.top, left: box.left - own.left };
  });
}

async function drawn(width: number, place: ItemPlace): Promise<Chip> {
  const context = await open(width, place);

  try {
    return await chip(await context.newPage());
  } finally {
    await context.close();
  }
}

const working = wording("todo.label.state_working");
const reviewing = wording("todo.label.state_reviewing");
const kind = wording("agents.label.stage_implementation");

describe.skipIf(!origin || !touchReady())("the TODO row's stage chip", () => {
  for (const width of [1280, 360]) {
    test(`says the stage's kind and place and keeps its height and place, ${width}px wide`, async () => {
      const alone = await drawn(width, placeOf(ITEM, "working", { job: 91 }));
      const single = await drawn(width, placeOf(ITEM, "working", { job: 91, stage: 1, stages: 1 }));
      const staged = await drawn(width, placeOf(ITEM, "working", { job: 91, stage: 3, stages: 5 }));
      const reviewed = await drawn(width, placeOf(ITEM, "reviewing", { job: 91, stage: 2, stages: 4 }));

      expect(alone.text).toBe(working);
      expect(single.text).toBe(working);
      expect(staged.text).toBe(wording("todo.label.state_stage_kind", { kind, stage: "3", stages: "5" }));
      expect(reviewed.text).toBe(wording("todo.label.state_stage_kind_at", { state: reviewing, kind, stage: "2", stages: "4" }));

      for (const one of [single, staged, reviewed]) {
        expect(Math.abs(one.height - alone.height)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(one.top - alone.top)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(one.left - alone.left)).toBeLessThanOrEqual(0.5);
      }
    }, 120_000);
  }
});
