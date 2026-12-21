import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { withPlace } from "../support/item-place";

import type { Browser, BrowserContext, Locator, Page } from "playwright-core";
import type { ItemRuns, JobStages, TodoBoard, TodoItem } from "../../apps/web/shared/types";

// The TODO modal's instruction tab (docs/web.md, the TODO modal's section): under the item's brief it stands every
// job that carried the item, newest first, each with the words it was started on — the English its worker was
// handed beside them where that says something else — and the sentence its plan wrote for each of its stages. The
// words are read off the job service and the agency the first time the tab is opened; an item whose jobs left
// nothing says it has no instructions, and a read that cannot be made says so with the press that asks for it again
// rather than reading as none.
//
// It drives the console tests/support/browser-console.ts stands up, serving what the dialog reads through the page's
// own routes; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "todo-order-tab", password: "fixture-password-4835" };
const ITEM = 4835;
const AGENT = "agent-a";
const NOW = Math.floor(Date.now() / 1000);
const JOB = 71;

const PROMPT_TEXT = "Mend the console's job modal.\nMake its pass-through entries never read as empty.";
const PROMPT_ENGLISH = "Mend the TODO modal's instruction tab.";
const STAGE_LABEL = "read the failing tests";

function item(): TodoItem {
  return withPlace({ goal: "the tab shows what the work was told", background: null, conversation: [],
    id: ITEM, title: "item-title", instruction: "item-brief-of-the-old-row", requester: "Owner", requesterId: null, chatId: null, approved: true,
    awaitingApproval: false, recommended: false, done: false, worker: "repo-a", priority: 1, position: 0, status: "open",
    model: null, agent: null, ranOn: null, note: null, reports: [], unfinished: null, rejections: 0, dropReason: null,
    unfinishedResolvedAt: null, unfinishedResolution: null, heldAt: null, heldReason: null, heldKind: null, noticesOff: null,
    mergedInto: null, mergedAt: null, mergedIntoTitle: null, mergedFrom: [], attempts: 1,
    stopped: null, holding: null, waiting: null, deployWaits: false,
    orderActive: false, seconds: null, spans: [], createdAt: NOW - 3_600, doneAt: null
  });
}

function runs(jobs: ItemRuns["jobs"]): ItemRuns {
  return { attempts: jobs.length, seconds: null, ranOn: null, plan: [], latest: null, figures: null, jobs };
}

const CARRIED = [{ job: JOB, run: `job-${JOB}`, agent: AGENT, state: "ended" as const, startedAt: NOW - 1_800, finishedAt: NOW - 1_200, worked: null, waited: null }];

const STAGES: JobStages = {
  job: JOB,
  stages: [
    {
      n: 1,
      label: STAGE_LABEL,
      seat: null,
      state: "done",
      seconds: 120,
      waited: null,
      waiting: false,
      rejections: 0,
      report: null
    },
    {
      // A stage the plan left no sentence for stands nowhere on the tab.
      n: 2,
      label: null,
      seat: null,
      state: "waiting",
      seconds: null,
      waited: null,
      waiting: false,
      rejections: 0,
      report: null
    }
  ]
};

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

// A console whose board holds the one item. The prompt is answered however `prompt` says, and every ask of it is
// named in `asked`, so a case can tell the tab never having asked from having asked and failed.
async function open(
  carried: ItemRuns["jobs"],
  prompt: () => { prompt: { text: string; english: string | null } | null } | null,
  asked: string[] = [],
  phone = false
): Promise<BrowserContext> {
  const context = await browser!.newContext({
    viewport: phone ? { width: 360, height: 780 } : { width: 1280, height: 900 },
    ...(phone ? { isMobile: true, hasTouch: true } : {}),
    serviceWorkers: "block",
    reducedMotion: "reduce"
  });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route(/\/api\/todos(\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return await route.continue();

    const board = (await (await route.fetch()).json()) as TodoBoard;

    await route.fulfill({ json: { ...board, queue: [item()] } });
  });
  await context.route(new RegExp(`/api/todos/${ITEM}$`), (route) => route.fulfill({ json: item() }));
  await context.route(new RegExp(`/api/todos/${ITEM}/runs(\\?|$)`), (route) => route.fulfill({ json: runs(carried) }));
  await context.route(new RegExp(`/api/todos/${ITEM}/(notes|approvals|reports|reviews|questions)$`), (route) => route.fulfill({ json: [] }));
  await context.route(new RegExp(`/api/todos/${ITEM}/talk$`), (route) => route.fulfill({ json: { messages: [], answering: false, unanswered: null } }));
  await context.route(/\/api\/agents\/[^/]+\/job-prompt(\?|$)/, (route) => {
    asked.push(route.request().url());

    const answer = prompt();

    if (answer === null) return void route.abort();

    return route.fulfill({ json: answer });
  });
  await context.route(new RegExp(`/api/jobs/${JOB}/stages(\\?|$)`), (route) => route.fulfill({ json: STAGES }));

  return context;
}

// The dialog, opened on the item's address; the reading is asked for once the instruction tab is pressed to.
async function opened(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();

  await page.goto(`${origin}/?todo=${ITEM}`, { waitUntil: "load" });

  const sheet = page.getByRole("dialog").filter({ hasText: "item-title" }).last();

  await sheet.getByRole("tab", { name: wording("todo.label.progress"), exact: true, selected: true }).first().waitFor({ timeout: 30_000 });

  return page;
}

