import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { withPlace } from "../support/item-place";

import type { Browser, BrowserContext, Page } from "playwright-core";
import type { ItemJob, ItemRuns, TodoBoard, TodoItem, TodoReport, TodoReview, WorkOrderView, WorkTask } from "../../apps/web/shared/types";

// An item whose service answered a kind or state the console has no word for, as the dialog lays it out
// (docs/web.md, the TODO panel's section): the dialog opens and stays open, and every part it cannot name stands under
// the name the answer carried — a review entry the examiner wrote in place of the worker's own words, a
// report of a kind nobody has asked the console about, a job in a state it has never met and a task in one
// too. It is the whole of what a later service learns to answer costs this screen: nothing.
//
// It drives the console tests/support/browser-console.ts stands up, serving what the dialog reads through
// the page's own routes; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "todo-unknown-words", password: "fixture-password-4261" };
const ITEM = 4261;
const JOB = 71;
const NOW = Math.floor(Date.now() / 1000);
const WIDTHS = [
  { width: 1280, height: 900, phone: false },
  { width: 360, height: 780, phone: true }
] as const;

// What bmo-job answered, kinds and states among them the console has never been told the words for.
const CORRECTION: TodoReview = { id: 3, kind: "correction", stage: null, round: 1, body: "The report, as the examiner put it.", actor: "chat", check: null, job: JOB, at: NOW - 700 };
const REVIEWS: TodoReview[] = [
  { id: 1, kind: "report", stage: null, round: 1, body: "First report of the work.", actor: "worker-a", check: null, job: JOB, at: NOW - 1_000 },
  { id: 2, kind: "unheard-of" as TodoReview["kind"], stage: 1, round: 1, body: "An entry of a kind the console has no word for.", actor: "chat", check: "unheard-check", job: JOB, at: NOW - 900 },
  CORRECTION
];
const REPORTS: TodoReport[] = [
  { id: 1, kind: "final", body: "The closing account.", actor: "worker-a", at: NOW - 600 },
  { id: 2, kind: "unheard-of" as TodoReport["kind"], body: "A report of a kind the console has no word for.", actor: "worker-a", at: NOW - 500 }
];

const RUNS: ItemRuns = {
  attempts: 1, seconds: 600, ranOn: null, plan: [], latest: null, figures: null,
  jobs: [{ job: JOB, run: `job-${JOB}`, agent: "agent-a", state: "unheard-of" as ItemJob["state"], startedAt: NOW - 1_200, finishedAt: NOW - 600 }]
};

function task(id: string, title: string, state: WorkTask["state"]): WorkTask {
  return { repository: null, examined: true,
    id, title, role: "scout", model: "road-a", instruction: title, state, attempt: 1, unit: null,
    jobId: JOB, startedAt: NOW - 1_200, result: null, artifact: null, error: null
  };
}

const TASKS: WorkTask[] = [task("1", "step-known", "done"), task("2", "step-unknown", "unheard-of" as WorkTask["state"])];

// An order in a state, and holding a task in a state, the console has no word for.
const ORDER: WorkOrderView = {
  todoId: ITEM, intent: "intent", instruction: "instruction", status: "unheard-of" as WorkOrderView["status"], phase: "implementation", stage: 0,
  stages: [{ title: "stage-one", tasks: TASKS }], tasks: [],
  history: [], control: null, worker: null, cwd: "", chatId: 0, model: "road-a", error: null, updatedAt: NOW - 600, ended: {}
};

