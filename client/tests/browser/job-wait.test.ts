import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { join } from "node:path";

import { wording } from "../../apps/web/shared/wording";
import { shot } from "./shot";
import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { placeOf, withPlace } from "../support/item-place";

import type { Browser, BrowserContext, Locator, Page } from "playwright-core";
import type { TodoBoard, TodoItem, JobWait, JobWaitItem, JobWaitKind } from "../../apps/web/shared/types";

// What a job under way waits for, worked by hand on the screen that says it: a running row of the TODO panel
// (docs/web.md, the TODO panel's section). A wait is told from work going on by its mark: a pending mark that stands
// still where a run under way turns its own — so the marks are read as drawn, along with the words, how long the wait
// has stood and that the line never gets in the way of what a finger presses. The board is served through the page's
// own routes; how the server reads the agency's answer into a row is the server tests'.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "todo-job-wait", password: "fixture-password-6127" };
const ITEM = 1;
// Where the hand look keeps its pictures, named by the run that asks for them.
const shots = process.env.BMO_JOB_WAIT_SHOTS?.trim() ?? "";
const TITLE = "job-wait-fixture";

const now = () => Date.now();

// The minutes unit of the language the console is read in, taken off the pack so the test holds no words of its own:
// how a wait's own length is said.
const STOOD_MINUTE = wording("common.label.minutes", { m: 0 }).replace("0", "");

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
  check: null,
  orderer: null,
  owes: null,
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
  check: null,
  orderer: null,
  owes: null,
  waits: [thing({ id: "run-c", description: null, command: "bun run shot", lastWroteAt: null, passed: null, failed: null })]
});

