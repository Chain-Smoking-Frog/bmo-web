import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { contrast } from "./contrast";
import { wording } from "../../apps/web/shared/wording";
import { placeOf } from "../support/item-place";

import { spanClock } from "bmo-ui/app/domain/time";

import type { Browser, BrowserContext, Page } from "playwright-core";
import type { ItemFigures, ItemRuns, JobLine, TodoBoard, TodoItem, WorkOrderView, WorkTask } from "../../apps/web/shared/types";
import { countText } from "../../apps/web/app/domain/numbers";
import { tokenText } from "../../apps/web/app/domain/usage";

// What the runs worked, standing beside each stage of the item's plan on its progress tab (docs/web.md,
// 「The progress stepper」): the tokens whole and the calls on the stage's line, the four token kinds apart beneath
// it as the console's kinds bar with its legend, the worked span behind a tooltip, the whole over the stages in one line under the order's span, a
// stage the runs reported nothing for reading as dashes and one not begun carrying neither. It is held at a desk width and at a phone's
// width, in light and dark: the title stays truncated rather than pushing the figures out, nothing stands over
// what the finger presses, the numbers keep tabular figures and the muted words their contrast, and pressing a
// stage opens its dialog. The console tests/support/browser-console.ts stands up the console; the dialog's own
// reads are served through the page's routes, with ledger-grown figures no older agency would have answered.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "todo-stage-figures", password: "fixture-password-4591" };
const ITEM = 4591;
const JOB = 77;
const AGENT = "worker-a";
const NOW = Math.floor(Date.now() / 1000);
const WIDTHS = [
  { width: 1280, height: 900, phone: false },
  { width: 360, height: 780, phone: true }
] as const;
const SCHEMES = ["light", "dark"] as const;

// A working title long enough that a phone's width must truncate it rather than let it crowd the figures out.
const LONG_TITLE = "Reconcile the deploy ledger with the queue's own record of every run it handed over this week";

const STAGE1_SPENT = { inputTokens: 1_234_567, outputTokens: 234_567, cacheReadTokens: 8_901_234, cacheWriteTokens: 123_456 };
const STAGE2_SPENT = { inputTokens: 10_000, outputTokens: 2_000, cacheReadTokens: 50_000, cacheWriteTokens: 1_000 };
const STAGE1_TOKENS = STAGE1_SPENT.inputTokens + STAGE1_SPENT.outputTokens + STAGE1_SPENT.cacheReadTokens + STAGE1_SPENT.cacheWriteTokens;
const STAGE2_TOKENS = STAGE2_SPENT.inputTokens + STAGE2_SPENT.outputTokens + STAGE2_SPENT.cacheReadTokens + STAGE2_SPENT.cacheWriteTokens;

function item(): TodoItem {
  return { goal: null, background: null, conversation: [], dropReason: null,
    id: ITEM, title: "item-title", instruction: "item-instruction", requester: "Owner", requesterId: 1, chatId: null, approved: true,
    awaitingApproval: false, recommended: false, done: false, worker: AGENT, priority: 1, position: 0,
    status: "running", model: null, agent: null, ranOn: null, note: null, reports: [], unfinished: null, rejections: 0,
    unfinishedResolvedAt: null, unfinishedResolution: null, heldAt: null, heldReason: null, heldKind: null, noticesOff: null,
    mergedInto: null, mergedAt: null, mergedIntoTitle: null, mergedFrom: [], attempts: 1, progress: null, stopped: null, holding: null,
    waiting: null, deployWaits: false, orderActive: true, seconds: null, spans: [],
    createdAt: NOW - 9_000, doneAt: null, place: placeOf(ITEM, "working", { job: JOB })
  };
}

function task(id: string, stage: number, state: WorkTask["state"], over: Partial<WorkTask> = {}): WorkTask {
  return {
    id, title: `task-${id}`, stage, repository: null, examined: true, role: "scout", model: "model-a",
    instruction: `instruction-${id}`, state, attempt: 1, unit: null, jobId: JOB, startedAt: null, result: null, artifact: null, error: null, ...over
  };
}

