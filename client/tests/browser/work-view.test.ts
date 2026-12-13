import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { POLL_INTERVAL_MS } from "../../apps/web/shared/config";
import { wording } from "../../apps/web/shared/wording";
import { placeOf, withPlace } from "../support/item-place";

import type { Browser, BrowserContext, Route } from "playwright-core";
import type { AgentList, AgentLogLine, AgentLogPage, ArchivedMessage, JobLine, JobStage, LiveRun, StageStatistics, StatusView, TodoBoard, TodoItem } from "../../apps/web/shared/types";
import type { DraftRead, DraftRow } from "../../apps/web/shared/drafting";

// The work view and what stands in it, as the browser lays it out (docs/web.md, 「The work view」, 「A tool call」,
// 「The progress stepper」, the TODO modal's tabs and the room screen's record chip): a worker's screen stands its job's
// work order, its figures, its stages and its flat log, a tool call is one block with its command whole and its
// result folded past five lines, the log of a job of several stages holds one stage's lines, a work order's stages
// hold their sub-stages and open the stage dialog with no tab row, the item's tabs stand in one order at both widths, and an answer's record stands its brain, tool and draft
// marks in one button whose panel holds the round's draft answers and its calls across every run of the round whole.
// It drives the console tests/support/browser-console.ts stands up, serving what each place reads through the page's
// own routes; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "work-view", password: "fixture-password-2311" };
const AGENT = "worker";
// The repository the stand-in console lists, whose screen stands the log of its job under the worker it ran on.
const REPOSITORY = "repo-a";
const ITEM = 1;
const CHAT = 42;
const NOW = Math.floor(Date.now() / 1000);
const WIDTHS = [
  { width: 1280, height: 900, phone: false },
  { width: 360, height: 780, phone: true }
] as const;

const RUN: LiveRun = {
  id: 1, kind: "worker", agent: AGENT, chatId: null, messageId: null, startedAt: NOW - 600, unit: "run-b", capSeconds: null,
  depth: null, model: null, startedBy: null, todoId: ITEM, progress: null, stop: { kind: "item", id: String(ITEM) }
};

function line(id: number, run: string, kind: AgentLogLine["kind"], text: string, over: Partial<AgentLogLine> = {}): AgentLogLine {
  return { id, agent: AGENT, run, chatId: null, at: NOW - 500 + id, kind, name: null, tool: null, parent: null, ref: null, state: null, truncated: false, text, patches: [], patchesMore: 0, ...over };
}

const SEARCH = Array.from({ length: 8 }, (_, index) => `src/file-${index}.ts:${index + 1}:const value = ${index};`).join("\n");

const LOG: AgentLogPage = {
  lines: [
    line(1, "run-b", "start", "model-b"),
    line(2, "run-b", "tool", JSON.stringify({ command: "rg -n value src", description: "Find every value" }), { name: "Bash", tool: { name: "Bash", icon: null }, ref: "c1" }),
    line(3, "run-b", "tool-result", SEARCH, { name: "Bash", tool: { name: "Bash", icon: null }, ref: "c1", state: "succeeded" }),
    line(4, "run-b", "tool", JSON.stringify({ file_path: "/srv/checkouts/worker/src/a.ts" }), { name: "Read", tool: { name: "Read", icon: null }, ref: "c2" }),
    line(5, "run-b", "tool-result", "export const a = 1;", { name: "Read", tool: { name: "Read", icon: null }, ref: "c2", state: "succeeded" }),
    line(6, "run-b", "text", "working on it"),
    // Enough after it that the log runs well past the height of the screen.
    ...Array.from({ length: 30 }, (_, index) => [
      line(7 + index * 2, "run-b", "tool", JSON.stringify({ command: `echo ${index}`, description: `Step ${index}` }), { name: "Bash", tool: { name: "Bash", icon: null }, ref: `s${index}` }),
      line(8 + index * 2, "run-b", "tool-result", `out ${index}`, { name: "Bash", tool: { name: "Bash", icon: null }, ref: `s${index}`, state: "succeeded" })
    ]).flat()
  ],
  hasMore: false
};

const JOB: JobLine = { job: 21, run: "run-b", agent: AGENT, todoId: ITEM, title: "item-title", purpose: null, startedAt: NOW - 600, finishedAt: null, tools: 2, models: [],
  spent: { inputTokens: 1_500, outputTokens: 37_000, cacheReadTokens: 640_000, cacheWriteTokens: 9_000 } };