function orderTab(sheet: Locator): Locator {
  return sheet.getByRole("tab", { name: wording("todo.label.field_instruction"), exact: true }).first();
}

describe.skipIf(!origin || !touchReady())("the TODO modal's instruction tab", () => {
  test("stands each job's own words under the brief, the English beside them and the plan's sentences under those", async () => {
    const asked: string[] = [];
    const context = await open(CARRIED, () => ({ prompt: { text: PROMPT_TEXT, english: PROMPT_ENGLISH } }), asked);

    try {
      const page = await opened(context);
      const sheet = page.getByRole("dialog").filter({ hasText: "item-title" }).last();

      // The tab is opened before anything of it is read: the words are asked for as it stands, not as the item does.
      expect(asked).toEqual([]);

      await orderTab(sheet).click();

      // The brief of the old row stands above, as it did.
      await sheet.locator("[data-item-order-jobs]").waitFor({ state: "visible", timeout: 30_000 });
      expect(await sheet.getByText("item-brief-of-the-old-row").first().isVisible()).toBe(true);

      // The job's own words, the English its worker was handed, and the one sentence the plan wrote.
      const job = sheet.locator("[data-order-job]").first();

      expect(await job.locator("[data-order-prompt]").innerText()).toContain("never read as empty");
      expect(await job.locator("[data-order-english]").innerText()).toContain(PROMPT_ENGLISH);
      expect(await job.locator("[data-order-stages] li").count()).toBe(1);
      expect(await job.locator("[data-order-stages]").innerText()).toContain(STAGE_LABEL);

      // The reading was asked once, of the job's own agent and number.
      expect(asked).toHaveLength(1);
      expect(asked[0]).toContain(`/api/agents/${AGENT}/job-prompt`);
      expect(asked[0]).toContain(`job=${JOB}`);
    } finally {
      await context.close();
    }
  }, 90_000);

  test("says there are no instructions for an item no job carried, and nothing was asked of the prompt", async () => {
    const asked: string[] = [];
    const context = await open([], () => ({ prompt: null }), asked);

    try {
      const page = await opened(context);
      const sheet = page.getByRole("dialog").filter({ hasText: "item-title" }).last();

      await orderTab(sheet).click();

      await sheet.getByText(wording("todo.status.no_instructions"), { exact: true }).first().waitFor({ state: "visible", timeout: 30_000 });
      expect(await sheet.locator("[data-order-job]").count()).toBe(0);
      // A job that stands nowhere asks nothing: the item has none.
      expect(asked).toEqual([]);
    } finally {
      await context.close();
    }
  }, 90_000);

  test("stands the job's words at a phone's width, in the sheet's one scroll and nothing running past it", async () => {
    const context = await open(CARRIED, () => ({ prompt: { text: PROMPT_TEXT, english: PROMPT_ENGLISH } }), [], true);

    try {
      const page = await opened(context);
      const sheet = page.getByRole("dialog").filter({ hasText: "item-title" }).last();

      await orderTab(sheet).click();

      const job = sheet.locator("[data-order-job]").first();

      await job.waitFor({ state: "visible", timeout: 30_000 });
      expect(await job.locator("[data-order-prompt]").innerText()).toContain(PROMPT_TEXT.split("\n")[0]!);
      expect(await job.locator("[data-order-stages] li").count()).toBe(1);

      // Nothing of the tab runs the sheet sideways, and the words reach by scrolling within it.
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await job.locator("[data-order-stages]").scrollIntoViewIfNeeded();
      expect(await job.locator("[data-order-stages]").isVisible()).toBe(true);
    } finally {
      await context.close();
    }
  }, 90_000);

  test("says the words cannot be read, with the press that asks again, and never shows a failure as none", async () => {
    const asked: string[] = [];
    let failing = true;
    const context = await open(CARRIED, () => (failing ? null : { prompt: { text: PROMPT_TEXT, english: null } }), asked);

    try {
      const page = await opened(context);
      const sheet = page.getByRole("dialog").filter({ hasText: "item-title" }).last();

      await orderTab(sheet).click();

      // The failure stands in its place: the reason, and the refresh that asks again. No empty line, and no job card.
      await sheet.locator("[data-order-failure]").waitFor({ state: "visible", timeout: 30_000 });
      expect(await sheet.locator("[data-order-failure]").innerText()).toContain(wording("todo.error.order_load_failed"));
      expect(await sheet.getByText(wording("todo.status.no_instructions"), { exact: true }).count()).toBe(0);
      expect(await sheet.locator("[data-order-job]").count()).toBe(0);

      // The press asks again, and what comes back stands.
      // The fetch retries a read the network dropped once on its own, so the failed reading may stand for several asks;
      // the press adds exactly one.
      const askedBefore = asked.length;

      failing = false;
      await sheet.getByRole("button", { name: wording("common.action.refresh") }).first().click();

      await sheet.locator("[data-order-job]").first().waitFor({ state: "visible", timeout: 30_000 });
      expect(await sheet.locator("[data-order-prompt]").innerText()).toContain(PROMPT_TEXT.split("\n")[0]!);
      expect(asked.length).toBe(askedBefore + 1);
    } finally {
      await context.close();
    }
  }, 90_000);
});