function item(id: number, place: TodoItem["place"]): TodoItem {
  return withPlace({
    id,
    title: id === ITEM ? TITLE : `${TITLE} ${id}`,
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

/** A context on the console, its queue holding the rows the test names, at `size`.
 * `moving` stands the machine's own motion: a mark's stillness can only be read where a working mark is left turning. */
async function openRows(rows: () => TodoItem[], size: readonly [number, number], moving = false): Promise<{ page: Page; context: BrowserContext }> {
  // The console's words follow the reader's language, so the run asks for the source language it is judged in, and a
  // narrow width is worked as the phone it is, not as a desk squeezed down.
  const phone = size[0] < 500;
  const context = await browser!.newContext({ viewport: { width: size[0], height: size[1] }, locale: "ko-KR", isMobile: phone, hasTouch: phone, serviceWorkers: "block", reducedMotion: moving ? "no-preference" : "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

  // The row the panel is waited on is the first of the rows the test serves, whatever numbers it gave them.
  const first = rows()[0]?.id ?? ITEM;

  await context.route(/\/api\/todos(\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return await route.continue();

    const board = (await (await route.fetch()).json()) as TodoBoard;
    const shown = rows();

    await route.fulfill({
      json: {
        ...board,
        queue: shown,
        standing: { ...board.standing, queue: shown.length, running: shown.length }
      }
    });
  });
  await context.route(/\/api\/todos\/\d+$/, (route) => {
    const id = Number(new URL(route.request().url()).pathname.split("/").at(-1));
    const found = rows().find((one) => one.id === id);

    return found === undefined ? route.continue() : route.fulfill({ json: found });
  });

  const page = await context.newPage();

  await page.goto(`${origin}/`, { waitUntil: "load" });

  const row = page.locator(`[data-todo-id="${first}"]:visible`).first();

  if (!(await row.waitFor({ timeout: 10_000 }).then(() => true, () => false))) {
    await page.getByRole("button", { name: wording("todo.action.open_todo") }).click();
    await row.waitFor({ timeout: 10_000 });
  }

  return { page, context };
}

// The panel with one running row whose job waits as `waiting` says.
const openPanel = (waiting: () => JobWait | null, size: readonly [number, number], moving = false) =>
  openRows(() => [item(ITEM, placeOf(ITEM, "working", { job: 91, jobWaiting: waiting() }))], size, moving);

async function refresh(page: Page): Promise<void> {
  const reads = page.waitForResponse((answer) => /\/api\/todos(\?|$)/.test(answer.url()) && answer.request().method() === "GET");

  await page.getByRole("button", { name: wording("common.action.refresh") }).locator("visible=true").first().click();
  await reads;
}

const waitLine = (row: Locator): Locator => row.locator("[data-item-job-wait]").first();

/** What a mark is drawn as: the glyph it carries, read off the style that draws it, and whether it turns. The glyph's
 * style arrives after the mark, so it is waited for. */
async function drawnMark(mark: Locator): Promise<{ glyph: string; spins: boolean }> {
  await mark.page().waitForFunction(
    (one) => {
      const style = getComputedStyle(one!);

      return (style.maskImage || style.webkitMaskImage) !== "none";
    },
    await mark.elementHandle(),
    { timeout: 5_000, polling: 100 }
  );

  return mark.evaluate((one) => {
    const style = getComputedStyle(one);

    return { glyph: style.maskImage || style.webkitMaskImage, spins: style.animationName !== "none" };
  });
}

/** Whether the last part of a wait line, how long it has stood, is drawn on one line, its figure never parted from its
 * unit. */
function stoodOnOneLine(line: Locator): Promise<boolean> {
  return line.evaluate((one) => {
    const text = one.textContent ?? "";
    const start = text.lastIndexOf(" · ") + 3;
    const walker = document.createTreeWalker(one, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    let seen = 0;
    let begun = false;

    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const length = node.textContent?.length ?? 0;

      if (!begun && seen + length > start) {
        range.setStart(node, start - seen);
        begun = true;
      }

      seen += length;
      range.setEnd(node, length);
    }

    const tops = new Set([...range.getClientRects()].filter((rect) => rect.width > 0).map((rect) => Math.round(rect.top)));

    return tops.size === 1;
  });
}

/** Waits until every animation that ends has ended, so a picture shows what stands rather than what is fading in. */
function settled(page: Page): Promise<unknown> {
  return page.waitForFunction(() => document.getAnimations().every((one) => one.effect?.getTiming().iterations === Infinity || one.playState !== "running"), undefined, { timeout: 5_000, polling: 100 });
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

      if (shots !== "") {
        await settled(page);
        await shot(page, join(shots, `item-${1280}.png`), { width: 1280 });
      }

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
        // A phone's panel slides in, and the boxes are read once it stands.
        await settled(page);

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

        if (shots !== "") {
          await settled(page);
          await shot(page, join(shots, `row-${size[0]}.png`), { width: size[0] });
        }

        await row.getByText(TITLE).first().click();
        await page.locator("[data-item-job-wait-parts]").first().waitFor({ timeout: 10_000 });
        await page.getByRole("dialog").first().waitFor({ state: "visible", timeout: 10_000 });
      } finally {
        await context.close();
      }
    }, 90_000);
  }
});

// Every kind of waiting the agency answers, stood on the same page at once: the words are the pack's, the marks are
// drawn, and nothing of a long line runs past the row it belongs to (docs/web.md, the TODO panel's section).
interface KindCase {
  id: number;
  wait: () => JobWait;
  head: string;
  // The one thing the kind names, which the line carries beside its own word, where the kind names one.
  subject: string | null;
}

const stood = (over: Partial<JobWait>): JobWait => ({
  for: "seat",
  since: now() - 29 * 60 * 1_000,
  resting: null,
  seat: null,
  checkout: null,
  service: null,
  question: null,
  parked: null,
  check: null,
  orderer: null,
  owes: null,
  waits: [],
  ...over
});