// The fixed order, one step to a stage: one ended under its figures, one going, one ended whose runs reported
// neither calls nor tokens, and one the work has not come to.
const ORDER: WorkOrderView = {
  todoId: ITEM, intent: "intent", instruction: "instruction", status: "active", phase: "implementation", stage: 1,
  stages: [],
  tasks: [
    task("s1", 1, "done", { title: LONG_TITLE, startedAt: (NOW - 6_400) * 1_000 }),
    task("s2", 2, "running", { startedAt: (NOW - 300) * 1_000 }),
    task("s3", 3, "done", { startedAt: (NOW - 360) * 1_000 }),
    task("s4", 4, "pending", { startedAt: null })
  ],
  history: [], control: null, worker: AGENT, cwd: `/srv/checkouts/${AGENT}`, chatId: 0, model: "auto", error: null, updatedAt: NOW,
  ended: { s1: NOW - 1_000, s3: NOW - 300 }
};

const LATEST: JobLine = {
  job: JOB, run: `job-${JOB}`, agent: AGENT, todoId: ITEM, title: "item-title", purpose: null, startedAt: NOW - 6_400,
  finishedAt: null, tools: 220, models: [], spent: { inputTokens: 1_244_567, outputTokens: 236_567, cacheReadTokens: 8_951_234, cacheWriteTokens: 124_456 }
};

