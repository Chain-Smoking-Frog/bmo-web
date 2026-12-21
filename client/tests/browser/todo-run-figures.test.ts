import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import { spanClock } from "bmo-ui/app/domain/time";
import { placeOf, withPlace } from "../support/item-place";

import type { Browser, BrowserContext, Locator, Page } from "playwright-core";
import type { ItemRuns, JobLine, TodoBoard, TodoItem, TodoSpan } from "../../apps/web/shared/types";

// The TODO modal's head standing the item's last job on the run record's one line (docs/web.md, the head's run
// record): an item whose job has ended still stands that job's time, tool calls and tokens with when it started and
// when it ended, and a running item's figures move as its runs are read again, with no end yet; the title stands
// beside what it states, the whole record holds one line where the box holds it and falls to a further line by whole
// groups where it does not, the time record stands under the line, and nothing runs past the box's edge or parts a dot
// from what the dot joins.
// It drives the console tests/support/browser-console.ts stands up, serving what the dialog reads through the page's
// own routes; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "todo-run-figures", password: "fixture-password-2826" };
const ITEM = 2826;
const NOW = Math.floor(Date.now() / 1000);
const WIDTHS = [
  { width: 1280, height: 900, phone: false },
  { width: 360, height: 780, phone: true }
] as const;

// Moments whose minutes and seconds are known, so a stamp is read in whichever zone the console shows.
const STARTED = Math.floor((NOW - 3_600) / 3_600) * 3_600 + 2 * 60 + 5;
const ENDED = STARTED + 12 * 60 + 34;

// The ended job's four phases, adding up to its time, so the time record under the figures draws its total and its bar.
// What the last job worked and waited for agents, as its own groups of the line.
const SPLIT = [wording("todo.label.step_time", { time: spanClock(wording, 600) }), wording("todo.label.step_waited", { time: spanClock(wording, 154) })];

const SPANS: TodoSpan[] = [["wait", 30], ["ready", 60], ["agent run", 600], ["finish", 64]].map(([name, seconds]) => ({
  kind: "phase", name: String(name), seconds: Number(seconds), times: 1, tokens: null
}));

function item(running: boolean): TodoItem {
  return withPlace({ goal: null, background: null, conversation: [],
    id: ITEM, title: "item-title", instruction: "item-instruction", requester: "Owner", requesterId: null, chatId: null, approved: true,
    awaitingApproval: false, recommended: false, done: !running, place: placeOf(ITEM, running ? "working" : "done", { job: running ? 91 : null }), worker: "worker-a", priority: 1, position: 0,
    status: running ? "running" : "done", model: null, agent: null, ranOn: null, note: null, reports: [], unfinished: null, rejections: 0,
    dropReason: null,
    unfinishedResolvedAt: null, unfinishedResolution: null, heldAt: null, heldReason: null, heldKind: null, noticesOff: null, mergedInto: null,
    mergedAt: null, mergedIntoTitle: null, mergedFrom: [], attempts: 1, stopped: null, holding: null, waiting: null,
    deployWaits: false, orderActive: false, seconds: null,
    spans: running ? [] : SPANS, createdAt: NOW - 7_200, doneAt: running ? null : ENDED
  });
}

function job(finishedAt: number | null, tools: number, outputTokens: number): JobLine {
  return {
    job: 12, run: "run-a", agent: "worker-a", todoId: ITEM, title: null, purpose: null, startedAt: STARTED, finishedAt, tools, models: [],
    spent: { inputTokens: 5, outputTokens, cacheReadTokens: 80_000, cacheWriteTokens: 900 }
  };
}

