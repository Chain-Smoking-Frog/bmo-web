import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, fingerOn, touchReady } from "./touch";
import { AGENT_LOG_OPENING_SIZE, AGENT_LOG_PAGE_SIZE } from "../../apps/web/shared/config";
import { wording } from "../../apps/web/shared/wording";
import { withPlace } from "../support/item-place";

import type { Browser, BrowserContext, Locator, Page } from "playwright-core";
import type { TouchPoint } from "./touch";
import type { AgentLogLine, JobLine, TodoBoard, TodoItem, WorkOrderView, WorkTask } from "../../apps/web/shared/types";

declare global {
  interface Window {
    // The moment the stage's log was first shown, as the page's own probe writes it.
    stageShown?: { newestInView: boolean; newest: string };
  }
}

// Where a co-work stage's log opens: on the newest line of that stage's own part of the job's lines, that part read
// upward a page at a time to its first line and nothing of the stages beside it coming in (docs/web.md,
// 「The co-work step dialog」 and 「The work view」). A stage of a job that carried several, a stage still running, and
// a stage that ran outside a job all open the same way, and what stands above the log in the same box — the head,
// which is read after the lines — never shifts where the log opened.
//
// It drives the console tests/support/browser-console.ts stands up and answers the job's lines, one run's lines and
// the item's own reads through the page's routes; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "work-view", password: "fixture-password-2311" };
const AGENT = "worker-a";
// The room the item was asked in, which its order names; this check never reads the room itself.
const CHAT = 42;
const ITEM = 41;
const JOB = 4_100;
// A stage that ran outside a job: its lines stand in the seat's own log among another run's.
const ALONE = "unit-alone";
const OTHER = "unit-other";
const NOW = Math.floor(Date.now() / 1000);
const WIDTHS = [
  { width: 1280, height: 900, phone: false },
  { width: 360, height: 780, phone: true }
] as const;

// One second per line, so a stretch's two moments land on whole lines the way the console server turns them.
const BASE = 1_790_000_000;
const at = (id: number) => BASE + id;
// The ended stage's part: its first line is 81 and its last 310, which is 230 lines — one opening page and one page
// above it. The stages beside it stand under the same job: 1..80 before it, 311..400 after it.
const STAGE_FROM = at(81);
const STAGE_TO = at(310);
const STAGE_FIRST = 81;
const STAGE_LAST = 310;
// The stage still running: its part has no close and holds the job's newest lines, 401..430.
const LIVE_FROM = at(401);
const LIVE_LAST = 430;
// The run that is no job's, in the seat's log between two other runs' lines: 501..560.
const ALONE_FIRST = 501;
const ALONE_LAST = 560;

function words(id: number, part: string): string {
  return id % 7 === 0 ? `${part} ${id} ${"a working line that runs long enough to stand taller than its neighbours ".repeat(2)}` : `${part} ${id}`;
}

function line(id: number, run: string, agent: string, text: string): AgentLogLine {
  return {
    id, agent, run, chatId: null, at: at(id), kind: "text", name: null, tool: null, parent: null, ref: null, state: null,
    truncated: false, text, patches: [], patchesMore: 0
  };
}

function jobLine(id: number): AgentLogLine {
  if (id <= 80) return line(id, `job-${JOB}`, AGENT, words(id, "earlier stage"));
  if (id <= STAGE_LAST) return line(id, `job-${JOB}`, AGENT, words(id, "stage part"));
  if (id <= 400) return line(id, `job-${JOB}`, AGENT, words(id, "later stage"));

  return line(id, `job-${JOB}`, AGENT, words(id, "running part"));
}

let JOB_LINES: AgentLogLine[] = Array.from({ length: LIVE_LAST }, (_, index) => jobLine(index + 1));

const SEAT_LINES: AgentLogLine[] = [
  ...Array.from({ length: 40 }, (_, index) => line(461 + index, OTHER, AGENT, words(461 + index, "other run"))),
  ...Array.from({ length: ALONE_LAST - ALONE_FIRST + 1 }, (_, index) => line(ALONE_FIRST + index, ALONE, AGENT, words(ALONE_FIRST + index, "alone run"))),
  ...Array.from({ length: 40 }, (_, index) => line(561 + index, OTHER, AGENT, words(561 + index, "other run")))
];

