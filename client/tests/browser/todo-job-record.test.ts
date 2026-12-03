import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { withPlace } from "../support/item-place";

import type { Browser, BrowserContext, Page } from "playwright-core";
import type { AgentLogLine, AgentLogPage, ItemRuns, TodoBoard, TodoItem, WorkOrderView, WorkTask } from "../../apps/web/shared/types";

// A finished item's jobs and its steps' logs (docs/web.md, the TODO modal's job record and its work order steps): a dropped
// item stands every job that carried it on its progress tab, each opening its own log, and a step of its work order opens
// the log of the job it ran in.
//
// It drives the console tests/support/browser-console.ts stands up, serving what the dialog reads through the page's
// own routes; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "todo-job-record", password: "fixture-password-4240" };
const ITEM = 4240;
const AGENT = "agent-a";
const NOW = Math.floor(Date.now() / 1000);
const [OLDER, NEWER] = [31, 32];

function item(): TodoItem {
  return withPlace({ goal: null, background: null, conversation: [],
    id: ITEM, title: "item-title", instruction: "item-instruction", requester: "Owner", requesterId: 42, chatId: 42, approved: true,
    awaitingApproval: false, recommended: false, done: true, running: false, liveState: null, worker: "repo-a", priority: 1, position: 0,
    status: "dropped", model: null, agent: null, ranOn: null, note: null, reports: [], unfinished: null, rejections: 0,
    unfinishedResolvedAt: null, unfinishedResolution: null, heldAt: null, heldReason: null, dropReason: null, heldKind: null,
    noticesOff: null, mergedInto: null, mergedAt: null, mergedIntoTitle: null, mergedFrom: [], attempts: 2, progress: null,
    stopped: null, holding: null, waiting: null, deployWaits: false, closing: null, deployHeld: false, holdPending: false,
    orderActive: false, seconds: null, spans: [], createdAt: NOW - 7_200, doneAt: NOW - 600
  });
}

const RUNS: ItemRuns = {
  attempts: 2, seconds: 900, ranOn: null, plan: [], latest: null, figures: null,
  jobs: [
    { job: NEWER, run: `job-${NEWER}`, agent: AGENT, state: "ended", startedAt: NOW - 1_800, finishedAt: NOW - 1_200 },
    { job: OLDER, run: `job-${OLDER}`, agent: AGENT, state: "stopped", startedAt: NOW - 3_600, finishedAt: NOW - 3_300 }
  ]
};

function task(id: string, title: string, jobId: number): WorkTask {
  return { repository: null, examined: true, id, title, role: "", model: "", instruction: title, state: "done", attempt: 1, unit: null, jobId, startedAt: null, result: null, artifact: null, error: null };
}

const ORDER: WorkOrderView = {
  todoId: ITEM, intent: "intent", instruction: "instruction", status: "done", phase: "implementation", stage: 0, stages: [],
  tasks: [task("1", "step-one", OLDER), task("2", "step-two", NEWER)],
  history: [], control: null, worker: null, cwd: "", chatId: 0, model: "", error: null, updatedAt: NOW - 600, ended: {}
};

function logOf(job: number): AgentLogPage {
  const line: AgentLogLine = {
    id: job, agent: AGENT, run: `job-${job}`, chatId: null, at: NOW - 1_000, kind: "text", name: null, tool: null, parent: null,
    ref: null, state: null, truncated: false, text: `fixture-line-of-${job}`, patches: [], patchesMore: 0
  };

  return { lines: [line], hasMore: false };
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
  const context = await browser!.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route(/\/api\/todos(\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return await route.continue();

    const board = (await (await route.fetch()).json()) as TodoBoard;

    await route.fulfill({ json: { ...board, dropped: [item()], droppedTotal: 1 } });
  });
  await context.route(new RegExp(`/api/todos/${ITEM}$`), (route) => route.fulfill({ json: item() }));
  await context.route(new RegExp(`/api/todos/${ITEM}/runs(\\?|$)`), (route) => route.fulfill({ json: RUNS }));
  await context.route(new RegExp(`/api/todos/${ITEM}/work-order$`), (route) => route.fulfill({ json: ORDER }));
  await context.route(new RegExp(`/api/todos/${ITEM}/(notes|approvals|reports|reviews)$`), (route) => route.fulfill({ json: [] }));
  await context.route(new RegExp(`/api/todos/${ITEM}/talk$`), (route) => route.fulfill({ json: { turns: [], answering: false, unanswered: null } }));
  await context.route(/\/api\/jobs\/(\d+)\/log(\?|$)/, (route) => {
    const job = Number(/\/api\/jobs\/(\d+)\/log/.exec(route.request().url())![1]);

    return route.fulfill({ json: logOf(job) });
  });

  return context;
}

async function opened(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();

  await page.goto(`${origin}/?todo=${ITEM}`, { waitUntil: "load" });

  // An item opens on its own words, and the job record these cases read stands on the progress tab behind them. The
  // dialog is waited for first, so the press lands on its row rather than on the panel standing behind it.
  const sheet = page.getByRole("dialog").filter({ hasText: "item-title" }).last();

  await sheet.getByRole("tab", { name: wording("todo.label.request_text"), exact: true, selected: true }).first().waitFor({ timeout: 20_000 });
  await sheet.getByRole("tab", { name: wording("todo.label.progress") }).first().click({ timeout: 20_000 });
  await page.locator("[data-item-job-record]:visible").first().waitFor({ timeout: 20_000 });

  return page;
}

describe.skipIf(!origin || !touchReady())("a finished item's jobs and steps", () => {
  test("a dropped item lists every job that carried it, newest first, each opening its own log", async () => {
    const context = await open();

    try {
      const page = await opened(context);
      const lines = page.locator("[data-item-job-record]:visible [data-item-job-line]");

      expect(await lines.evaluateAll((all) => all.map((one) => one.getAttribute("data-item-job-line")))).toEqual([String(NEWER), String(OLDER)]);
      expect(await lines.nth(1).innerText()).toContain(`job-${OLDER}`);

      await lines.nth(1).click();
      await page.getByText(`fixture-line-of-${OLDER}`).first().waitFor({ timeout: 10_000 });
    } finally {
      await context.close();
    }
  }, 60_000);

  test("a step of its work order opens the log of the job it ran in", async () => {
    const context = await open();

    try {
      const page = await opened(context);

      await page.getByRole("dialog").getByText(/step-two$/).first().click();
      await page.getByText(`fixture-line-of-${NEWER}`).first().waitFor({ timeout: 10_000 });
      expect(await page.getByText(wording("todo.label.run", { run: `job-${NEWER}` })).count()).toBeGreaterThan(0);
    } finally {
      await context.close();
    }
  }, 60_000);
});