function item(): TodoItem {
  return withPlace({ goal: null, background: null, conversation: [], dropReason: null,
    id: ITEM, title: "item-title", instruction: "item-instruction", requester: "Owner", requesterId: CHAT, chatId: CHAT, approved: true, awaitingApproval: false, recommended: false, done: false,
    place: placeOf(ITEM, "working", { job: 91 }), worker: null, priority: 1, position: 0, status: "running", model: null, agent: null, ranOn: null, note: null, reports: [], unfinished: null,
    rejections: 0,
    unfinishedResolvedAt: null, unfinishedResolution: null, heldAt: null, heldReason: null, heldKind: null, noticesOff: null,
    mergedInto: null, mergedAt: null, mergedIntoTitle: null, mergedFrom: [], attempts: 1, stopped: null, holding: null, waiting: null,
    deployWaits: false, orderActive: true, seconds: null, spans: [], createdAt: NOW - 4_000, doneAt: null
  });
}

// An answer of the chat agent whose round ran two turns of its session, a call in each, one of them reading the brain,
// and whose instruction pipeline ran one stage that revised the message.
const ANSWER_ID = "9001";
const ANSWER: ArchivedMessage = {
  chatId: CHAT, messageId: ANSWER_ID, senderId: 0, senderName: "agent-a", sentAt: NOW - 100, text: "the answer", imagePath: null,
  replyToMessageId: null, agent: true, round: "round-a",
  drafts: { round: "round-a", asked: 1, end: "message", reads: [] },
  actions: { agent: "agent-a", runs: ["turn-a", "stage-a"], documents: 0, held: 0, tools: 2, brain: 1, records: [] }
};
const DRAFT_ANSWER = "the whole message as the first stage revised it";
const DRAFT_ROWS: DraftRow[] = [
  { id: 1, number: 1, question: "review", kind: "stage", answerChars: DRAFT_ANSWER.length, changed: true, outcome: "revised", detail: null, ms: 1_000, at: NOW - 200, answer: DRAFT_ANSWER, reads: [] },
  { id: 2, number: 2, question: "", kind: "end", answerChars: 0, changed: false, outcome: "message", detail: null, ms: 0, at: NOW - 150, answer: null, reads: [] }
];
const RUN_LINES: Record<string, AgentLogLine[]> = {
  "turn-a": [line(21, "turn-a", "tool", JSON.stringify({ command: "ls" }), { agent: "agent-a", name: "bash", tool: { name: "bash", icon: null }, ref: "r1" })],
  "stage-a": [line(22, "stage-a", "tool", JSON.stringify({ query: "who" }), { agent: "agent-a", name: "mcp__bmo__brain_recall", tool: { name: "brain_recall", icon: null }, ref: "r2" })]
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

async function open(viewport: (typeof WIDTHS)[number]): Promise<BrowserContext> {
  const context = await browser!.newContext({ viewport: { width: viewport.width, height: viewport.height }, isMobile: viewport.phone, hasTouch: viewport.phone, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route(/\/api\/status$/, async (route) => {
    const status = (await (await route.fetch()).json()) as StatusView;

    await route.fulfill({ json: { ...status, live: [RUN] } });
  });
  // The stand-in files its repositories under the first fixture account, so this account's list holds none; the screen
  // of the repository needs its row, which the list gains here.
  await context.route(/\/api\/agents$/, async (route) => {
    const list = (await (await route.fetch()).json()) as AgentList;
    const template = list.agents.find((one) => one.kind === "role")!;

    await route.fulfill({ json: { ...list, agents: [...list.agents, { ...template, name: REPOSITORY, kind: "repository", label: "Repository A", line: null, runs: [], checkouts: [] }] } });
  });
  await context.route(new RegExp(`/api/agents/${AGENT}/log(\\?|$)`), (route) => route.fulfill({ json: LOG }));
  // The view's log is read by the job the worker's screen stands, not by the run name either screen might carry.
  await context.route(new RegExp(`/api/jobs/${JOB.job}/log(\\?|$)`), (route) => route.fulfill({ json: LOG }));
  await context.route(new RegExp(`/api/agents/(${AGENT}|${REPOSITORY})/job(\\?|$)`), (route) => route.fulfill({ json: { job: JOB } }));
  await context.route(new RegExp(`/api/agents/${AGENT}/job-prompt(\\?|$)`), (route) => route.fulfill({ json: { prompt: { text: "prompt-ko", english: null } } }));
  await context.route(/\/api\/agents\/agent-a\/log\?/, (route: Route) => {
    const run = new URL(route.request().url()).searchParams.get("run") ?? "";

    return route.fulfill({ json: { lines: RUN_LINES[run] ?? [], hasMore: false } });
  });
  await context.route(/\/api\/todos(\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return await route.continue();

    const board = (await (await route.fetch()).json()) as TodoBoard;

    await route.fulfill({ json: { ...board, queue: [item()], standing: { ...board.standing, queue: 1, running: 1 } } });
  });
  await context.route(new RegExp(`/api/todos/${ITEM}$`), (route) => route.fulfill({ json: item() }));
  await context.route(new RegExp(`/api/rooms/${CHAT}/messages`), (route) => route.fulfill({ json: { messages: [ANSWER], judgements: [], hasMore: false } }));
  await context.route(new RegExp(`/api/rooms/${CHAT}/drafts`), (route) => route.fulfill({ json: { rows: DRAFT_ROWS } }));
  // What the answer's round did is read after the page, as the room reads every round's figures.
  await context.route(new RegExp(`/api/rooms/${CHAT}/round-figures`), (route) =>
    route.fulfill({ json: { items: [{ messageId: ANSWER_ID, round: ANSWER.round, spend: null, actions: ANSWER.actions }] } })
  );

  return context;
}

const STATISTICS: StageStatistics = {
  jobs: 3,
  since: NOW - 86_400,
  kinds: [
    { key: "investigation", stages: 2, seconds: 180, average: 90, seats: [{ role: "seeker", model: "model-a", stages: 2, seconds: 180, average: 90 }] },
    { key: "implementation", stages: 1, seconds: 605, average: 605, seats: [{ role: "coder", model: "model-b", stages: 1, seconds: 605, average: 605 }] }
  ]
};

function stageOf(n: number, state: JobStage["state"]): JobStage {
  return { n, label: `stage-${n}`, seat: null, state, seconds: null, rejections: 0, report: null };
}

// What a read of the job's log answers: one line saying which stage was asked, and how full that session stands.
function stageLog(stage: string | null): AgentLogPage {
  if (stage === "3") return { lines: [], hasMore: false };

  return {
    lines: [
      line(1, "run-b", "text", stage === null ? "fixture-whole-job" : `fixture-stage-${stage}`),
      line(2, "run-b", "progress", JSON.stringify({ context: { size: 200, used: 100 } }))
    ],
    hasMore: false
  };
}

async function until<T>(read: () => Promise<T>, holds: (value: T) => boolean, ms = 10_000): Promise<T> {
  const end = Date.now() + ms;
  let value = await read();

  while (!holds(value) && Date.now() < end) {
    await Bun.sleep(100);
    value = await read();
  }

  return value;
}

describe.skipIf(!origin || !touchReady())("the work view", () => {
  for (const viewport of WIDTHS) {
    test(`a worker's screen stands its work order, figures and a flat log, ${viewport.width}px wide`, async () => {
      const context = await open(viewport);

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/agents/${REPOSITORY}`, { waitUntil: "load" });
        await page.locator("[data-tool-call]").nth(1).waitFor({ timeout: 20_000 });

        // The job's prompt is read after the log, so it is waited for rather than read the moment the log stands.
        expect(await until(async () => await page.locator("[data-work-order]").innerText(), (text) => text.includes("prompt-ko"))).toContain("prompt-ko");
        expect(await page.locator("li[data-step]").count()).toBe(0);
        expect(await page.locator("[data-agent-log]").count()).toBe(1);

        // A running job whose log holds no usage record stands what its run's requests have reported so far.
        expect((await page.locator("[data-work-tokens]").innerText()).trim()).toBe(
          [wording("agents.label.usage_input", { n: "1.5K" }), wording("agents.label.usage_output", { n: "37K" }), wording("agents.label.usage_cache_read", { n: "640K" })].join(" · ")
        );

        // The head stays at the top of the page's body however far its log is scrolled, the log opening at its end.
        const standing = async () =>
          await page.locator("[data-work-head]").evaluate((head) => {
            let box = head.parentElement;

            while (box !== null && !/(auto|scroll)/.test(getComputedStyle(box).overflowY)) box = box.parentElement;

            return { head: Math.round(head.getBoundingClientRect().top), box: Math.round(box?.getBoundingClientRect().top ?? -1), scrolled: (box?.scrollTop ?? 0) > 0 };
          });

        expect(await until(standing, (one) => one.scrolled)).toMatchObject({ scrolled: true });

        const held = await standing();

        expect(held.head).toBe(held.box);

        // A call is one block: its description on top, its command whole under the prompt, no JSON of it.
        const search = page.locator("[data-tool-call]").first();
        const text = await search.innerText();

        expect(text.split("\n")[0]).toContain("Find every value");
        expect(await search.locator("[data-tool-command]").innerText()).toBe("rg -n value src");
        expect(text).toContain("❯");
        expect(text).not.toContain('{"');

        // Its result stands five lines and the press that spreads the other three, which folds them back.
        const result = search.locator("[data-tool-result]");

        expect((await result.innerText()).match(/src\/file-\d\.ts/g)?.length).toBe(5);

        const more = result.getByRole("button", { name: wording("agents.label.result_more", { n: "3" }) });

        await more.click();
        expect(await until(async () => (await result.innerText()).match(/src\/file-\d\.ts/g)?.length ?? 0, (n) => n === 8)).toBe(8);
        await result.getByRole("button", { name: wording("agents.label.result_less") }).click();
        expect(await until(async () => (await result.innerText()).match(/src\/file-\d\.ts/g)?.length ?? 0, (n) => n === 5)).toBe(5);
      } finally {
        await context.close();
      }
    }, 90_000);

    test(`a job's log holds the stage under way and follows it until the reader picks, ${viewport.width}px wide`, async () => {
      const context = await open(viewport);
      let states: JobStage["state"][] = ["done", "running", "waiting"];
      const asked: (string | null)[] = [];

      await context.route(new RegExp(`/api/jobs/${JOB.job}/stages(\\?|$)`), (route) =>
        route.fulfill({ json: { job: JOB.job, stages: states.map((state, at) => stageOf(at + 1, state)) } })
      );
      await context.route(new RegExp(`/api/jobs/${JOB.job}/log(\\?|$)`), (route) => {
        const stage = new URL(route.request().url()).searchParams.get("stage");

        asked.push(stage);

        return route.fulfill({ json: stageLog(stage) });
      });

      try {
        const page = await context.newPage();

        await page.clock.install();
        await page.goto(`${origin}/agents/${REPOSITORY}`, { waitUntil: "load" });

        const rows = page.locator("[data-work-stages] [data-stage]");
        const shown = (text: string) => page.locator("[data-agent-log]").getByText(text, { exact: true }).waitFor({ timeout: 20_000 });
        const press = async (locator: ReturnType<typeof page.locator>) => {
          if (viewport.phone) await locator.tap();
          else await locator.click();
        };
        // The stages move and the screen's clock reaches its next read of them, which the stepper is waited to show.
        const moved = async (next: JobStage["state"][]) => {
          states = next;
          await page.clock.runFor(POLL_INTERVAL_MS);

          const words = next.map((state) => (state === "waiting" ? "pending" : state));

          expect(await until(async () => await rows.evaluateAll((all) => all.map((one) => one.getAttribute("data-stage"))), (all) => all.join() === words.join())).toEqual(words);
        };

        await shown("fixture-stage-2");
        expect([...new Set(asked)]).toEqual(["2"]);
        expect((await page.locator("[data-work-context]").innerText()).trim()).toBe("50%");

        await moved(["done", "done", "running"]);
        expect(await until(async () => asked.at(-1), (stage) => stage === "3")).toBe("3");

        // A stage the reader pressed stays, however the work moves on; a finished stage says nothing of how full
        // the running session stands.
        await press(rows.nth(0));
        await shown("fixture-stage-1");
        expect(await page.locator("[data-work-context]").count()).toBe(0);
        asked.length = 0;
        await moved(["done", "running", "waiting"]);
        await shown("fixture-stage-1");
        expect(asked.filter((stage) => stage !== "1")).toEqual([]);

        // A stage the work has not come to says it has not started, over a log of its own lines, which are none.
        await press(rows.nth(2));
        await page.locator("[data-stage-report]").getByText(wording("agents.message.stage_not_started")).waitFor({ timeout: 10_000 });
        await page.getByText(wording("agents.status.no_log")).waitFor({ timeout: 10_000 });
        expect(asked.at(-1)).toBe("3");

        // The whole job stays whole the same way.
        await press(page.locator("[data-work-full-log]"));
        await shown("fixture-whole-job");
        asked.length = 0;
        await moved(["done", "done", "running"]);
        expect(await page.locator("[data-stage-report]").count()).toBe(0);
        expect(asked.filter((stage) => stage !== null)).toEqual([]);
      } finally {
        await context.close();
      }
    }, 90_000);

    test(`the stage time statistics open from a job's stages, by kind, role and model, ${viewport.width}px wide`, async () => {
      const context = await open(viewport);

      await context.route(new RegExp(`/api/jobs/${JOB.job}/stages(\\?|$)`), (route) => route.fulfill({ json: { job: JOB.job, stages: [stageOf(1, "done"), stageOf(2, "running")] } }));
      await context.route(/\/api\/stage-statistics$/, (route) => route.fulfill({ json: STATISTICS }));

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/agents/${REPOSITORY}`, { waitUntil: "load" });

        const button = page.locator("[data-work-statistics]");

        await button.waitFor({ timeout: 20_000 });

        const at = (await button.boundingBox())!;

        expect(at.x + at.width).toBeLessThanOrEqual(viewport.width);
        if (viewport.phone) await button.tap();
        else await button.click();

        const dialog = page.getByRole("dialog").filter({ hasText: wording("agents.title.stage_statistics") });
        await dialog.getByText("coder · model-b").waitFor({ timeout: 10_000 });

        const parts = await dialog.locator("[data-statistics-kind]").evaluateAll((all) =>
          all.map((part) => [
            part.querySelector("h3")!.innerText.trim(),
            ...[...part.querySelectorAll("[data-statistics-row]")].map((row) =>
              [...row.querySelectorAll("span:not([aria-hidden])")].filter((one) => one.children.length === 0).map((one) => (one as HTMLElement).innerText.trim())
            )
          ])
        );
        const span = (m: number, s: number) => wording("common.label.minutes_seconds", { m: String(m), s: String(s) });
        const figures = (name: string, n: number, total: string, average: string) => [
          name,
          wording("agents.label.statistics_count", { n: String(n) }),
          wording("agents.label.statistics_total", { time: total }),
          wording("agents.label.statistics_average", { time: average })
        ];
        const whole = wording("agents.label.statistics_whole");

        expect(parts).toEqual([
          [wording("agents.label.stage_investigation"), figures(whole, 2, span(3, 0), span(1, 30)), figures("seeker · model-a", 2, span(3, 0), span(1, 30))],
          [wording("agents.label.stage_implementation"), figures(whole, 1, span(10, 5), span(10, 5)), figures("coder · model-b", 1, span(10, 5), span(10, 5))]
        ]);

        // Every row stands whole in the dialog: nothing is cut and nothing of it or of the page scrolls sideways.
        const overflow = await dialog.evaluate((box) => ({
          cut: [...box.querySelectorAll("[data-statistics-row] span")].filter((one) => one.getBoundingClientRect().right > box.getBoundingClientRect().right || one.scrollWidth > one.clientWidth + 1 && one.clientWidth > 0).length,
          page: document.documentElement.scrollWidth - window.innerWidth
        }));

        expect(overflow.cut).toBe(0);
        expect(overflow.page).toBeLessThanOrEqual(0);

        // Back closes the dialog and leaves the screen standing.
        const stood = page.url();

        await page.goBack();
        await dialog.waitFor({ state: "hidden", timeout: 10_000 });
        expect(page.url()).toBe(stood);
      } finally {
        await context.close();
      }
    }, 90_000);

    test(`the item's tabs stand in one order, ${viewport.width}px wide`, async () => {
      const context = await open(viewport);

      try {
        const page = await context.newPage();

        // The item is opened by its number in the address, as a notification opens one.
        await page.goto(`${origin}/agents/${AGENT}?todo=${ITEM}`, { waitUntil: "load" });

        const dialog = page.getByRole("dialog").filter({ hasText: "item-title" }).last();

        // An item opens on its progress, wherever it was opened from, the row standing the work read backwards
        // (docs/web.md, the TODO modal's section).
        await dialog.getByRole("tab", { name: wording("todo.label.progress"), selected: true }).first().waitFor({ timeout: 15_000 });

        const tabs = (await dialog.getByRole("tab").allInnerTexts()).map((one) => one.trim());

        expect(tabs).toEqual(["todo.label.progress", "todo.label.field_instruction", "todo.label.request_text", "todo.label.discussion", "todo.label.control"].map((key) => wording(key)));

      } finally {
        await context.close();
      }
    }, 90_000);

    test(`a round's draft answers stand whole and its calls are read from every run, ${viewport.width}px wide`, async () => {
      const context = await open(viewport);

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/rooms/${CHAT}`, { waitUntil: "load" });

        const message = page.locator(`[data-message="m${ANSWER_ID}"]`);

        await message.waitFor({ timeout: 20_000 });

        // The record's one button stands the round's calls and its pipeline's stages as marks with their counts.
        const chip = message.getByRole("button", { name: new RegExp(wording("room.label.chip_record")) });

        await chip.waitFor({ timeout: 10_000 });
        expect((await chip.locator("[data-record-tools]").innerText()).trim()).toBe("2");
        expect((await chip.locator("[data-record-drafts]").innerText()).trim()).toBe("1");

        // Pressing it spreads one panel: every round stands open with its answer whole, with no press of its own.
        await chip.click();

        const record = message.locator("[data-record]");

        await record.locator("[data-draft-answer]").first().waitFor({ timeout: 10_000 });
        expect(await record.locator("[data-draft-answer]").first().innerText()).toContain(DRAFT_ANSWER);

        // The calls are read from every run of the round, the answer's turn and the stage's alike.
        expect(await until(async () => await record.locator("[data-tool-call]").count(), (n) => n >= 2)).toBe(2);
        expect(await record.innerText()).toContain("brain_recall");
        expect(await record.locator("[data-tool-command]").allInnerTexts()).toContain("ls");
      } finally {
        await context.close();
      }
    }, 90_000);

    test(`what a round's end names as read stands in the record once, as a diff of new and held before the calls, ${viewport.width}px wide`, async () => {
      const context = await open(viewport);
      const reads: DraftRead[] = [
        { path: "core/facts.md", holds: "core facts", how: "attached" },
        { path: "notes/today.md", holds: null, how: "read" },
        { path: "people/index.md", holds: "people", how: "held" }
      ];

      await context.route(new RegExp(`/api/rooms/${CHAT}/messages`), (route) =>
        route.fulfill({ json: { messages: [{ ...ANSWER, drafts: { ...ANSWER.drafts!, reads } }], judgements: [], hasMore: false } })
      );
      await context.route(new RegExp(`/api/rooms/${CHAT}/drafts`), (route) =>
        route.fulfill({ json: { rows: DRAFT_ROWS.map((row) => (row.kind === "end" ? { ...row, reads } : row)) } })
      );

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/rooms/${CHAT}`, { waitUntil: "load" });

        const message = page.locator(`[data-message="m${ANSWER_ID}"]`);

        await message.waitFor({ timeout: 20_000 });

        const chip = message.getByRole("button", { name: new RegExp(wording("room.label.chip_record")) });

        await chip.waitFor({ timeout: 10_000 });
        // The record's brain mark stands what the session held, then what the round read new as a plus.
        expect((await chip.locator("[data-record-brain]").innerText()).replace(/\s/g, "")).toBe("1+2");

        await chip.click();

        const record = message.locator("[data-record]");
        const spread = record.locator("[data-brain-reads]");

        await spread.first().waitFor({ timeout: 10_000 });
        // The round's reads stand once, as one list read like a diff: what was read new first, as added lines, then
        // what was held, plain.
        expect(await spread.count()).toBe(1);
        expect(await spread.locator("[data-brain-read]").count()).toBe(3);

        const fresh = await spread.locator('[data-brain-read="new"]').allInnerTexts();

        expect(fresh.map((one) => one.replace(/^\+\s*/, "").trim())).toEqual(["core facts", "notes/today.md"]);
        expect(await spread.locator('[data-brain-read="held"]').innerText()).toContain("people");

        // The list stands first in the panel, and the brain call the log holds follows it.
        const call = record.locator("[data-tool-call]").filter({ hasText: "brain_recall" });

        await call.first().waitFor({ timeout: 10_000 });
        expect(await spread.evaluate((list, after) => (list.compareDocumentPosition(after!) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0, await call.first().elementHandle())).toBe(true);
      } finally {
        await context.close();
      }
    }, 90_000);
  }
});