// What the ledger answers for the item: the two worked stages' sums, the third's nothing, and the turn going now
// counted to the reading, which the screen carries on ticking.
const RUNS: ItemRuns = {
  attempts: 1, seconds: null, ranOn: null, plan: [], latest: LATEST,
  jobs: [{ job: JOB, run: `job-${JOB}`, agent: AGENT, state: "running", startedAt: NOW - 6_400, finishedAt: null }],
  figures: {
    stages: [
      { stage: 1, runs: 2, figures: { seconds: 5_400, tools: 137, spent: STAGE1_SPENT } },
      { stage: 2, runs: 1, figures: { seconds: 300, tools: 42, spent: STAGE2_SPENT } },
      { stage: 3, runs: 1, figures: { seconds: 60, tools: null, spent: null } }
    ],
    total: { seconds: 5_760, tools: 179, spent: { inputTokens: 1_244_567, outputTokens: 236_567, cacheReadTokens: 8_951_234, cacheWriteTokens: 124_456 } },
    unstaged: null,
    running: { stage: 2, from: NOW - 300 },
    readAt: NOW
  }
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

// A context at the viewport and colour scheme, with the item's dialog reads served: the order, and the runs with
// their figures.
async function open(viewport: (typeof WIDTHS)[number], scheme: (typeof SCHEMES)[number]): Promise<BrowserContext> {
  const context = await browser!.newContext({
    viewport: { width: viewport.width, height: viewport.height }, isMobile: viewport.phone, hasTouch: viewport.phone,
    colorScheme: scheme, serviceWorkers: "block", reducedMotion: "reduce"
  });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route(/\/api\/todos(\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return await route.continue();

    const board = (await (await route.fetch()).json()) as TodoBoard;

    await route.fulfill({ json: { ...board, queue: [item()], standing: { ...board.standing, queue: 1, running: 1 } } });
  });
  await context.route(new RegExp(`/api/todos/${ITEM}(\\?|$)`), (route) => route.fulfill({ json: item() }));
  await context.route(new RegExp(`/api/todos/${ITEM}/work-order(\\?|$)`), (route) =>
    route.request().method() === "GET" ? route.fulfill({ json: ORDER }) : route.continue()
  );
  await context.route(new RegExp(`/api/todos/${ITEM}/runs(\\?|$)`), (route) => route.fulfill({ json: RUNS }));
  await context.route(new RegExp(`/api/todos/${ITEM}/(notes|approvals|reports|reviews)$`), (route) => route.fulfill({ json: [] }));
  await context.route(new RegExp(`/api/todos/${ITEM}/talk(\\?|$)`), (route) => route.fulfill({ json: { turns: [], answering: false, unanswered: null } }));

  return context;
}

// The dialog opened on its progress tab.
async function openProgress(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();

  await page.goto(`${origin}/?todo=${ITEM}`, { waitUntil: "load" });
  const sheet = page.getByRole("dialog").filter({ hasText: "item-title" }).last();

  await sheet.getByRole("tab", { name: wording("todo.label.progress") }).first().click({ timeout: 20_000 });
  await sheet.locator("[data-item-figures]").waitFor({ timeout: 20_000 });

  return page;
}

// The same item where every run ran before stages were stamped: twelve runs, all of the whole, held by no stage.
const UNSTAMPED: ItemFigures = { ...RUNS.figures!, stages: [], unstaged: { runs: 12, figures: RUNS.figures!.total }, running: null };
const REST = [
  wording("todo.label.figures_unstaged", { n: countText(12) }),
  spanClock(wording, 5_760),
  wording("todo.label.step_tokens", { tokens: tokenText(1_244_567 + 236_567 + 8_951_234 + 124_456) }),
  wording("agents.label.job_tools", { n: countText(179) })
].join(" · ");

const stageLine = (page: Page, at: number) => page.getByRole("dialog").locator("[data-stage-figures]").nth(at);
const oneLine = (page: Page): Promise<string> => page.getByRole("dialog").locator("[data-item-figures]").evaluate((one) => (one.textContent ?? "").replace(/\s+/g, " ").trim());
const lineText = (page: Page, at: number): Promise<string> => stageLine(page, at).evaluate((one) => (one.textContent ?? "").replace(/\s+/g, " ").trim());

const FIGURES1 = `${wording("todo.label.step_tokens", { tokens: tokenText(STAGE1_TOKENS) })} · ${wording("agents.label.job_tools", { n: countText(137) })}`;
const FIGURES2 = `${wording("todo.label.step_tokens", { tokens: tokenText(STAGE2_TOKENS) })} · ${wording("agents.label.job_tools", { n: countText(42) })}`;
// The kinds' legend as the bar names them: each kind's word beside its figure.
const KIND_WORDS = ["usage.label.kind_input", "usage.label.kind_output", "usage.label.kind_cache_read", "usage.label.kind_cache_write"];
const legend = (spent: typeof STAGE1_SPENT): [string, string][] =>
  [spent.inputTokens, spent.outputTokens, spent.cacheReadTokens, spent.cacheWriteTokens].map((n, at): [string, string] => [wording(KIND_WORDS[at]!), tokenText(n)]);
const kinds = (spent: typeof STAGE1_SPENT): string[] =>
  legend(spent).map(([label, text]) => wording("usage.label.figure", { label, text }));
const TIP1 = [
  wording("todo.label.step_time", { time: spanClock(wording, 5_400) }),
  wording("usage.label.total", { tokens: tokenText(STAGE1_TOKENS) }),
  wording("agents.label.job_tools", { n: countText(137) })
].join(" · ");

describe.skipIf(!origin || !touchReady())("what the runs worked beside each stage", () => {
  for (const viewport of WIDTHS) {
    for (const scheme of SCHEMES) {
      test(`each stage's line stands its figures, the whole beneath the span, ${viewport.width}px ${scheme}`, async () => {
        const context = await open(viewport, scheme);

        try {
          const page = await openProgress(context);
          const sheet = page.getByRole("dialog").filter({ hasText: "item-title" }).last();

          // The steps stand in the order they began: the ended stage first, then the third's nothing, then the
          // turn going now, and the stage not begun carries no line of its own.
          expect(await sheet.locator("[data-stage-figures]").count()).toBe(3);
          expect(await lineText(page, 0)).toBe(FIGURES1);
          expect(await lineText(page, 1)).toBe("— · —");
          expect(await lineText(page, 2)).toBe(FIGURES2);

          // Under each line that spent tokens, the kinds' bar of that stage's own tokens, its legend naming each
          // kind beside its figure; the third stage's runs reported none, so it carries no bar.
          const kindLines = sheet.locator("[data-stage-tokens]");

          expect(await kindLines.count()).toBe(2);
          for (const [at, spent] of [[0, STAGE1_SPENT], [1, STAGE2_SPENT]] as const) {
            const named = await kindLines.nth(at).locator('[data-slot="item"]').evaluateAll((items) =>
              items.map((item) => [item.querySelector('[data-slot="itemLabel"]')?.textContent?.trim() ?? "", item.querySelector('[data-slot="itemTrailing"]')?.textContent?.trim() ?? ""])
            );

            expect(named).toEqual(legend(spent));
            expect(await kindLines.nth(at).locator('[data-slot="segment"]').count()).toBe(4);
            expect(await kindLines.nth(at).locator('[data-slot="itemTrailing"]').first().evaluate((one) => getComputedStyle(one).fontVariantNumeric)).toContain("tabular-nums");
          }

          // Every kind is read where it stands: its word and its figure on one line, inside the dialog's width,
          // and the page never scrolls sideways.
          const kindBoxes = await sheet.evaluate((dialog) => {
            const d = dialog.getBoundingClientRect();
            const items = [...dialog.querySelectorAll('[data-stage-tokens] [data-slot="item"]')] as HTMLElement[];
            const top = (one: Element | null): number => Math.round(one?.getBoundingClientRect().top ?? -1);

            return {
              items: items.length,
              oneLine: items.every((one) => top(one.querySelector('[data-slot="itemLabel"]')) === top(one.querySelector('[data-slot="itemTrailing"]'))),
              inside: items.every((one) => { const r = one.getBoundingClientRect(); return r.left >= d.left && r.right <= d.right + 0.5; }),
              sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth
            };
          });

          expect(kindBoxes).toEqual({ items: 8, oneLine: true, inside: true, sideways: false });

          // The whole over the stages, under the order's span line: the worked time with the turn going now
          // counted to the reading, the tokens whole, the calls.
          expect(await oneLine(page)).toBe(
            [
              wording("todo.label.figures_total"),
              spanClock(wording, 5_760),
              wording("todo.label.step_tokens", { tokens: tokenText(1_244_567 + 236_567 + 8_951_234 + 124_456) }),
              wording("agents.label.job_tools", { n: countText(179) })
            ].join(" · ")
          );
          // Every run falls to a stage shown, so nothing more is said under the whole.
          expect(await page.getByRole("dialog").locator("[data-item-figures-rest]").count()).toBe(0);

          // The numbers keep tabular figures wherever they tick.
          for (const at of [0, 1, 2]) {
            expect(await stageLine(page, at).evaluate((one) => getComputedStyle(one).fontVariantNumeric)).toContain("tabular-nums");
          }

          expect(await stageLine(page, 0).evaluate((one) => getComputedStyle(one).fontVariantNumeric)).toContain("tabular-nums");

          // The muted words still contrast on both grounds.
          const figures = await contrast(page, "[data-stage-figures]");
          const whole = await contrast(page, "[data-item-figures]");
          const kindWords = await contrast(page, '[data-stage-tokens] [data-slot="itemLabel"], [data-stage-tokens] [data-slot="itemTrailing"]');

          expect(kindWords.length).toBeGreaterThan(0);
          expect(Math.min(...figures.map((one) => one.ratio), ...whole.map((one) => one.ratio), ...kindWords.map((one) => one.ratio))).toBeGreaterThanOrEqual(4.5);

          // A reader who cannot see the line hears the figures beside the state and the title; the stage not
          // begun says nothing of figures.
          const buttons = sheet.locator("[data-stage]");

          expect(await buttons.nth(0).getAttribute("aria-label")).toContain([FIGURES1, ...kinds(STAGE1_SPENT)].join(" · "));
          expect(await buttons.nth(3).getAttribute("aria-label")).toBe(
            `${wording("todo.label.task_pending")} · ${wording("todo.label.step_stage_place", { n: 4, of: 4 })} · task-s4`
          );

          // The line of figures never stands over what the finger presses: the stage's own button and the
          // figures do not share ground, and the long title truncates rather than shoving them out.
          const boxes = await sheet.evaluate((dialog) => {
            const buttons = [...dialog.querySelectorAll("[data-stage-stepper] button[data-stage]")] as HTMLButtonElement[];
            // Each figures line belongs to the stage whose button stands nearest before it in the list.
            const overlap = [...dialog.querySelectorAll("[data-stage-figures], [data-stage-tokens]")].map((figures) => {
              const button = buttons.filter((one) => one.compareDocumentPosition(figures) & Node.DOCUMENT_POSITION_FOLLOWING).at(-1)!;
              const b = button.getBoundingClientRect();
              const f = figures.getBoundingClientRect();

              return Math.max(0, Math.min(b.right, f.right) - Math.max(b.left, f.left)) * Math.max(0, Math.min(b.bottom, f.bottom) - Math.max(b.top, f.top));
            });
            const title = dialog.querySelector("button[data-stage] span.truncate") as HTMLElement | null;

            return { overlap, truncated: title !== null && title.scrollWidth > title.clientWidth };
          });

          expect(boxes.overlap).toHaveLength(5);
          expect(Math.max(...boxes.overlap)).toBe(0);
          // The long title truncates wherever the stepper's column is narrower than the words — at the desk too.
          expect(boxes.truncated).toBe(true);

          // Pressing the stage still opens its dialog. The step's heading says its state, its role and its title
          // together, which no other dialog on the screen says; the step's own close button ends it, for a
          // phone's drawer answers no keyboard Escape.
          await buttons.nth(0).click();
          const stepDialog = page.getByRole("dialog").filter({ hasText: `${wording("todo.label.task_done")} · scout` }).first();
          const closeStep = stepDialog.getByRole("button", { name: wording("common.action.close"), exact: true }).first();

          await closeStep.waitFor({ state: "visible", timeout: 10_000 });
          await closeStep.click();
          await stepDialog.waitFor({ state: "detached", timeout: 10_000 });
        } finally {
          await context.close();
        }
      }, 90_000);
    }
  }

  test("the whole of one stage's figures stands behind the tooltip, at a desk in light", async () => {
    const context = await open(WIDTHS[0], "light");

    try {
      const page = await openProgress(context);

      await stageLine(page, 0).hover();
      const tip = page.getByRole("tooltip").filter({ hasText: TIP1 }).first();

      await tip.waitFor({ state: "visible", timeout: 10_000 });
      expect((await tip.innerText()).replace(/\s+/g, " ").trim()).toBe(TIP1);
    } finally {
      await context.close();
    }
  }, 60_000);

  // Runs read that name no stage, as turns before the agency stamped them leave: each settled stage says it has no
  // record where its figures would stand, the running one and the one not begun say nothing, and no whole stands.
  for (const viewport of WIDTHS) {
    test(`a settled stage the runs hold no record of says so, apart from one not begun, ${viewport.width}px`, async () => {
      const context = await browser!.newContext({
        viewport: { width: viewport.width, height: viewport.height }, isMobile: viewport.phone, hasTouch: viewport.phone,
        serviceWorkers: "block", reducedMotion: "reduce"
      });
      const at = cookie.indexOf("=");

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
      await context.route(/\/api\/todos(\?|$)/, async (route) => {
        if (route.request().method() !== "GET") return await route.continue();

        const board = (await (await route.fetch()).json()) as TodoBoard;

        await route.fulfill({ json: { ...board, queue: [item()], standing: { ...board.standing, queue: 1, running: 1 } } });
      });
      await context.route(new RegExp(`/api/todos/${ITEM}(\\?|$)`), (route) => route.fulfill({ json: item() }));
      await context.route(new RegExp(`/api/todos/${ITEM}/work-order(\\?|$)`), (route) =>
        route.request().method() === "GET" ? route.fulfill({ json: ORDER }) : route.continue()
      );
      await context.route(new RegExp(`/api/todos/${ITEM}/runs(\\?|$)`), (route) => route.fulfill({ json: { ...RUNS, figures: UNSTAMPED } }));
      await context.route(new RegExp(`/api/todos/${ITEM}/(notes|approvals|reports|reviews)$`), (route) => route.fulfill({ json: [] }));
      await context.route(new RegExp(`/api/todos/${ITEM}/talk(\\?|$)`), (route) => route.fulfill({ json: { turns: [], answering: false, unanswered: null } }));

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/?todo=${ITEM}`, { waitUntil: "load" });
        const sheet = page.getByRole("dialog").filter({ hasText: "item-title" }).last();

        await sheet.getByRole("tab", { name: wording("todo.label.progress") }).first().click({ timeout: 20_000 });
        await sheet.locator("[data-stage-unrecorded]").first().waitFor({ timeout: 20_000 });

        // The two ended stages, standing first in the order they began, say there is no record; the running stage and
        // the one not begun stand bare.
        const buttons = sheet.locator("[data-stage]");
        const states = await buttons.evaluateAll((all) => all.map((one) => one.getAttribute("data-stage")));
        const said = await sheet.locator("[data-stage-unrecorded]").evaluateAll((all) => all.map((one) => (one.textContent ?? "").trim()));

        expect(states).toEqual(["done", "done", "running", "pending"]);
        expect(said).toEqual([wording("common.label.no_record"), wording("common.label.no_record")]);
        expect(await sheet.locator("[data-stage-figures]").count()).toBe(0);
        // The whole stands, and under it the line saying all of it lies in runs no stage holds.
        expect(await sheet.locator("[data-item-figures]").count()).toBe(1);
        expect(await sheet.locator("[data-item-figures-rest]").evaluate((one) => (one.textContent ?? "").replace(/\s+/g, " ").trim())).toBe(REST);

        // A reader hears it after the state and the title; the stage not begun says nothing of it.
        expect(await buttons.nth(0).getAttribute("aria-label")).toEndWith(` · ${wording("common.label.no_record")}`);
        expect(await buttons.nth(3).getAttribute("aria-label")).not.toContain(wording("common.label.no_record"));

        // The words stand inside the dialog, clear of the stage's button, in readable contrast, and the page never
        // scrolls sideways.
        const boxes = await sheet.evaluate((dialog) => {
          const d = dialog.getBoundingClientRect();
          const buttons = [...dialog.querySelectorAll("[data-stage-stepper] button[data-stage]")] as HTMLButtonElement[];

          return {
            placed: [...dialog.querySelectorAll("[data-stage-unrecorded]")].map((words) => {
              const button = buttons.filter((one) => one.compareDocumentPosition(words) & Node.DOCUMENT_POSITION_FOLLOWING).at(-1)!;
              const b = button.getBoundingClientRect();
              const w = words.getBoundingClientRect();
              const overlap = Math.max(0, Math.min(b.right, w.right) - Math.max(b.left, w.left)) * Math.max(0, Math.min(b.bottom, w.bottom) - Math.max(b.top, w.top));

              return overlap === 0 && w.width > 0 && w.left >= d.left && w.right <= d.right + 0.5;
            }),
            sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth
          };
        });

        // The rest line stands under the whole, inside the dialog and clear of it, its words whole on the screen.
        const rest = await sheet.evaluate((dialog) => {
          const d = dialog.getBoundingClientRect();
          const whole = dialog.querySelector("[data-item-figures]")!.getBoundingClientRect();
          const line = dialog.querySelector("[data-item-figures-rest]") as HTMLElement;
          const r = line.getBoundingClientRect();

          return { under: r.top >= whole.bottom - 0.5, inside: r.left >= d.left && r.right <= d.right + 0.5, whole: line.scrollWidth <= line.clientWidth + 0.5 };
        });

        expect(boxes).toEqual({ placed: [true, true], sideways: false });
        expect(rest).toEqual({ under: true, inside: true, whole: true });
        expect(Math.min(...(await contrast(page, "[data-stage-unrecorded]")).map((one) => one.ratio))).toBeGreaterThanOrEqual(4.5);
        expect(Math.min(...(await contrast(page, "[data-item-figures-rest]")).map((one) => one.ratio))).toBeGreaterThanOrEqual(4.5);
      } finally {
        await context.close();
      }
    }, 60_000);
  }
});