// What a page of one log answers: the newest lines where the reader holds none, the page before the oldest line held,
// or the lines past the newest — every one kept within the stretch the read carries, which is what holds a stage to
// its own part of a job's lines (docs/web.md, 「Where the log comes from」).
function pageOf(held: AgentLogLine[], url: URL): { lines: AgentLogLine[]; hasMore: boolean } {
  const limit = Number(url.searchParams.get("limit") ?? String(AGENT_LOG_PAGE_SIZE));
  const from = Number(url.searchParams.get("from") ?? "0");
  const to = Number(url.searchParams.get("to") ?? String(Number.MAX_SAFE_INTEGER));
  const before = url.searchParams.get("before");
  const after = url.searchParams.get("after");
  // A read naming a run is answered with that run's lines alone, as the console's own read of one run is.
  const run = url.searchParams.get("run");
  const kept = run === null ? held : held.filter((one) => one.run === run);
  const within = kept.filter((one) => one.at >= from && one.at <= to);
  const older = before === null ? within : within.filter((one) => one.id < Number(before));
  const newer = after === null ? within : within.filter((one) => one.id > Number(after));

  if (after !== null) return { lines: newer.slice(0, limit), hasMore: newer.length > limit };

  return { lines: older.slice(-limit), hasMore: older.length > limit };
}

function task(id: string, state: WorkTask["state"], over: Partial<WorkTask> = {}): WorkTask {
  return {
    id, title: `task-${id}`, repository: null, examined: true, role: "scout", model: "model-a", instruction: `instruction-${id}`, state, attempt: 1,
    unit: null, jobId: null, startedAt: null, result: null, artifact: null, error: null, ...over
  };
}

const ORDER: WorkOrderView = {
  todoId: ITEM, intent: "intent", instruction: "instruction", status: "active", phase: "implementation", stage: 1,
  stages: [{
    title: "stage-one",
    tasks: [
      task("ended", "done", { startedAt: STAGE_FROM * 1_000, jobId: JOB, unit: `job-${JOB}`, logStretch: { from: STAGE_FROM, to: STAGE_TO }, result: "what the ended stage left" }),
      task("live", "running", { startedAt: LIVE_FROM * 1_000, jobId: JOB, unit: `job-${JOB}`, logStretch: { from: LIVE_FROM, to: null } }),
      task("alone", "done", { startedAt: ALONE_FIRST * 1_000, unit: ALONE, result: "a stage that ran outside a job" })
    ]
  }],
  tasks: [], history: [], control: null, worker: AGENT, cwd: `/srv/checkouts/${AGENT}`, chatId: CHAT, model: "auto", error: null, updatedAt: NOW,
  ended: { ended: NOW - 400, alone: NOW - 200 }
};

const JOB_ROW: JobLine = {
  job: JOB, run: `job-${JOB}`, agent: AGENT, todoId: ITEM, title: "item-title", purpose: null, startedAt: NOW - 6_000,
  finishedAt: null, tools: 6, models: [], spent: { inputTokens: 1_000, outputTokens: 2_000, cacheReadTokens: 3_000, cacheWriteTokens: 0 }
};