const KINDS: KindCase[] = [
  {
    id: 21,
    wait: () => stood({ for: "background-work", waits: [thing(), thing({ id: "run-b", kind: "subagent", description: null, command: null, lastWroteAt: null, passed: null, failed: null })] }),
    head: wording("todo.label.job_wait_background"),
    subject: "photo test of the album screen"
  },
  { id: 22, wait: () => stood({ for: "command", waits: [thing({ description: null })] }), head: wording("todo.label.job_wait_command"), subject: "bun run shot" },
  { id: 23, wait: () => stood({ for: "answer", question: 5 }), head: wording("todo.label.job_wait_answer"), subject: null },
  { id: 24, wait: () => stood({ for: "answer", question: 5, parked: true }), head: wording("todo.label.job_wait_answer_parked"), subject: null },
  { id: 25, wait: () => stood({ for: "seat", seat: "worker-03" }), head: wording("todo.label.job_wait_seat"), subject: "worker-03" },
  { id: 26, wait: () => stood({ for: "road" }), head: wording("todo.label.job_wait_road"), subject: null },
  { id: 27, wait: () => stood({ for: "supply" }), head: wording("todo.label.job_wait_supply"), subject: null },
  { id: 28, wait: () => stood({ for: "card", service: "card-a" }), head: wording("todo.label.job_wait_card"), subject: "card-a" },
  { id: 30, wait: () => stood({ for: "checkout", checkout: "repo-a" }), head: wording("todo.label.job_wait_checkout"), subject: "repo-a" },
  { id: 29, wait: () => stood({ for: "review", check: "promises", orderer: "supervisor-a" }), head: wording("todo.label.job_wait_review"), subject: "supervisor-a" },
  { id: 32, wait: () => stood({ for: "review", owes: "close", orderer: "supervisor-a" }), head: wording("todo.label.job_wait_review_close"), subject: "supervisor-a" },
  // A kind the console has no word for yet is still a waiting line, said by the name it arrived with.
  { id: 31, wait: () => stood({ for: "moon-battery" as JobWaitKind }), head: wording("todo.label.job_wait_unknown", { kind: "moon-battery" }), subject: null }
];

