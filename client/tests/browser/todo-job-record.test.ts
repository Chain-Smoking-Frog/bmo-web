import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { withPlace } from "../support/item-place";

import type { Browser, BrowserContext, Page } from "playwright-core";
import type { AgentLogLine, AgentLogPage, ItemRuns, JobStages, TodoBoard, TodoItem } from "../../apps/web/shared/types";

// A finished item's jobs (docs/web.md, the TODO modal's job record): a dropped item stands every job that carried it on
// its progress tab, each opening its own log — and the job modal that opens stands that job's own stages where its
// answer holds a plan of them, opening held on the last one the work came to, each with its report and its lines of
// the log alone (「The work view」).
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
    { job: NEWER, run: `job-${NEWER}`, agent: AGENT, state: "ended", startedAt: NOW - 1_800, finishedAt: NOW - 1_200 },
    { job: OLDER, run: `job-${OLDER}`, agent: AGENT, state: "stopped", startedAt: NOW - 3_600, finishedAt: NOW - 3_300 }
  ]
};

// The two stages of the older job's plan, each with the seat its turn took and its newest report (docs/web.md,
// 「Where the log comes from」).
const STAGES: JobStages = {
  job: OLDER,
  stages: [
    {
      n: 1,
      label: "read the failing tests",
      seat: { key: "investigation", role: "scout", agent: AGENT, provider: "prov-a", model: "model-x", taken: true, part: null, partIndex: null, parts: null },
      state: "done",
      seconds: 120,
      rejections: 0,
      report: { body: "fixture-report-one", actor: "tester", at: NOW - 1_600 }
    },
    {
      n: 2,
      label: "mend the parser",
      seat: { key: "implementation", role: "coder", agent: AGENT, provider: "prov-a", model: "model-y", taken: true, part: "mend the parser", partIndex: 1, parts: 2 },
      state: "done",
      seconds: 300,
      rejections: 1,
      report: { body: "fixture-report-two", actor: "tester", at: NOW - 1_300 }
    }
  ]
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
  await context.route(new RegExp(`/api/todos/${ITEM}/talk$`), (route) => route.fulfill({ json: { turns: [], answering: false, unanswered: null } }));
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

  test("a job whose stages cannot be read says so and stands no plan in their place", async () => {
    const context = await open(STAGES, [], false, true);

    try {
      const page = await opened(context);

      await page.locator("[data-item-job-record]:visible [data-item-job-line]").nth(1).click();
      await page.locator("[data-work-stages-failed]:visible").waitFor({ timeout: 20_000 });

      expect(await page.locator("[data-work-stages-failed]:visible").innerText()).toBe(wording("agents.error.job_stages_failed"));
      expect(await page.locator("[data-work-stages]:visible [data-stage]").count()).toBe(0);
      expect(await page.locator("[data-stage-skeleton]:visible").count()).toBe(0);
      // With no stage to hold, the log reads the job whole.
      await page.getByText(`fixture-line-of-${OLDER}`, { exact: true }).waitFor({ timeout: 10_000 });
    } finally {
      await context.close();
    }
  }, 60_000);

  for (const phone of [false, true]) {
    test(`the job modal opens held on the job's last stage, and pressing one reads its report and its lines alone, ${phone ? "at a phone's width" : "on a wide screen"}`, async () => {
      const logRequests: string[] = [];
      const context = await open(STAGES, logRequests, phone);

      try {
        const page = await opened(context);
        const lines = page.locator("[data-item-job-record]:visible [data-item-job-line]");

        await lines.nth(1).click();

        // The job's stages take the progress stepper's place, each with its kind and the plan's sentence, its agent
        // and model, its time and its sendings-back (docs/web.md, 「The work view」).
        const stepper = page.locator("[data-work-stages]:visible");

        await stepper.waitFor({ timeout: 20_000 });

        const rows = stepper.locator("[data-stage]");

        // The place keeps step heads while the stages are read for the first time; the rows are waited for.
        await rows.first().waitFor({ timeout: 10_000 });

        expect(await rows.count()).toBe(2);

        // The title button carries the kind, its part among the parts and the plan's sentence; the line under it
        // carries the seat — the agent and the model its turn took — and the sendings-back chip.
        expect(await rows.nth(0).innerText()).toContain(`${wording("agents.label.stage_investigation")} · read the failing tests`);
        expect(await rows.nth(1).innerText()).toContain(`${wording("agents.label.stage_implementation")} 1/2 · mend the parser`);

        const said = await stepper.innerText();

        expect(said).toContain(`${AGENT} · model-x`);
        expect(said).toContain(`${AGENT} · model-y`);
        expect(said).toContain(wording("todo.label.step_rejections", { n: 1 }));

        // It opens held on the last stage: that stage's report in the result place and its lines alone in the log,
        // the job never having been read whole on the way there.
        const report = page.locator("[data-stage-report]");
        const shown = (stage: number) => page.getByText(`fixture-line-of-${OLDER}-stage-${stage}`, { exact: true }).waitFor({ timeout: 10_000 });
        const asked = () => logRequests.map((url) => new URL(url).searchParams.get("stage"));

        await report.getByText("fixture-report-two").first().waitFor({ timeout: 10_000 });
        await shown(2);
        expect([...new Set(asked())]).toEqual(["2"]);

        // Pressing another stage reads its report and its lines — with a real finger where the context is a phone.
        if (phone) await rows.nth(0).tap();
        else await rows.nth(0).click();
        await report.getByText("fixture-report-one").first().waitFor({ timeout: 10_000 });
        await shown(1);

        // The full-log button lets the stage go: its report comes down and the log reads the job whole.
        logRequests.length = 0;
        if (phone) await page.locator("[data-work-full-log]:visible").tap();
        else await page.locator("[data-work-full-log]:visible").click();
        await report.waitFor({ state: "detached", timeout: 10_000 });
        await page.getByText(`fixture-line-of-${OLDER}`, { exact: true }).waitFor({ timeout: 10_000 });
        expect([...new Set(asked())]).toEqual([null]);
      } finally {
        await context.close();
      }
    }, 90_000);
  }
});