function item(): TodoItem {
  return withPlace({ goal: null, background: null, conversation: [], dropReason: null,
    id: ITEM, title: "item-title", instruction: "item-instruction", requester: "Owner", requesterId: 1, chatId: null, approved: true, awaitingApproval: false,
    recommended: false, done: false, running: true, liveState: "running", worker: null, priority: 1, position: 0, status: "running", model: null, agent: null, ranOn: null,
    note: null, reports: [], unfinished: null, rejections: 0, unfinishedResolvedAt: null, unfinishedResolution: null, heldAt: null, heldReason: null,
    heldKind: null, noticesOff: null, mergedInto: null, mergedAt: null, mergedIntoTitle: null, mergedFrom: [], attempts: 1, progress: null, stopped: null, holding: null,
    waiting: null, deployWaits: false, closing: null, deployHeld: false, holdPending: false, orderActive: true, seconds: null, spans: [], createdAt: NOW - 9_000,
    doneAt: null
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

// What the screen asks for is answered at once unless the test says otherwise: `late` names the reads to keep back
// until it is released, so the head above the log, the spends under its lines or the page above what is held can each
// be made to stand after the log does.
interface Late {
  head?: () => Promise<void>;
  older?: () => Promise<void>;
}

// A context signed in at the viewport's size, with the item, its order and every log read this screen asks for.
async function openContext(viewport: (typeof WIDTHS)[number], late: Late = {}): Promise<BrowserContext> {
  const context = await browser!.newContext({
    viewport: { width: viewport.width, height: viewport.height }, isMobile: viewport.phone, hasTouch: viewport.phone, serviceWorkers: "block", reducedMotion: "reduce"
  });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route(/\/api\/todos(\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return await route.continue();

    const board = (await (await route.fetch()).json()) as TodoBoard;

    await route.fulfill({ json: { ...board, queue: [item()], standing: { ...board.standing, queue: 1, running: 1 } } });
  });
  await context.route(new RegExp(`/api/todos/${ITEM}(\\?|$)`), (route) => route.fulfill({ json: item() }));
  await context.route(new RegExp(`/api/todos/${ITEM}/work-order(\\?|$)`), async (route) => {
    if (route.request().method() !== "GET") return await route.continue();

    await route.fulfill({ json: ORDER });
  });
  await context.route(new RegExp(`/api/jobs/${JOB}/log(\\?|$)`), async (route) => {
    const asked = new URL(route.request().url());

    if (late.older !== undefined && asked.searchParams.get("before") !== null) await late.older();

    await route.fulfill({ json: pageOf(JOB_LINES, asked) });
  });
  await context.route(new RegExp(`/api/agents/${AGENT}/log(\\?|$)`), (route) => route.fulfill({ json: pageOf(SEAT_LINES, new URL(route.request().url())) }));
  await context.route(new RegExp(`/api/agents/${AGENT}/job(\\?|$)`), async (route) => {
    if (late.head !== undefined) await late.head();

    await route.fulfill({ json: { job: JOB_ROW } });
  });

  // The moment the log is first shown, whether its newest line stands in view then and which line that is: the view
  // is stood at its place while unseen and only then shown, so the reader never watches it scroll down
  // (docs/web.md, 「The work view」).
  await context.addInitScript(() => {
    const seen = window;

    new MutationObserver(() => {
      const log = [...document.querySelectorAll("[data-agent-log]")].find((one) => !one.classList.contains("invisible"));

      if (log === undefined || seen.stageShown !== undefined) return;

      let scroller = log.parentElement;

      while (scroller !== null && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;

      const last = [...log.querySelectorAll("[data-log-row]")].at(-1);
      const box = last?.getBoundingClientRect();
      const frame = scroller?.getBoundingClientRect();

      seen.stageShown = {
        newestInView: box !== undefined && frame !== undefined && box.top < frame.bottom && box.bottom > frame.top,
        newest: last?.textContent?.slice(0, 60) ?? ""
      };
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
  });

  return context;
}

// The item's dialog, open at the viewport's size, with every log read it asks for gathered.
async function openItem(viewport: (typeof WIDTHS)[number], late: Late = {}): Promise<{ page: Page; context: BrowserContext; reads: URLSearchParams[] }> {
  const context = await openContext(viewport, late);
  const page = await context.newPage();
  const reads: URLSearchParams[] = [];

  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;

    // The console stands under a base of its own, so the route is what the address ends with.
    if (path.endsWith(`/api/jobs/${JOB}/log`) || path.endsWith(`/api/agents/${AGENT}/log`)) reads.push(new URL(request.url()).searchParams);
  });

  await page.goto(`${origin}/?todo=${ITEM}`, { waitUntil: "load" });

  // An item opens on its own words; the stages every case here works stand on its progress tab, a press behind them
  // (docs/web.md, the TODO panel's section). The dialog is waited for first, so the press lands on its row and not
  // on the panel standing behind it.
  const sheet = page.getByRole("dialog").filter({ hasText: "item-title" }).last();

  await sheet.getByRole("tab", { name: wording("todo.label.request_text"), exact: true, selected: true }).first().waitFor({ timeout: 20_000 });
  await sheet.getByRole("tab", { name: wording("todo.label.progress") }).first().click({ timeout: 20_000 });
  await sheet.locator("[data-stage-stepper]").first().waitFor({ timeout: 20_000 });

  return { page, context, reads };
}

const itemDialog = (page: Page): Locator => page.getByRole("dialog").filter({ has: page.locator("[data-stage-stepper]") }).last();

// Pressing a stage's sub-stage in the item's dialog, and the log reads its dialog asks for.
async function openStage(viewport: (typeof WIDTHS)[number], sub: number, marker: string, late: Late = {}): Promise<{ page: Page; context: BrowserContext; reads: URLSearchParams[] }> {
  const { page, context, reads } = await openItem(viewport, late);

  await itemDialog(page).locator("[data-substage]").nth(sub).click({ timeout: 20_000 });
  await page.getByRole("dialog").filter({ hasText: marker }).last().waitFor({ timeout: 15_000 });

  return { page, context, reads };
}

// Where a stage's sub-stage stands on the screen, which is what a finger is aimed at. A finger is not a click: it
// lands where it lands, so the control is brought into view first, the way a hand brings its thumb round.
async function stagePoint(page: Page, sub: number): Promise<TouchPoint> {
  const control = itemDialog(page).locator("[data-substage]").nth(sub);

  await control.scrollIntoViewIfNeeded();

  const box = await control.boundingBox();

  if (box === null) throw new Error("the stage's sub-stage stands nowhere on the screen");

  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

// The line of the log that stands nearest a height of the screen: the line a reader whose eyes are there is reading.
// A line is asked for by its height alone, because what floats over the log — its head, held at the top — covers a
// line without moving it.
async function lineUnder(page: Page, marker: string, y: number): Promise<string> {
  return await page.evaluate(({ said, at }) => {
    const log = [...document.querySelectorAll("[role=dialog] [data-agent-log]")].filter((one) => one.closest("[role=dialog]")?.textContent?.includes(said)).at(-1);
    let scroller = log?.parentElement ?? null;

    while (scroller !== null && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;

    const frame = scroller?.getBoundingClientRect();
    const rows = [...(log?.querySelectorAll("[data-log-row]") ?? [])].map((row) => ({ key: row.getAttribute("data-log-row") ?? "", box: row.getBoundingClientRect() }));
    const seen = rows.filter((one) => frame !== undefined && one.box.bottom > frame.top && one.box.top < frame.bottom);
    let best = "";
    let closest = Number.MAX_SAFE_INTEGER;

    for (const one of seen) {
      const far = Math.abs((one.box.top + one.box.bottom) / 2 - at);

      if (far < closest) {
        closest = far;
        best = one.key;
      }
    }

    return best;
  }, { said: marker, at: y });
}

interface Standing {
  newestInView: boolean;
  atEnd: boolean;
  rows: number;
  outside: number;
  firstRow: string;
  // How far the row asked for — the first one held, by default — stands below the top of the view.
  offset: number;
  scrollTop: number;
}

// Where the dialog's log stands: whether its newest line is in view and its box at its end, whether any line of a
// stage beside this one came in, which row stands at the top of the view and how far it is from it.
async function standing(page: Page, marker: string, row: string | null = null): Promise<Standing> {
  return await page.evaluate(({ said, hold }) => {
    const log = [...document.querySelectorAll("[role=dialog] [data-agent-log]")].filter((one) => one.closest("[role=dialog]")?.textContent?.includes(said)).at(-1) as HTMLElement | undefined;

    // The dialog is not drawn yet: nothing stands anywhere in it.
    if (log === undefined) return { newestInView: false, atEnd: false, rows: 0, outside: 0, firstRow: "", offset: 0, scrollTop: 0 };

    let scroller = log.parentElement as HTMLElement;

    while (!/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement as HTMLElement;

    const rows = [...log.querySelectorAll("[data-log-row]")] as HTMLElement[];
    const last = rows.at(-1);
    const first = rows[0];
    const head = scroller.querySelector("[data-work-head]");
    const top = Math.max(scroller.getBoundingClientRect().top, head?.getBoundingClientRect().bottom ?? 0);
    const box = last?.getBoundingClientRect();

    return {
      newestInView: box !== undefined && box.top < scroller.getBoundingClientRect().bottom && box.bottom > top,
      atEnd: scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 8,
      rows: rows.length,
      outside: rows.filter((one) => (one.textContent ?? "").includes("earlier stage") || (one.textContent ?? "").includes("later stage") || (one.textContent ?? "").includes("other run")).length,
      firstRow: first?.getAttribute("data-log-row") ?? "",
      offset: (() => {
        const held = hold === null ? first : (rows.find((one) => one.getAttribute("data-log-row") === hold) ?? first);

        return held === undefined ? 0 : Math.round(held.getBoundingClientRect().top - top);
      })(),
      scrollTop: Math.round(scroller.scrollTop)
    };
  }, { said: marker, hold: row });
}

// The reader at the top of the log, which is what reaches for the page above it, and off the end: the view answers a
// scroll that stands with the box's sizes new to it by carrying the reader back to the end, so the way is walked
// until the view itself says the reader has left the end — the way back to it standing over the log's foot.
async function scrollToHead(page: Page, marker: string, row: string | null = null): Promise<Standing> {
  return await until(
    async () => {
      await page.evaluate((said) => {
        const dialog = [...document.querySelectorAll("[role=dialog]")].filter((one) => one.textContent?.includes(said)).at(-1)!;
        const log = dialog.querySelector("[data-agent-log]") as HTMLElement;
        let scroller = log.parentElement as HTMLElement;

        while (!/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement as HTMLElement;

        scroller.scrollTop = 0;
      }, marker);
      await Bun.sleep(150);

      const left = await page.evaluate(() => document.querySelector("[role=dialog] [data-log-to-end]") !== null);

      return left ? await standing(page, marker, row) : { ...(await standing(page, marker, row)), atEnd: true };
    },
    (one) => !one.atEnd
  );
}

// Where a row stands once the layout has stopped moving: a line's height settles a beat after it comes in, its
// markdown arriving after the plain text it first stood, so the place the reader is held at is read where it comes
// to rest rather than at the frame the page landed in.
async function atRest(page: Page, marker: string, row: string): Promise<Standing> {
  let last = await standing(page, marker, row);

  for (let read = 0; read < 40; read++) {
    await Bun.sleep(120);

    const now = await standing(page, marker, row);

    if (now.offset === last.offset && now.rows === last.rows) return now;

    last = now;
  }

  return last;
}

async function until<T>(read: () => Promise<T>, holds: (value: T) => boolean, ms = 15_000): Promise<T> {
  const end = Date.now() + ms;
  let value = await read();

  while (!holds(value) && Date.now() < end) {
    await Bun.sleep(100);
    value = await read();
  }

  return value;
}

const cursorOf = (query: URLSearchParams): string | null => query.get("after") ?? query.get("before");

describe.skipIf(!origin || !touchReady())("a stage of a job that carried several", () => {
  for (const viewport of WIDTHS) {
    test(`opens on its newest line and reads up to its first, ${viewport.width}px wide`, async () => {
      // The page above what is held is held back in its turn, so the place the reader stands at the head of the log is
      // read before anything arrives to move it.
      let releaseOlder = (): void => undefined;
      const olderHeld = new Promise<void>((resolve) => (releaseOlder = resolve));
      const { page, context, reads } = await openStage(viewport, 0, "task-ended", { older: () => olderHeld });

      try {
        // One read of the opening size, with no cursor: the newest page of the stage's own part is where it opens.
        const opening = (await until(async () => reads[0], (query) => query !== undefined))!;

        expect(opening.get("limit")).toBe(String(AGENT_LOG_OPENING_SIZE));
        expect(opening.get("from")).toBe(String(STAGE_FROM));
        expect(opening.get("to")).toBe(String(STAGE_TO));
        expect(cursorOf(opening)).toBeNull();

        const stood = await until(async () => await standing(page, "task-ended"), (one) => one.rows > 0);

        expect(stood.rows).toBe(AGENT_LOG_OPENING_SIZE);
        expect(stood.outside).toBe(0);
        expect(stood.newestInView).toBe(true);
        expect(stood.atEnd).toBe(true);
        // The stage's last line is the newest of its part: nothing of the stage after it was read in.
        expect(stood.firstRow).toBe(String(STAGE_LAST - AGENT_LOG_OPENING_SIZE + 1));

        // It was shown standing there, with no scroll the reader could watch.
        const shown = (await until(async () => await page.evaluate(() => window.stageShown), (one) => one !== undefined))!;

        expect(shown.newestInView).toBe(true);
        expect(shown.newest).toContain(`stage part ${STAGE_LAST}`);

        // The reader goes up to the top of what is held, which is what reaches for the page above it. The line that
        // stood at the top of it is the one they read from.
        const anchor = String(STAGE_LAST - AGENT_LOG_OPENING_SIZE + 1);

        await scrollToHead(page, "task-ended");

        // Where that line stands for them while the page above it is still on its way. The head of the log is not the
        // first row: what is sentinelled and loading above the lines leaves the reader's line some way below the top of
        // the view, and it is that place the view has to keep, not the top of the box itself.
        const heldAt = (await atRest(page, "task-ended", anchor)).offset;

        // One full page is asked for, kept within the same part of the job's lines.
        const before = (await until(async () => reads[1], (query) => query !== undefined))!;

        expect(before.get("before")).toBe(anchor);
        expect(before.get("limit")).toBe(String(AGENT_LOG_PAGE_SIZE));
        expect(before.get("from")).toBe(String(STAGE_FROM));
        expect(before.get("to")).toBe(String(STAGE_TO));

        releaseOlder();

        // The page went in above them: the line they were reading stands where it stood, and the part's first line has
        // come in above it. A line settling its height after the read — its markdown arriving after the plain text it
        // first stood as — is held along with it, so the place is read once the layout has stopped moving.
        const held = await until(async () => await standing(page, "task-ended", anchor), (one) => one.rows === STAGE_LAST - STAGE_FIRST + 1);
        const read = await atRest(page, "task-ended", anchor);

        expect(held.outside).toBe(0);
        expect(read.outside).toBe(0);
        expect(Math.abs(read.offset - heldAt)).toBeLessThanOrEqual(4);

        // Reading on reaches the part's own first line, which is then held at the place it came to, and the log says it
        // starts there.
        const head = await scrollToHead(page, "task-ended", String(STAGE_FIRST));
        const headRest = await atRest(page, "task-ended", String(STAGE_FIRST));

        expect(head.firstRow).toBe(String(STAGE_FIRST));
        expect(headRest.offset).toBeGreaterThanOrEqual(0);
        expect(Math.abs(headRest.offset - head.offset)).toBeLessThanOrEqual(4);
        expect(await page.getByRole("dialog").filter({ hasText: "task-ended" }).last().getByText(wording("agents.message.log_start"), { exact: true }).isVisible()).toBe(true);
        // Nothing waits past the part it opened on: reading up was asked once, and nothing upward is asked again.
        expect(reads.filter((query) => query.get("before") !== null)).toHaveLength(1);
      } finally {
        await context.close();
      }
    }, 90_000);

    test(`holds its opening place while the head above it stands late, ${viewport.width}px wide`, async () => {
      let release = (): void => undefined;
      const headHeld = new Promise<void>((resolve) => (release = resolve));
      const { page, context, reads } = await openStage(viewport, 0, "task-ended", { head: () => headHeld });

      try {
        await until(async () => reads[0], (query) => query !== undefined);

        const beforeHead = await until(async () => await standing(page, "task-ended"), (one) => one.rows > 0);

        expect(beforeHead.newestInView).toBe(true);
        expect(beforeHead.atEnd).toBe(true);

        // The head's job line is read after the lines: it stands above the log in the same box and grows it.
        release();

        await until(async () => await page.locator("[data-work-figures]").count(), (n) => n > 0);

        const afterHead = await standing(page, "task-ended");

        // The reader standing at the end is carried with the box, not left a head's height above it.
        expect(afterHead.newestInView).toBe(true);
        expect(afterHead.atEnd).toBe(true);
        expect(afterHead.rows).toBe(beforeHead.rows);
      } finally {
        release();
        await context.close();
      }
    }, 90_000);
  }
});

describe.skipIf(!origin || !touchReady())("a stage still running", () => {
  for (const viewport of WIDTHS) {
    test(`opens on its newest line with its part open at the end, ${viewport.width}px wide`, async () => {
      const { page, context, reads } = await openStage(viewport, 1, "task-live");

      try {
        const opening = (await until(async () => reads[0], (query) => query !== undefined))!;

        expect(opening.get("from")).toBe(String(LIVE_FROM));
        expect(opening.get("to")).toBeNull();
        expect(cursorOf(opening)).toBeNull();

        const stood = await until(async () => await standing(page, "task-live"), (one) => one.rows > 0);

        expect(stood.outside).toBe(0);
        expect(stood.newestInView).toBe(true);
        expect(stood.atEnd).toBe(true);

        // The line the stage writes next is followed while the reader stands at its end.
        JOB_LINES = [...JOB_LINES, line(LIVE_LAST + 1, `job-${JOB}`, AGENT, words(LIVE_LAST + 1, "running part"))];

        const grown = await until(async () => await standing(page, "task-live"), (one) => one.rows > stood.rows);

        expect(grown.newestInView).toBe(true);
        expect(grown.atEnd).toBe(true);
      } finally {
        await context.close();
      }
    }, 90_000);

    test(`leaves a reader who scrolled up where they read, and goes back on a press, ${viewport.width}px wide`, async () => {
      const { page, context, reads } = await openStage(viewport, 1, "task-live");
      const dialog = page.getByRole("dialog").filter({ hasText: "task-live" }).last();

      try {
        await until(async () => await standing(page, "task-live"), (one) => one.rows > 0);

        const scrolled = await scrollToHead(page, "task-live");
        const read = await atRest(page, "task-live", scrolled.firstRow);

        expect(scrolled.atEnd).toBe(false);
        // The way back to the end stands over the log's foot once the reader has left it.
        expect(await dialog.locator("[data-log-to-end]").isVisible()).toBe(true);

        JOB_LINES = [...JOB_LINES, line(LIVE_LAST + 2, `job-${JOB}`, AGENT, words(LIVE_LAST + 2, "running part"))];

        // The new line is read in, and the line the reader was reading stays where it stood on their screen.
        const grown = await until(async () => await standing(page, "task-live", read.firstRow), (one) => one.rows > read.rows);
        const rest = await atRest(page, "task-live", read.firstRow);

        expect(rest.rows).toBe(grown.rows);
        expect(Math.abs(rest.offset - read.offset)).toBeLessThanOrEqual(2);
        expect(rest.newestInView).toBe(false);

        await dialog.locator("[data-log-to-end]").click();

        const back = await until(async () => await standing(page, "task-live"), (one) => one.atEnd);

        expect(back.newestInView).toBe(true);
        expect(await dialog.locator("[data-log-to-end]").isVisible()).toBe(false);
      } finally {
        await context.close();
      }
    }, 90_000);
  }
});

describe.skipIf(!origin || !touchReady())("a stage that ran outside a job", () => {
  for (const viewport of WIDTHS) {
    test(`opens on that run's newest line, with no other run's line in it, ${viewport.width}px wide`, async () => {
      const { page, context, reads } = await openStage(viewport, 2, "task-alone");

      try {
        const opening = (await until(async () => reads[0], (query) => query !== undefined))!;

        expect(opening.get("run")).toBe(ALONE);
        expect(opening.get("limit")).toBe(String(AGENT_LOG_OPENING_SIZE));
        expect(cursorOf(opening)).toBeNull();

        const stood = await until(async () => await standing(page, "task-alone"), (one) => one.rows > 0);

        expect(stood.rows).toBe(AGENT_LOG_OPENING_SIZE);
        expect(stood.outside).toBe(0);
        expect(stood.newestInView).toBe(true);
        expect(stood.atEnd).toBe(true);
        expect(stood.firstRow).toBe(String(ALONE_LAST - AGENT_LOG_OPENING_SIZE + 1));

        await scrollToHead(page, "task-alone");

        // The run's older lines come next, and the run's first line is where reading up ends.
        const older = (await until(async () => reads[1], (query) => query !== undefined))!;

        expect(older.get("before")).toBe(String(ALONE_LAST - AGENT_LOG_OPENING_SIZE + 1));
        expect(older.get("run")).toBe(ALONE);
        expect(older.get("limit")).toBe(String(AGENT_LOG_PAGE_SIZE));

        const start = await until(async () => await standing(page, "task-alone"), (one) => one.firstRow === String(ALONE_FIRST));

        expect(start.outside).toBe(0);
        expect(start.rows).toBe(ALONE_LAST - ALONE_FIRST + 1);
        expect(await page.getByRole("dialog").filter({ hasText: "task-alone" }).last().getByText(wording("agents.message.log_start"), { exact: true }).isVisible()).toBe(true);
      } finally {
        await context.close();
      }
    }, 90_000);
  }
});

// The stage's dialog as the owner's design rules read it: what floats over the scrolling body must
// stand over nothing that is pressed (「Controls and bars」), and a sheet opened and closed untouched
// closes at once and asks nothing (「Forms」 in controls.md).
describe.skipIf(!origin || !touchReady())("the sheet a stage opens in", () => {
  for (const viewport of WIDTHS) {
    test(`stands the way back to the end over nothing else to press, ${viewport.width}px wide`, async () => {
      const { page, context, reads } = await openStage(viewport, 0, "task-ended");

      try {
        await until(async () => reads[0], (query) => query !== undefined);
        await until(async () => await standing(page, "task-ended"), (one) => one.rows > 0);

        // The way back to the end stands once the reader has left it.
        await scrollToHead(page, "task-ended");

        const said = (await until(
          async () =>
            await page.evaluate(() => {
              const dialog = [...document.querySelectorAll("[role=dialog]")].filter((one) => one.textContent?.includes("task-ended")).at(-1)!;
              const back = dialog.querySelector("[data-log-to-end]") as HTMLElement | null;

              if (back === null) return null;

              const log = dialog.querySelector("[data-agent-log]") as HTMLElement;
              let scroller = log.parentElement as HTMLElement;

              while (!/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement as HTMLElement;

              const box = back.getBoundingClientRect();
              const frame = dialog.getBoundingClientRect();
              // What it stands over must not be something the reader presses: the button takes the presses in its own
              // square, so no other control's centre may fall inside it.
              const covered = [...dialog.querySelectorAll("button, a, [role=button], [role=tab]")]
                .filter((one) => one !== back && !back.contains(one) && !one.contains(back))
                .filter((one) => {
                  const own = one.getBoundingClientRect();

                  if (own.width === 0 || own.height === 0) return false;

                  const x = own.left + own.width / 2;
                  const y = own.top + own.height / 2;

                  return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
                }).length;

              return {
                covered,
                inside: box.top >= frame.top && box.bottom <= frame.bottom && box.right <= frame.right,
                // The sheet's and the modal's own spacing is kept at the foot of the dialog over the lines it floats
                // on, which the reader still reads whole beside it.
                gap: Math.round(frame.bottom - box.bottom),
                over: [...(dialog.querySelectorAll("[data-log-row]") ?? [])].filter((one) => {
                  const own = one.getBoundingClientRect();

                  return own.bottom > box.top && own.top < box.bottom && own.right > box.left && own.left < box.right;
                }).length
              };
            }),
          (one) => one !== null
        ))!;

        expect(said.covered).toBe(0);
        expect(said.inside).toBe(true);
        expect(said.gap).toBeGreaterThanOrEqual(16);
        expect(said.over).toBeGreaterThanOrEqual(1);
      } finally {
        await context.close();
      }
    }, 90_000);

    test(`closes untouched, with nothing asked, ${viewport.width}px wide`, async () => {
      const { page, context, reads } = await openStage(viewport, 0, "task-ended");

      try {
        await until(async () => reads[0], (query) => query !== undefined);

        // The stage's dialog is the one holding the log; the item behind it is named by its stepper. The log stands
        // once its first read has answered, so the close is driven on a dialog that is drawn.
        await until(async () => await page.locator("[data-agent-log]").count(), (n) => n === 1);

        await page.keyboard.press("Escape");

        // Nothing was changed, so nothing is asked: the stage goes, its log with it, and the item stays.
        await until(async () => await page.locator("[data-agent-log]").count(), (n) => n === 0);
        expect(await page.getByRole("dialog").filter({ has: page.locator("[data-stage-stepper]") }).count()).toBe(1);
      } finally {
        await context.close();
      }
    }, 90_000);
  }
});

// The same screen as a hand works it at a phone's size (docs/web.md, 「The co-work step dialog」): a finger presses the
// stage open, drags its way up the log to the lines above it, is left on the line it was reading when the page comes
// in, and finds the way back to the end under its thumb. A drag is the browser's own reading of a gesture — the
// touchstart a page cannot be fooled about, the fling it decides for itself, the scroll it takes the pointer away for
// — which no scripted scroll stands in for. Every drag is driven on a session of its own, as the sheet's own files
// drive a hand: one session held open across several drags leaves the browser holding the touch it made first.
describe.skipIf(!origin || !touchReady())("a finger on a stage's log", () => {
  test("opens on its newest line, reads up on a drag and holds the line it read on", async () => {
    // The page above what is held is held back in its turn, so the line the finger came to rest on is read first.
    let releaseOlder = (): void => undefined;
    const olderHeld = new Promise<void>((resolve) => (releaseOlder = resolve));
    const { page, context, reads } = await openItem(WIDTHS[1], { older: () => olderHeld });

    try {
      await (await fingerOn(page)).tap(await stagePoint(page, 0));
      await page.getByRole("dialog").filter({ hasText: "task-ended" }).last().waitFor({ timeout: 15_000 });

      // A finger's press on the stage opens its log standing on the newest line of that stage's own part.
      const stood = await until(async () => await standing(page, "task-ended"), (one) => one.rows > 0);

      expect(stood.newestInView).toBe(true);
      expect(stood.atEnd).toBe(true);
      expect(stood.outside).toBe(0);

      // The face of the box the log scrolls in is where the hand goes.
      const place = await page.evaluate((said) => {
        const log = [...document.querySelectorAll("[role=dialog] [data-agent-log]")].filter((one) => one.closest("[role=dialog]")?.textContent?.includes(said)).at(-1);
        let scroller = log?.parentElement ?? null;

        while (scroller !== null && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;

        const box = scroller?.getBoundingClientRect();

        return box === undefined ? null : { x: box.left + box.width / 2, top: box.top, bottom: box.bottom };
      }, "task-ended");

      expect(place).not.toBeNull();

      // A hand reads up a log by dragging down: the content comes down and the lines above it come into view, until
      // the head of the log is reached and the page above what is held is asked for.
      const under = await lineUnder(page, "task-ended", place!.top + 80);

      for (let dragged = 0; dragged < 12; dragged++) {
        await (await fingerOn(page)).swipe({ x: place!.x, y: place!.top + 60 }, { x: place!.x, y: place!.bottom - 60 }, { steps: 12 });
        await Bun.sleep(500);

        if (reads.some((query) => query.get("before") !== null)) break;
      }

      const older = (await until(async () => reads.find((query) => query.get("before") !== null), (query) => query !== undefined))!;

      // The head was reached by dragging, and what was asked for is one page of this stage's own part.
      expect(older.get("limit")).toBe(String(AGENT_LOG_PAGE_SIZE));
      expect(older.get("from")).toBe(String(STAGE_FROM));
      expect(older.get("to")).toBe(String(STAGE_TO));

      const panned = await standing(page, "task-ended");

      expect(panned.atEnd).toBe(false);
      expect(panned.outside).toBe(0);
      expect(Number(await lineUnder(page, "task-ended", place!.top + 80))).toBeLessThan(Number(under));

      // The line standing in the middle of the box is the one the hand was reading, and the page above it is still on
      // its way.
      const readFrom = await lineUnder(page, "task-ended", (place!.top + place!.bottom) / 2);

      expect(readFrom).not.toBe("");

      const before = await atRest(page, "task-ended", readFrom);

      releaseOlder();

      const grown = await until(async () => await standing(page, "task-ended", readFrom), (one) => one.rows > before.rows);
      const after = await atRest(page, "task-ended", readFrom);

      // The page went in above the line it was reading: it stands where it stood, and nothing of the stages beside
      // this one came in with it.
      expect(grown.outside).toBe(0);
      expect(after.outside).toBe(0);
      expect(Math.abs(after.offset - before.offset)).toBeLessThanOrEqual(4);

      // And the way back to the end is there under a thumb and does what it says.
      const back = page.locator("[role=dialog] [data-log-to-end]");

      expect(await back.isVisible()).toBe(true);

      const box = (await back.boundingBox())!;

      await (await fingerOn(page)).tap({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

      const ended = await until(async () => await standing(page, "task-ended"), (one) => one.atEnd);

      expect(ended.newestInView).toBe(true);
      expect(await back.isVisible()).toBe(false);
    } finally {
      releaseOlder();
      await context.close();
    }
  }, 90_000);
});