function runs(latest: JobLine, read = true): ItemRuns {
  const figures = latest.finishedAt === null || !read ? null : { stages: [], total: { seconds: 754, tools: null, spent: null }, waited: 154, unstaged: null, running: null, readAt: ENDED };
  return { attempts: 1, seconds: latest.finishedAt === null ? null : latest.finishedAt - latest.startedAt, ranOn: null, plan: [], latest, figures,
    jobs: [{ job: latest.job, run: latest.run, agent: latest.agent, state: latest.finishedAt === null ? "running" : "ended", startedAt: latest.startedAt, finishedAt: latest.finishedAt, worked: read ? 600 : null, waited: read ? 154 : null }] };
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

// A context whose item is `running` or done, its runs answered by `latest` on each read once `held` lets them go.
async function open(viewport: (typeof WIDTHS)[number], running: boolean, latest: () => JobLine, held: Promise<void> = Promise.resolve(), read = true): Promise<BrowserContext> {
  const context = await browser!.newContext({ viewport: { width: viewport.width, height: viewport.height }, isMobile: viewport.phone, hasTouch: viewport.phone, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route(/\/api\/todos(\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return await route.continue();

    const board = (await (await route.fetch()).json()) as TodoBoard;

    await route.fulfill({ json: running ? { ...board, queue: [item(true)] } : { ...board, done: [item(false)], doneTotal: 1 , dropped: [], droppedTotal: 0} });
  });
  await context.route(new RegExp(`/api/todos/${ITEM}$`), (route) => route.fulfill({ json: item(running) }));
  await context.route(new RegExp(`/api/todos/${ITEM}/runs(\\?|$)`), async (route) => {
    await held;
    await route.fulfill({ json: runs(latest(), read) });
  });
  await context.route(new RegExp(`/api/todos/${ITEM}/(notes|approvals|reports|reviews)$`), (route) => route.fulfill({ json: [] }));
  await context.route(new RegExp(`/api/todos/${ITEM}/talk$`), (route) => route.fulfill({ json: { messages: [], answering: false, unanswered: null } }));

  return context;
}

// The stamp a label stands for a moment: the label's words around a full date and time ending in the moment's minutes
// and seconds, whichever zone the console reads it in.
function stampOf(key: string, unixSeconds: number): RegExp {
  const moment = new Date(unixSeconds * 1000);
  const tail = `${String(moment.getUTCMinutes()).padStart(2, "0")}:${String(moment.getUTCSeconds()).padStart(2, "0")}`;
  const [before, after] = wording(key, { time: "\u0000" }).split("\u0000");

  return new RegExp(`^${before}\\d{4}-\\d{2}-\\d{2} \\d{2}:${tail}${after}$`);
}

// What a figure reads: its text as one line, since a turning number stands each character in a window of its own.
async function textOf(figure: Locator): Promise<string> {
  return ((await figure.textContent()) ?? "").replace(/\s+/g, " ").trim();
}

async function figuresOf(page: Page) {
  const figures = page.getByRole("dialog").locator("[data-item-job]:visible").first();

  await figures.waitFor({ timeout: 20_000 });

  return figures;
}

// The run record's box, read as the line it stands on: each group of that line in the order it is drawn — its title,
// what the title states, the last job's figures and each of its stamps — with the line of the box it was drawn on,
// what stands under the line, whether anything in the box runs past the box's own edge, and whether a dot between the
// figures stands apart from the parts it joins.
async function recordOf(figures: Locator): Promise<{ groups: { text: string; row: number }[]; under: string[]; overflows: boolean; loneDots: number }> {
  return await figures.evaluate((node) => {
    const box = node.closest("[data-item-run-log]") as HTMLElement;
    const line = box.querySelector("[data-item-run-line]") as HTMLElement;
    const joined = node.querySelector(":scope > span") as HTMLElement;
    const parts = [line.querySelector("dt"), line.querySelector("dd"), joined, ...node.querySelectorAll<HTMLElement>("[data-job-split]"), node.querySelector("[data-job-started]"), node.querySelector("[data-job-ended]")].filter(
      (one): one is HTMLElement => one !== null
    );
    const middle = (one: HTMLElement): number => {
      const place = one.getBoundingClientRect();

      return place.top + place.height / 2;
    };
    // What stands within one line's height of what stands beside it stands on the same line as it.
    const rows: number[] = [];

    for (const one of [...parts].sort((left, right) => middle(left) - middle(right))) {
      if (!rows.some((at) => Math.abs(at - middle(one)) < 10)) rows.push(middle(one));
    }

    const groups = parts.map((one) => ({ text: one === joined ? "figures" : one.innerText.replace(/\s+/g, " ").trim(), row: rows.indexOf(middle(one)) }));
    const edge = box.getBoundingClientRect().right;
    const overflows = box.scrollWidth > box.clientWidth || [...box.querySelectorAll("*")].some((one) => one.getBoundingClientRect().right > edge + 0.5);
    const shown = (one: Element | null): DOMRect | null => {
      const place = one?.getBoundingClientRect();

      return place === undefined || place.width === 0 ? null : place;
    };
    const beside = (one: Element | null, at: number): boolean => {
      const place = shown(one);

      return place !== null && place.top <= at && at <= place.bottom;
    };
    const dots = [...line.querySelectorAll("[aria-hidden=true]")].filter((one) => one.textContent?.trim() === "·" && shown(one) !== null);
    const loneDots = dots.filter((dot) => {
      const at = shown(dot)!.top + shown(dot)!.height / 2;

      return !beside(dot.previousElementSibling, at) || !beside(dot.nextElementSibling, at);
    }).length;

    return {
      groups,
      under: [...box.children]
        .filter((one) => one !== line)
        .map((one) => (one as HTMLElement).innerText.split("\n")[0]!.trim()),
      overflows,
      loneDots
    };
  });
}

describe.skipIf(!origin || !touchReady())("the head's run record on one line", () => {
  // The last case's runs say neither what the job worked nor what it waited.
  for (const { viewport, read } of [...WIDTHS.map((viewport) => ({ viewport, read: true })), { viewport: WIDTHS[1], read: false }]) {
    test(`an ended item still stands its last job's figures and both stamps, ${viewport.width}px wide${read ? "" : ", its time worked unread"}`, async () => {
      let letGo = () => {};
      const held = new Promise<void>((resolve) => {
        letGo = resolve;
      });
      const context = await open(viewport, false, () => job(ENDED, 1_234, 52_000), held, read);

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/?todo=${ITEM}`, { waitUntil: "load" });

        // Until its runs are read, a done item keeps the place its figures and both stamps take, at their height.
        const waiting = page.getByRole("dialog").locator("[data-item-job-waiting]:visible").first();

        await waiting.waitFor({ timeout: 20_000 });
        const kept = (await waiting.boundingBox())!.height;

        letGo();

        const figures = await figuresOf(page);
        const split = read ? SPLIT : [wording("todo.label.step_time", { time: "—" })];

        // The same height to within half a pixel: the layout measures on fractional device pixels, so a
        // sub-pixel difference is the same block, not one re-laid out.
        expect(Math.abs((await figures.boundingBox())!.height - kept)).toBeLessThanOrEqual(0.5);

        expect(await textOf(figures.locator("[data-job-time]"))).toBe(wording("agents.label.job_took", { time: wording("common.label.minutes_seconds", { m: 12, s: 34 }) }));
        expect(await textOf(figures.locator("[data-job-tools]"))).toBe(wording("agents.label.job_tools", { n: "1,234" }));
        expect(await textOf(figures.locator("[data-job-written]"))).toBe("52K");
        expect(await figures.locator("[data-job-started]").innerText()).toMatch(stampOf("todo.label.job_started_at", STARTED));
        expect(await figures.locator("[data-job-ended]").innerText()).toMatch(stampOf("todo.label.job_ended_at", ENDED));

        // The record stands as one line: its title, then the figures, then each stamp, with the time record under
        // it — the total of the item's time over its phase bar — and nothing parted from what it joins.
        const record = await recordOf(figures);

        expect(record.groups.map((one) => one.text)).toEqual([wording("todo.title.run_log"), "figures", ...split, await textOf(figures.locator("[data-job-started]")), await textOf(figures.locator("[data-job-ended]"))]);
        expect(record.groups.map((one) => one.row)).toEqual(viewport.phone ? [0, 1, ...split.map(() => 2), 3, 4] : [0, 0, 0, 0, 0, 0]);
        const total = wording("todo.label.time_total", { time: spanClock(wording, 754) });
        const overAll = [wording("todo.label.step_time", { time: spanClock(wording, 754) }), wording("todo.label.step_waited", { time: spanClock(wording, 154) })];

        expect(record.under).toEqual([read ? [total, ...overAll].join(" · ") : total]);
        expect(await figures.locator("xpath=ancestor::div[@data-item-run-line]/following-sibling::div").first().innerText()).toContain(wording("todo.title.time_phases"));
        expect([record.overflows, record.loneDots]).toEqual([false, 0]);
      } finally {
        await context.close();
      }
    }, 60_000);

  }

  for (const viewport of WIDTHS) {
    test(`a running item's figures move as its runs are read again, with no end yet, ${viewport.width}px wide`, async () => {
      let tools = 3;
      const context = await open(viewport, true, () => job(null, tools, 1_200));

      try {
        const page = await context.newPage();

        await page.clock.install();
        await page.goto(`${origin}/?todo=${ITEM}`, { waitUntil: "load" });

        const figures = await figuresOf(page);
        const toolsText = figures.locator("[data-job-tools]");

        expect(await textOf(toolsText)).toBe(wording("agents.label.job_tools", { n: "3" }));
        expect(await figures.locator("[data-job-started]").innerText()).toMatch(stampOf("todo.label.job_started_at", STARTED));
        expect(await figures.locator("[data-job-ended]").count()).toBe(0);
        // The line saying which run is going stands beside the title rather than under it, with the job's figures and
        // its start following at a desk width; no time is summed until a job ends.
        const record = await recordOf(figures);

        expect(record.groups.map((one) => one.text)).toEqual([wording("todo.title.run_log"), wording("todo.status.running_attempt", { n: 1 }), "figures", ...SPLIT, await textOf(figures.locator("[data-job-started]"))]);
        expect(record.groups.map((one) => one.row)).toEqual(viewport.phone ? [0, 0, 1, 2, 2, 3] : [0, 0, 0, 0, 0, 0]);
        expect(record.under).toEqual([]);
        expect([record.overflows, record.loneDots]).toEqual([false, 0]);

        const ticking = await textOf(figures.locator("[data-job-time]"));

        tools = 7;
        await page.clock.runFor(3_000);
        await figures.locator("[data-job-tools]", { hasText: wording("agents.label.job_tools", { n: "7" }) }).waitFor({ timeout: 10_000 });
        expect(await textOf(figures.locator("[data-job-time]"))).not.toBe(ticking);
      } finally {
        await context.close();
      }
    }, 60_000);
  }
});
