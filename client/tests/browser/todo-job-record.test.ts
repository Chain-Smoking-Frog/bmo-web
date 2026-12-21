import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { spanClock } from "bmo-ui/app/domain/time";
import { standsOnTop } from "./top-layer";
import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { withPlace } from "../support/item-place";

import type { Browser, BrowserContext, Locator, Page } from "playwright-core";
import type { AgentLogLine, AgentLogPage, ItemRuns, JobStages, StageStatistics, TodoBoard, TodoItem } from "../../apps/web/shared/types";

// A finished item's jobs (docs/web.md, the TODO modal's job record): a dropped item stands every job that carried it on
// its progress tab, each opening its own log, and over them the newest job's own stages where its answer holds a plan
// of them, with the stage times and the full log beside their title. A pressed stage opens the job log at that stage's
// report and lines alone, and the log window draws no stage line of its own.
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
    awaitingApproval: false, recommended: false, done: true, worker: "repo-a", priority: 1, position: 0,
    status: "dropped", model: null, agent: null, ranOn: null, note: null, reports: [], unfinished: null, rejections: 0,
    unfinishedResolvedAt: null, unfinishedResolution: null, heldAt: null, heldReason: null, dropReason: null, heldKind: null,
    noticesOff: null, mergedInto: null, mergedAt: null, mergedIntoTitle: null, mergedFrom: [], attempts: 2,
    stopped: null, holding: null, waiting: null, deployWaits: false,
    orderActive: false, seconds: null, spans: [], createdAt: NOW - 7_200, doneAt: NOW - 600
  });
}

const RUNS: ItemRuns = {
  attempts: 2, seconds: 900, ranOn: null, plan: [], latest: null, figures: null,
  jobs: [
    { job: NEWER, run: `job-${NEWER}`, agent: AGENT, state: "ended", startedAt: NOW - 1_800, finishedAt: NOW - 1_200, worked: 420, waited: 180 },
    { job: OLDER, run: `job-${OLDER}`, agent: AGENT, state: "stopped", startedAt: NOW - 3_600, finishedAt: NOW - 3_300, worked: null, waited: null }
  ]
};

// The two stages of the newest job's plan, each with the seat its run took and its newest report (docs/web.md,
// 「Where the log comes from」).
const STAGES: JobStages = {
  job: NEWER,
  stages: [
    {
      n: 1,
      label: "read the failing tests",
      seat: { key: "investigation", role: "scout", agent: AGENT, provider: "prov-a", model: "model-x", taken: true, part: null, partIndex: null, parts: null },
      state: "done",
      seconds: 120,
      waited: 240,
      waiting: false,
      rejections: 0,
      report: { body: "fixture-report-one", actor: "tester", at: NOW - 1_600 }
    },
    {
      n: 2,
      label: "mend the parser",
      seat: { key: "implementation", role: "coder", agent: AGENT, provider: "prov-a", model: "model-y", taken: true, part: "mend the parser", partIndex: 1, parts: 2 },
      state: "done",
      seconds: 300,
      waited: null,
      waiting: false,
      rejections: 1,
      report: { body: "fixture-report-two", actor: "tester", at: NOW - 1_300 }
    }
  ]
};

const STATISTICS: StageStatistics = {
  jobs: 3,
  since: NOW - 86_400,
  kinds: [{ key: "investigation", stages: 3, seconds: 360, average: 120, seats: [{ role: "scout", model: "model-x", stages: 3, seconds: 360, average: 120 }] }]
};

// One line, which says the job it is of and, where the read asks for one, the stage.
function logOf(job: number, stage: string | null): AgentLogPage {
  const line: AgentLogLine = {
    id: job, agent: AGENT, run: `job-${job}`, chatId: null, at: NOW - 1_000, kind: "text", name: null, tool: null, parent: null,
    ref: null, state: null, truncated: false, text: stage === null ? `fixture-line-of-${job}` : `fixture-line-of-${job}-stage-${stage}`, patches: [], patchesMore: 0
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

async function open(stages: JobStages | null = null, logRequests: string[] = [], phone = false, stagesUnread = false): Promise<BrowserContext> {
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

    await route.fulfill({ json: { ...board, dropped: [item()], droppedTotal: 1 } });
  });
  await context.route(new RegExp(`/api/todos/${ITEM}$`), (route) => route.fulfill({ json: item() }));
  await context.route(new RegExp(`/api/todos/${ITEM}/runs(\\?|$)`), (route) => route.fulfill({ json: RUNS }));
  await context.route(new RegExp(`/api/todos/${ITEM}/(notes|approvals|reports|reviews)$`), (route) => route.fulfill({ json: [] }));
  await context.route(new RegExp(`/api/todos/${ITEM}/talk$`), (route) => route.fulfill({ json: { messages: [], answering: false, unanswered: null } }));
  await context.route(/\/api\/jobs\/(\d+)\/log(\?|$)/, (route) => {
    const url = route.request().url();

    logRequests.push(url);

    const job = Number(/\/api\/jobs\/(\d+)\/log/.exec(url)![1]);

    return route.fulfill({ json: logOf(job, new URL(url).searchParams.get("stage")) });
  });
  if (stages !== null) {
    await context.route(new RegExp(`/api/jobs/${stages.job}/stages(\\?|$)`), (route) =>
      stagesUnread ? route.fulfill({ status: 503, json: { statusCode: 503, message: "unread" } }) : route.fulfill({ json: stages })
    );
  }

  await context.route(/\/api\/stage-statistics(\?|$)/, (route) => route.fulfill({ json: STATISTICS }));

  return context;
}