describe.skipIf(!origin || !touchReady())("every kind of waiting, on the rows of the queue", () => {
  for (const size of [[1280, 900], [360, 780]] as const) {
    test(`says each kind the agency answers, with the thing it stands on and how long it has stood, ${size[0]}px wide`, async () => {
      const { page, context } = await openRows(() => KINDS.map((one) => item(one.id, placeOf(one.id, "working", { job: 90 + one.id, jobWaiting: one.wait() }))), size, true);

      try {
        const heads: string[] = [];

        for (const one of KINDS) {
          const row = page.locator(`[data-todo-id="${one.id}"]:visible`).first();
          const line = waitLine(row);

          await line.waitFor({ timeout: 10_000 });
          const words = (await line.innerText()).replace(/\s+/g, " ").trim();

          expect(words.startsWith(one.head)).toBe(true);
          if (one.subject !== null) expect(words).toContain(one.subject);
          // The time it has stood closes the line, in the shortest true figure.
          expect(words).toMatch(new RegExp(`\\d+${STOOD_MINUTE}$`));
          // And however the line wraps, the figure of that time is never parted from its unit.
          expect(await stoodOnOneLine(line)).toBe(true);
          // Its mark is drawn and stands still, wherever the kind takes it.
          const drawn = await drawnMark(line.locator("span").first());

          expect(drawn.glyph).not.toBe("none");
          expect(drawn.spins).toBe(false);
          // The row still says the item stands at work under the wait.
          await row.getByText(wording("todo.label.state_working"), { exact: true }).first().waitFor({ timeout: 5_000 });

          const said = words.split(" · ")[0]!;

          if (!heads.includes(said)) heads.push(said);
        }

        // No two kinds are read by the same words: each of the twelve the console has words for says its own, and the
        // kind it has none for is said by the name it arrived with, inside the frame for an unknown wait.
        expect(heads.length).toBe(KINDS.length);

        // The line is a line of its row at this width too: within its edges, under its title, and the page does not
        // run sideways under the longest of them.
        await settled(page);
        for (const one of KINDS) {
          const row = page.locator(`[data-todo-id="${one.id}"]:visible`).first();
          const line = waitLine(row);
          const box = await line.boundingBox();
          const rowBox = await row.boundingBox();
          const titleBox = await row.getByText(TITLE).first().boundingBox();

          expect(box).not.toBeNull();
          expect(box!.x).toBeGreaterThanOrEqual(rowBox!.x - 1);
          expect(box!.x + box!.width).toBeLessThanOrEqual(rowBox!.x + rowBox!.width + 1);
          expect(box!.y).toBeGreaterThanOrEqual(titleBox!.y + titleBox!.height - 1);
        }

        const across = await page.evaluate(() => ({ scroll: (document.scrollingElement as HTMLElement | null)?.scrollWidth ?? 0, view: window.innerWidth }));

        expect(across.scroll).toBeLessThanOrEqual(across.view + 1);

        if (shots !== "") {
          await settled(page);
          await shot(page, join(shots, `kinds-${size[0]}.png`), { width: size[0] });
        }
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});

// A command as long as a whole script, which no line may cover the screen with.
const SCRIPT = Array.from({ length: 50 }, (_, at) => `echo "building step ${at} of the release archive"`).join("\n");

/** How tall an element is drawn against its line height, and whether it holds more than it shows. */
function cutOf(one: Locator): Promise<{ lines: number; cut: boolean }> {
  return one.evaluate((element) => ({
    lines: element.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(element).lineHeight),
    cut: element.scrollHeight > element.clientHeight
  }));
}

describe.skipIf(!origin || !touchReady())("a command as long as a script", () => {
  for (const size of [[1280, 900], [360, 780]] as const) {
    test(`is cut at three lines, with the times shown and the whole of it on the opened item, ${size[0]}px wide`, async () => {
      const waiting = stood({ for: "command", waits: [thing({ description: null, command: SCRIPT })] });
      const { page, context } = await openPanel(() => waiting, size);

      try {
        const row = page.locator(`[data-todo-id="${ITEM}"]:visible`).first();
        const line = waitLine(row);

        await line.waitFor({ timeout: 10_000 });

        const lead = await cutOf(line.locator("[data-item-job-wait-lead]"));

        expect(lead.cut).toBe(true);
        expect(lead.lines).toBeLessThanOrEqual(3.1);
        const tail = line.locator("[data-item-job-wait-tail]");

        expect(await tail.isVisible()).toBe(true);
        expect(await tail.innerText()).toContain(wording("todo.label.job_wait_since", { time: "" }).trim());

        if (shots !== "") {
          await settled(page);
          await shot(page, join(shots, `long-row-${size[0]}.png`), { width: size[0] });
        }

        await row.getByText(TITLE).first().click();

        const parts = page.locator("[data-item-job-wait-parts]:visible").first();
        const what = parts.locator("[data-clamped-words]");
        const press = parts.locator("[data-clamped-toggle]");

        await press.waitFor({ timeout: 10_000 });
        expect(await press.innerText()).toBe(wording("common.action.expand"));
        expect(await press.getAttribute("aria-expanded")).toBe("false");
        expect((await cutOf(what)).cut).toBe(true);
        expect((await cutOf(what)).lines).toBeLessThanOrEqual(3.1);

        if (shots !== "") {
          await settled(page);
          await shot(page, join(shots, `long-item-${size[0]}.png`), { width: size[0] });
        }

        await press.click();

        const whole = await cutOf(what);

        expect(whole.cut).toBe(false);
        expect(whole.lines).toBeGreaterThan(10);
        expect(await press.innerText()).toBe(wording("common.action.collapse"));
        expect(await press.getAttribute("aria-expanded")).toBe("true");

        await press.click();
        expect((await cutOf(what)).lines).toBeLessThanOrEqual(3.1);
        expect(await press.innerText()).toBe(wording("common.action.expand"));
      } finally {
        await context.close();
      }
    }, 90_000);
  }
});

describe.skipIf(!origin || !touchReady())("a failing check's command as long as a script", () => {
  for (const size of [[1280, 900], [360, 780]] as const) {
    test(`is cut on the row and unfolds on the opened item, ${size[0]}px wide`, async () => {
      const looping = { command: SCRIPT, runs: 6, failed: 2, since: now() - 29 * 60 * 1_000, changedAt: now() - 40 * 60 * 1_000 };
      const { page, context } = await openRows(() => [item(ITEM, placeOf(ITEM, "working", { job: 91, jobLooping: looping }))], size);

      try {
        const row = page.locator(`[data-todo-id="${ITEM}"]:visible`).first();
        const lead = row.locator("[data-item-job-stuck-lead]").first();

        await lead.waitFor({ timeout: 10_000 });
        expect((await cutOf(lead)).cut).toBe(true);
        expect((await cutOf(lead)).lines).toBeLessThanOrEqual(3.1);
        expect(await row.locator("[data-clamped-toggle]").count()).toBe(0);

        await row.getByText(TITLE).first().click();

        const opened = page.locator("[data-item-job-stuck]:visible").filter({ has: page.locator("[data-clamped-words]") });
        const words = opened.locator("[data-clamped-words]");
        const press = opened.locator("[data-clamped-toggle]");

        await press.waitFor({ timeout: 10_000 });
        expect((await cutOf(words)).lines).toBeLessThanOrEqual(3.1);
        await press.click();
        expect((await cutOf(words)).cut).toBe(false);
        expect((await cutOf(words)).lines).toBeGreaterThan(10);
        await press.click();
        expect((await cutOf(words)).lines).toBeLessThanOrEqual(3.1);
      } finally {
        await context.close();
      }
    }, 90_000);
  }
});

// A job that stands without progress, and one that keeps failing the same check over a checkout that did not change,
// each on a line of its row in the warning tone with a mark of its own (docs/web.md, the TODO panel's section).
describe.skipIf(!origin || !touchReady())("a job that makes no progress, on the rows of the queue", () => {
  const STUCK = [
    { id: 41, place: () => placeOf(41, "working", { job: 410, jobStalled: { since: now() - 29 * 60 * 1_000 } }), head: wording("todo.label.job_stalled") },
    {
      id: 42,
      place: () =>
        placeOf(42, "working", {
          job: 420,
          jobLooping: { command: "bmo check --long-option-that-runs-past-the-edge-of-a-narrow-row", runs: 6, failed: 2, since: now() - 29 * 60 * 1_000, changedAt: now() - 40 * 60 * 1_000 }
        }),
      head: wording("todo.label.job_looping", { runs: 6 })
    }
  ];

  for (const size of [[1280, 900], [360, 780]] as const) {
    test(`says the mark in the warning tone with a glyph, within its row, ${size[0]}px wide`, async () => {
      const { page, context } = await openRows(() => STUCK.map((one) => item(one.id, one.place())), size, true);

      try {
        for (const one of STUCK) {
          const row = page.locator(`[data-todo-id="${one.id}"]:visible`).first();
          const line = row.locator("[data-item-job-stuck]").first();

          await line.waitFor({ timeout: 10_000 });
          expect((await line.innerText()).replace(/\s+/g, " ").trim().startsWith(one.head)).toBe(true);

          const drawn = await drawnMark(line.locator("span").first());

          expect(drawn.glyph).not.toBe("none");
          await settled(page);

          const box = await line.boundingBox();
          const rowBox = await row.boundingBox();

          expect(box!.x).toBeGreaterThanOrEqual(rowBox!.x - 1);
          expect(box!.x + box!.width).toBeLessThanOrEqual(rowBox!.x + rowBox!.width + 1);
        }

        const across = await page.evaluate(() => ({ scroll: (document.scrollingElement as HTMLElement | null)?.scrollWidth ?? 0, view: window.innerWidth }));

        expect(across.scroll).toBeLessThanOrEqual(across.view + 1);
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
