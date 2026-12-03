import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { placeOf, withPlace } from "../support/item-place";

import type { Browser, BrowserContext, Locator, Page } from "playwright-core";
import type { TodoBoard, TodoItem, JobWait, JobWaitItem } from "../../apps/web/shared/types";

// What a job under way waits for, worked by hand on the two screens that say it: a running row of the TODO panel and
// an agent's cell on agent management's agents tab (docs/web.md, the TODO panel's section and 「What each agent is
// doing now」). A wait is told from work going on by its mark: a pending mark that stands still where a run under way
// turns its own — so the marks are read as drawn, along with the words, how long the wait has stood and that the line
// never gets in the way of what a finger presses. The board and the run list are served through the page's own routes,
// the fixture console's runs aside; how the server reads the agency's answer into a row is the server tests'.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "todo-job-wait", password: "fixture-password-6127" };
const ITEM = 1;
const TITLE = "job-wait-fixture";

const now = () => Date.now();

// The minutes unit of the language the console is read in, taken off the pack so the test holds no words of its own:
// one is how a wait's own length is said, the other how a run's elapsed time is.
const STOOD_MINUTE = wording("common.label.minutes", { m: 0 }).replace("0", "");
const ELAPSED_MINUTE = wording("common.label.minutes_seconds", { m: 0, s: 0 }).split(" ")[0]!.replace("0", "");

// A wait the job left running stands on two things, the older one reporting how far it has come.
const thing = (over: Partial<JobWaitItem> = {}): JobWaitItem => ({
  id: "run-a",
  kind: "shell",
  description: "photo test of the album screen",
  command: "bun run shot",
  since: now() - 29 * 60 * 1_000,
  lastWroteAt: now() - 90_000,
  passed: 7,
  failed: 1,
  ...over
});

const long = (): JobWait => ({
  for: "background-work",
  since: now() - 29 * 60 * 1_000,
  resting: true,
  seat: null,
  checkout: null,
  service: null,
  question: null,
  parked: null,
  waits: [thing(), thing({ id: "run-b", kind: "subagent", description: null, command: null, since: now() - 4 * 60 * 1_000, lastWroteAt: null, passed: null, failed: null })]
});

// A command that has stood long enough for the agency to call it a wait, counted in seconds: the line moves with the
// panel's clock while nothing is asked again.
const short = (): JobWait => ({
  for: "command",
  since: now() - 20_000,
  resting: true,
  seat: null,
  checkout: null,
  service: null,
  question: null,
  parked: null,
  waits: [thing({ id: "run-c", description: null, command: "bun run shot", lastWroteAt: null, passed: null, failed: null })]
});

function item(place: TodoItem["place"]): TodoItem {
  return withPlace({
    id: ITEM,
    title: TITLE,
    instruction: "job-wait-brief",
    goal: null,
    background: null,
    conversation: [],
    requester: "Owner",
    requesterId: 42,
    chatId: 42,
    approved: true,
    awaitingApproval: false,
    recommended: false,
    done: false,
    worker: "worker",
    priority: 1,
    position: 0,
    status: "leased",
    model: null,
    agent: "agent-a",
    ranOn: null,
    note: null,
    reports: [],
    unfinished: null,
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
    attempts: 1,
    progress: null,
    stopped: null,
    holding: null,
    waiting: null,
    deployWaits: false,
    orderActive: false,
    seconds: null,
    spans: [],
    createdAt: Math.floor(now() / 1000) - 3_600,
    doneAt: null,
    place
  });
}

let browser: Browser | null = null;
let cookie = "";