async function opened(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();

  await page.goto(`${origin}/?todo=${ITEM}`, { waitUntil: "load" });

  // An item opens on its progress, where the job record these cases read stands (docs/web.md, the TODO modal's
  // section). The dialog is waited for first, so the press lands on its row rather than on the panel standing
  // behind it.
  const sheet = page.getByRole("dialog").filter({ hasText: "item-title" }).last();

  await sheet.getByRole("tab", { name: wording("todo.label.progress"), exact: true, selected: true }).first().waitFor({ timeout: 20_000 });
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

  test("a newest job whose stages cannot be read says so in the job record and stands no plan in their place", async () => {
    const context = await open(STAGES, [], false, true);

    try {
      const page = await opened(context);
      const record = page.locator("[data-item-job-record]:visible");

      await record.locator("[data-item-job-stages-failed]").waitFor({ timeout: 20_000 });

      expect(await record.locator("[data-item-job-stages-failed]").innerText()).toBe(wording("agents.error.job_stages_failed"));
      expect(await record.locator("[data-stage]").count()).toBe(0);
      expect(await record.locator("[data-stage-skeleton]").count()).toBe(0);

      // With no stage to hold, the log reads the job whole.
      await record.locator("[data-item-job-full-log]").click();
      await page.getByText(`fixture-line-of-${NEWER}`, { exact: true }).waitFor({ timeout: 10_000 });
    } finally {
      await context.close();
    }
  }, 60_000);

  for (const phone of [false, true]) {
    test(`the job record stands the newest job's stages, a pressed one and the full log opening the job log, ${phone ? "at a phone's width" : "on a wide screen"}`, async () => {
      const logRequests: string[] = [];
      const context = await open(STAGES, logRequests, phone);

      try {
        const page = await opened(context);
        const record = page.locator("[data-item-job-record]:visible");
        const rows = record.locator("[data-item-job-stages] [data-stage]");
        // With a real finger where the context is a phone.
        const press = (target: Locator) => (phone ? target.tap() : target.click());

        await rows.first().waitFor({ timeout: 20_000 });

        expect(await rows.count()).toBe(2);
        expect(await rows.nth(0).innerText()).toContain(`${wording("agents.label.stage_investigation")} · read the failing tests`);
        expect(await rows.nth(1).innerText()).toContain(`${wording("agents.label.stage_implementation")} 1/2 · mend the parser`);

        const said = await record.locator("[data-item-job-stages]").innerText();

        expect(said).toContain(`${AGENT} · model-x`);
        expect(said).toContain(`${AGENT} · model-y`);
        expect(said).toContain(wording("todo.label.step_rejections", { n: 1 }));

        // The time worked and the wait for an agent stand apart on the stage and on its job's row, inside the box.
        const split = [wording("todo.label.step_time", { time: spanClock(wording, 120) }), wording("todo.label.step_waited", { time: spanClock(wording, 240) })];

        expect(await rows.nth(0).locator("[data-stage-waited]").innerText()).toBe(split.join(" · "));
        expect(await record.locator("[data-item-job-split]").innerText()).toContain(wording("todo.label.step_waited", { time: spanClock(wording, 180) }));
        expect(await record.evaluate((box) => box.scrollWidth - box.clientWidth)).toBeLessThanOrEqual(0);

        const log = page.getByRole("dialog").filter({ hasText: "fixture-line-of" });
        const asked = () => [...new Set(logRequests.map((url) => new URL(url).searchParams.get("stage")))];

        await press(rows.nth(0));
        await log.getByText(`fixture-line-of-${NEWER}-stage-1`, { exact: true }).waitFor({ timeout: 10_000 });
        await log.locator("[data-stage-report]").getByText("fixture-report-one").waitFor({ timeout: 10_000 });
        expect(asked()).toEqual(["1"]);
        expect(await log.locator("[data-work-stages]").count()).toBe(0);

        await page.goBack();
        await log.waitFor({ state: "detached", timeout: 10_000 });

        logRequests.length = 0;
        await press(record.locator("[data-item-job-full-log]"));
        await log.getByText(`fixture-line-of-${NEWER}`, { exact: true }).waitFor({ timeout: 10_000 });
        expect(asked()).toEqual([null]);
        expect(await log.locator("[data-stage-report]").count()).toBe(0);
        expect(await log.locator("[data-work-stages]").count()).toBe(0);

        await page.goBack();
        await log.waitFor({ state: "detached", timeout: 10_000 });

        // The stage times open over the TODO dialog the button stands in.
        await press(record.locator("[data-item-job-statistics]"));

        const statistics = page.getByRole("dialog").filter({ hasText: wording("agents.title.stage_statistics") }).last();

        await statistics.locator("[data-statistics-row]").first().waitFor({ timeout: 10_000 });
        expect(await standsOnTop(statistics)).toBe(true);
      } finally {
        await context.close();
      }
    }, 90_000);
  }
});