function item(): TodoItem {
  return withPlace({ goal: null, background: null, conversation: [],
    id: ITEM, title: "item-title", instruction: "item-instruction", requester: "Owner", requesterId: 42, chatId: 42, approved: true, dropReason: null,
    awaitingApproval: false, recommended: false, done: true, running: false, liveState: null, worker: "repo-a", priority: 1, position: 0,
    status: "done", model: null, agent: null, ranOn: null, note: null, reports: REPORTS, unfinished: null, rejections: 0,
    unfinishedResolvedAt: null, unfinishedResolution: null, heldAt: null, heldReason: null, heldKind: null, noticesOff: null,
    mergedInto: null, mergedAt: null, mergedIntoTitle: null, mergedFrom: [], attempts: 1, progress: null,
    stopped: null, holding: null, waiting: null, deployWaits: false, closing: null, deployHeld: false, holdPending: false,
    orderActive: false, seconds: null, spans: [], createdAt: NOW - 7_200, doneAt: NOW - 600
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

async function open(viewport: (typeof WIDTHS)[number]): Promise<BrowserContext> {
  const context = await browser!.newContext({ viewport: { width: viewport.width, height: viewport.height }, isMobile: viewport.phone, hasTouch: viewport.phone, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route(/\/api\/todos(\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return await route.continue();

    const board = (await (await route.fetch()).json()) as TodoBoard;

    await route.fulfill({ json: { ...board, done: [item()], doneTotal: 1 } });
  });
  await context.route(new RegExp(`/api/todos/${ITEM}$`), (route) => route.fulfill({ json: item() }));
  await context.route(new RegExp(`/api/todos/${ITEM}/reports$`), (route) => route.fulfill({ json: REPORTS }));
  await context.route(new RegExp(`/api/todos/${ITEM}/reviews$`), (route) => route.fulfill({ json: REVIEWS }));
  await context.route(new RegExp(`/api/todos/${ITEM}/runs(\\?|$)`), (route) => route.fulfill({ json: RUNS }));
  await context.route(new RegExp(`/api/todos/${ITEM}/work-order$`), (route) => route.fulfill({ json: ORDER }));
  await context.route(new RegExp(`/api/todos/${ITEM}/(notes|approvals|talk)$`), (route) =>
    route.fulfill({ json: route.request().url().includes("/talk") ? { turns: [], answering: false, unanswered: null } : [] })
  );

  return context;
}

async function opened(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();

  await page.goto(`${origin}/?todo=${ITEM}`, { waitUntil: "load" });

  // An item opens on its own words; the sheets these cases read stand behind them, so the result comes forward here.
  const sheet = page.getByRole("dialog").filter({ hasText: "item-title" }).last();

  await sheet.getByRole("tab", { name: wording("todo.label.request_text"), exact: true, selected: true }).first().waitFor({ timeout: 20_000 });
  await sheet.getByRole("tab", { name: wording("todo.label.result"), exact: true }).first().click();
  await sheet.locator("[data-report]").first().waitFor({ timeout: 20_000 });

  return page;
}

// The dialog of the opened item, which is gone whole the moment drawing one of its parts fails.
function dialog(page: Page) {
  return page.getByRole("dialog").filter({ hasText: "item-title" }).last();
}

describe.skipIf(!origin || !touchReady())("an item holding words the console has no word for", () => {
  for (const viewport of WIDTHS) {
    test(`its dialog stands, and everything it cannot name stands under the name it arrived with, ${viewport.width}px wide`, async () => {
      const context = await open(viewport);

      try {
        const page = await opened(context);
        const kept = dialog(page);

        // The result tab, pressed from behind the item's own words, holds both reports: the closing one in the
        // console's words and the other under the kind bmo-job answered.
        expect(await kept.locator("[data-report]").evaluateAll((all) => all.map((one) => one.getAttribute("data-report-kind")))).toEqual(["final", "unheard-of"]);
        expect(await kept.locator("[data-report]").first().locator("p").first().innerText()).toContain(wording("todo.label.report_final"));
        expect(await kept.locator("[data-report]").nth(1).locator("p").first().innerText()).toContain("unheard-of");

        // The progress tab holds every review entry, newest first, each headed by its kind: the examiner's
        // correction in the console's own word for it, and the entry of a kind it has never met under its name.
        await kept.getByRole("tab", { name: new RegExp(wording("todo.label.progress")) }).first().click();
        await kept.locator("[data-review]").first().waitFor({ timeout: 20_000 });

        expect(await kept.locator("[data-review]").evaluateAll((all) => all.map((one) => one.getAttribute("data-review-kind")))).toEqual(["correction", "unheard-of", "report"]);
        expect(await kept.locator('[data-review-kind="correction"]').locator("p").first().innerText()).toContain(wording("todo.label.review_correction"));
        const unheard = kept.locator('[data-review-kind="unheard-of"]').locator("p").first();

        expect(await unheard.innerText()).toContain("unheard-of");
        // The check it was on is named the same way.
        expect(await unheard.innerText()).toContain("unheard-check");

        // The job record stands too, with its job in a state the console has never met.
        expect(await kept.locator(`[data-item-job-line="${JOB}"]`).innerText()).toContain(`job-${JOB}`);

        // And its work order's steps, one of them holding a task in such a state: the sub-stage stands under the
        // name it arrived with, and its dot wears the mark of a step the console cannot place.
        const unheardTask = kept.locator('[data-substage="unheard-of"]');

        expect(await unheardTask.getAttribute("aria-label")).toContain("unheard-of · step-unknown");
        expect(await kept.locator('[data-substage="done"]').getAttribute("aria-label")).toContain("step-known");

        // The order's own place, on its tab, is named the same way. That place reads the order as the tab opens,
        // so its word is waited for rather than assumed to be standing the instant the tab is pressed, and the
        // reading is the order's own region rather than any line of the dialog that happens to carry the word.
        await kept.getByRole("tab", { name: new RegExp(wording("todo.label.field_instruction")) }).first().click();
        const orderPlace = kept.getByRole("region", { name: wording("todo.title.work_order") });

        await orderPlace.getByText(new RegExp(`unheard-of`)).first().waitFor({ state: "visible", timeout: 20_000 });
        expect(await orderPlace.getByText(new RegExp(`unheard-of`)).first().isVisible()).toBe(true);

        // And after all of it the dialog is still there: its title and its body stand, nothing of it went.
        expect(await kept.locator("[data-item-title]").count()).toBeGreaterThan(0);
        expect(await kept.locator("[data-item-body]").count()).toBe(1);
      } finally {
        await context.close();
      }
    }, 90_000);
  }
});