beforeAll(async () => {
  if (!origin || !touchReady()) return;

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

/** A context on the console, its queue holding one running row whose job waits as `waiting` says. */
// `moving` stands the machine's own motion: a mark's stillness can only be read where a working mark is left turning.
async function openPanel(waiting: () => JobWait | null, size: readonly [number, number], moving = false): Promise<{ page: Page; context: BrowserContext }> {
  // The console's words follow the reader's language, so the run asks for the source language it is judged in.
  const context = await browser!.newContext({ viewport: { width: size[0], height: size[1] }, locale: "ko-KR", serviceWorkers: "block", reducedMotion: moving ? "no-preference" : "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route(/\/api\/todos(\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return await route.continue();

    const board = (await (await route.fetch()).json()) as TodoBoard;
    const jobWaiting = waiting();

    await route.fulfill({
      json: { ...board, queue: [item(placeOf(ITEM, "working", { job: 91, jobWaiting }))], standing: { ...board.standing, queue: 1, running: 1 } }
    });
  });

  const page = await context.newPage();

  await page.goto(`${origin}/`, { waitUntil: "load" });

  const row = page.locator(`[data-todo-id="${ITEM}"]:visible`).first();

  if (!(await row.waitFor({ timeout: 10_000 }).then(() => true, () => false))) {
    await page.getByRole("button", { name: wording("todo.action.open_todo") }).click();
    await row.waitFor({ timeout: 10_000 });
  }

  return { page, context };
}

async function refresh(page: Page): Promise<void> {
  const reads = page.waitForResponse((answer) => /\/api\/todos(\?|$)/.test(answer.url()) && answer.request().method() === "GET");

  await page.getByRole("button", { name: wording("common.action.refresh") }).locator("visible=true").first().click();
  await reads;
}

const waitLine = (row: Locator): Locator => row.locator("[data-item-job-wait]").first();

/** What a mark is drawn as: the glyph it carries, read off the style that draws it, and whether it turns. */
function drawnMark(mark: Locator): Promise<{ glyph: string; spins: boolean }> {
  return mark.evaluate((one) => {
    const style = getComputedStyle(one);

    return { glyph: style.maskImage || style.webkitMaskImage, spins: style.animationName !== "none" };
  });
}

describe.skipIf(!origin || !touchReady())("what a job under way waits for, on a running row", () => {
  test("says the kind, the thing it waits on and how long it has stood, under a row that still reads at work", async () => {
    const { page, context } = await openPanel(long, [1280, 900], true);

    try {
      const row = page.locator(`[data-todo-id="${ITEM}"]:visible`).first();
      const line = waitLine(row);

      await line.waitFor({ timeout: 10_000 });
      const words = (await line.innerText()).replace(/\s+/g, " ").trim();

      // The kind's own word, the one thing it stands on named, how many it stands on and the time it has stood.
      expect(words).toContain(wording("todo.label.job_wait_background"));
      expect(words).toContain("photo test of the album screen");
      expect(words).toContain(wording("todo.label.job_wait_parts", { n: 2 }));
      expect(words).toMatch(new RegExp(`\\d+${STOOD_MINUTE}$`));
      // The wait stands beside the standing word, never in place of it: the job is at work and holds its seat.
      await row.getByText(wording("todo.label.state_working"), { exact: true }).first().waitFor({ timeout: 5_000 });

      // Told from work going on by its mark, and not by colour alone: a glyph is drawn there, and it stands still.
      const drawn = await drawnMark(line.locator("span").first());

      expect(drawn.glyph).not.toBe("none");
      expect(drawn.spins).toBe(false);

      // The opened item says the whole wait, thing by thing, with how far each run says it has come.
      await row.getByText(TITLE).first().click();

      const parts = page.locator("[data-item-job-wait-parts] li");

      await parts.first().waitFor({ timeout: 10_000 });
      expect(await parts.count()).toBe(2);
      expect((await parts.first().innerText()).replace(/\s+/g, " ")).toContain(wording("todo.label.job_wait_progress", { passed: 7, failed: 1 }));
      expect(await parts.nth(1).innerText()).toContain(wording("todo.label.job_wait_kind_subagent"));

      // Where the agency answers no wait, nothing stands under the row at all.
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").first().waitFor({ state: "detached", timeout: 10_000 });
    } finally {
      await context.close();
    }
  }, 90_000);

  test("moves on the panel's own clock, with nothing asked again", async () => {
    // The same row, served once with the wait standing on it and once with the wait gone, the page never
    // reloaded between the two.
    let askedFor = true;
    const { page, context } = await openPanel(() => (askedFor ? short() : null), [1280, 900]);

    try {
      const line = waitLine(page.locator(`[data-todo-id="${ITEM}"]:visible`).first());

      await line.waitFor({ timeout: 10_000 });

      const before = (await line.innerText()).replace(/\s+/g, " ");

      // A wait counted in seconds is redrawn by the panel's own clock, with nothing pressed and the page never
      // reloaded.
      await page.waitForFunction(
        (words) => document.querySelector("[data-item-job-wait]")?.textContent?.replace(/\s+/g, " ") !== words,
        before,
        { timeout: 5_000, polling: 200 }
      );

      const after = (await line.innerText()).replace(/\s+/g, " ");

      expect(after).not.toBe(before);
      expect(after).toContain(wording("todo.label.job_wait_command"));

      // And the wait's own end takes the line away, with the row still at work under it.
      askedFor = false;
      await refresh(page);
      expect(await waitLine(page.locator(`[data-todo-id="${ITEM}"]:visible`).first()).count()).toBe(0);
      await page.locator(`[data-todo-id="${ITEM}"]:visible`).first().getByText(wording("todo.label.state_working"), { exact: true }).first().waitFor({ timeout: 5_000 });
    } finally {
      await context.close();
    }
  }, 90_000);

  for (const size of [[1280, 900], [360, 780]] as const) {
    test(`stands inside its row and leaves every press of it reachable, ${size[0]}px wide`, async () => {
      const { page, context } = await openPanel(long, size);
      const phone = size[0] < 500;

      try {
        const row = page.locator(`[data-todo-id="${ITEM}"]:visible`).first();
        const line = waitLine(row);

        await line.waitFor({ timeout: 10_000 });

        const box = await line.boundingBox();
        const rowBox = await row.boundingBox();
        const titleBox = await row.getByText(TITLE).first().boundingBox();

        expect(box).not.toBeNull();
        expect(rowBox).not.toBeNull();
        expect(titleBox).not.toBeNull();

        // The line is a line of the row: within its edges, under its title, so nothing of it stands over what a press
        // on the title reaches.
        expect(box!.x).toBeGreaterThanOrEqual(rowBox!.x - 1);
        expect(box!.x + box!.width).toBeLessThanOrEqual(rowBox!.x + rowBox!.width + 1);
        expect(box!.y).toBeGreaterThanOrEqual(titleBox!.y + titleBox!.height - 1);

        // At a phone's width the words wrap within the panel instead of running past it; every thing the wait stands on
        // is reached by opening the item, which a press of the title still does.
        if (phone) expect(box!.width).toBeLessThanOrEqual(rowBox!.width);

        await row.getByText(TITLE).first().click();
        await page.locator("[data-item-job-wait-parts]").first().waitFor({ timeout: 10_000 });
        await page.getByRole("dialog").first().waitFor({ state: "visible", timeout: 10_000 });
      } finally {
        await context.close();
      }
    }, 90_000);
  }
});

describe.skipIf(!origin || !touchReady())("an agent whose job waits on something", () => {
  const seat = (at: number): JobWait => ({
    for: "seat",
    since: at,
    resting: true,
    seat: "worker-03",
    checkout: null,
    service: null,
    question: null,
    parked: null,
    waits: []
  });

  for (const size of [[1280, 900], [360, 780]] as const) {
    test(`stands a still mark, its words and the wait's own length on its cell, ${size[0]}px wide`, async () => {
      // The waiting mark is told from the working one by its own stillness, so motion is left as the machine has it,
      // and the run asks for the language the words it is judged in are written in.
      const context = await browser!.newContext({ viewport: { width: size[0], height: size[1] }, locale: "ko-KR", isMobile: size[0] < 500, hasTouch: size[0] < 500, serviceWorkers: "block", reducedMotion: "no-preference" });
      const at = cookie.indexOf("=");
      const began = now();
      // One agent's job waits for a seat the agency says another agent holds; its run took the seat long before the
      // wait began. Beside it an agent at work, whose mark turns.
      const view = {
        readAt: began,
        runs: [
          { role: "worker", agent: "worker-01", place: "repo-a", path: "/srv/checkouts/repo-a", source: "Job", provider: null, model: null, since: began - 600_000, title: "First item", itemId: 12, job: 91, waiting: seat(began - 150_000), log: "job-91", session: null, stop: { kind: "item", id: "12" } },
          { role: "worker", agent: "worker-02", place: "repo-a", path: "/srv/checkouts/repo-a-w2", source: "Job", provider: null, model: null, since: began - 600_000, title: "Second item", itemId: 13, job: 92, waiting: null, log: "job-92", session: null, stop: { kind: "item", id: "13" } }
        ],
        reservations: []
      };

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
      await context.route(/\/api\/agent-runs$/, (route) => route.fulfill({ json: view }));

      try {
        const page = await context.newPage();
        const row = (name: string) => page.locator("[data-role-agents-table] tbody tr").filter({ hasText: name });
        const waiting = row("worker-01").locator('[data-agent-state="waiting"]').first();

        await page.goto(`${origin}/organization?company=platform&tab=supervisors`, { waitUntil: "load" });
        await waiting.waitFor({ timeout: 15_000 });

        const words = (await waiting.innerText()).replace(/\s+/g, " ");

        // The same words the row of the queue says, the seat it waits for named beside them.
        expect(words).toContain(wording("todo.label.job_wait_seat"));
        expect(words).toContain("worker-03");
        // Never read as an agent with nothing going.
        expect(await row("worker-01").locator('[data-agent-state="idle"]').count()).toBe(0);
        expect(words).not.toContain(wording("live.label.agent_idle"));

        // Its mark stands still, and the working agent's beside it turns on a glyph of its own: the two are told apart
        // by their marks, not by colour alone.
        const waitingMark = await drawnMark(waiting.locator("span").first());
        const working = row("worker-02").locator('[data-agent-state="working"]').first();
        const workingMark = await drawnMark(working.locator("span").first());

        expect(waitingMark.spins).toBe(false);
        expect(waitingMark.glyph).not.toBe("none");
        expect(workingMark.spins).toBe(true);
        expect(waitingMark.glyph).not.toBe(workingMark.glyph);
        expect(await working.innerText()).not.toContain(wording("todo.label.job_wait_seat"));

        // How long the cell says it has stood is counted from the wait, not from when the seat was taken.
        const elapsed = (await waiting.locator(".tabular-nums").first().innerText()) ?? "";
        const minutes = new RegExp(`(\\d+)${ELAPSED_MINUTE}`).exec(elapsed)?.[1];

        expect(minutes).not.toBeUndefined();
        expect(Number(minutes)).toBeLessThanOrEqual(4);

        // The words are spoken to a screen reader whole, where the drawn line is cut at a phone's width.
        expect(await waiting.getAttribute("aria-label")).toContain(wording("todo.label.job_wait_seat"));

        // A press of the waiting cell still opens its log.
        await waiting.click();
        await page.getByRole("dialog").first().waitFor({ timeout: 15_000 });
        await page.keyboard.press("Escape");
        await page.getByRole("dialog").first().waitFor({ state: "detached", timeout: 15_000 });
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
