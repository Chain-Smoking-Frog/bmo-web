import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { AGENT_LOG_OPENING_SIZE, AGENT_LOG_PAGE_SIZE } from "../../apps/web/shared/config";
import { placeOf, withPlace } from "../support/item-place";
import { ROLE_LOG, RUN_LAST } from "../support/role-log";

import type { Browser, BrowserContext, Page } from "playwright-core";
import type { LiveRun, StatusView, TodoBoard, TodoItem } from "../../apps/web/shared/types";

// A running job's log opened from the TODO panel is read by the job and stands on that job's newest line (docs/web.md,
// 「The work view」, 「Where the log comes from」): the seat's log holds the lines of every agent of its role and of the
// runs it has worked through, so the job's own lines are what the panel reads — none of another agent among them — and
// the reader lands on the newest of them, the older ones coming a page at a time as they scroll up. The log is the
// console's own read through the agency's stand-in (tests/support/role-log.ts).
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up; the suite
// stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "agent-log-job-lines", password: "fixture-password-3055" };
const WIDTHS = [
  { width: 1280, height: 800, phone: false },
  { width: 360, height: 780, phone: true }
] as const;

let browser: Browser | null = null;
let cookie = "";

const NOW = Math.floor(Date.now() / 1000);

// The item the seat runs as the job's run, as the TODO panel reads it.
const RUN: LiveRun = {
  id: ROLE_LOG.job, kind: "worker", agent: ROLE_LOG.seat, chatId: null, messageId: null, startedAt: NOW - 600, unit: ROLE_LOG.run, capSeconds: null,
  depth: null, model: null, startedBy: null, todoId: ROLE_LOG.item, progress: null, stop: { kind: "item", id: String(ROLE_LOG.item) }
};

function item(): TodoItem {
  return withPlace({ goal: null, background: null, conversation: [], dropReason: null,
    id: ROLE_LOG.item, title: "Running item", instruction: "item-instruction", requester: "Owner", requesterId: 1, chatId: 1, approved: true, awaitingApproval: false,
    recommended: false, done: false, place: placeOf(ROLE_LOG.item, "working", { job: ROLE_LOG.job }), worker: null, priority: 1, position: 0, status: "running", model: null, agent: null, ranOn: null,
    note: null, reports: [], unfinished: null, rejections: 0, unfinishedResolvedAt: null, unfinishedResolution: null, heldAt: null, heldReason: null,
    heldKind: null, noticesOff: null, mergedInto: null, mergedAt: null, mergedIntoTitle: null, mergedFrom: [], attempts: 1, stopped: null, holding: null,
    waiting: null, deployWaits: false, orderActive: false, seconds: null, spans: [], createdAt: NOW - 4_000,
    doneAt: null
  });
}

// A context signed in at the viewport's size, the item running on the seat.
async function open(viewport: (typeof WIDTHS)[number]): Promise<BrowserContext> {
  const context = await browser!.newContext({
    viewport: { width: viewport.width, height: viewport.height }, isMobile: viewport.phone, hasTouch: viewport.phone, serviceWorkers: "block", reducedMotion: "reduce"
  });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route(/\/api\/status$/, async (route) => {
    const status = (await (await route.fetch()).json()) as StatusView;

    await route.fulfill({ json: { ...status, live: [RUN] } });
  });
  await context.route(/\/api\/todos(\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return await route.continue();

    const board = (await (await route.fetch()).json()) as TodoBoard;

    await route.fulfill({ json: { ...board, queue: [item()], standing: { ...board.standing, queue: 1, running: 1 } } });
  });
  await context.route(new RegExp(`/api/todos/${ROLE_LOG.item}$`), (route) => route.fulfill({ json: item() }));

  return context;
}

// The running item's log opened from its row of the TODO panel.
async function openLog(page: Page): Promise<void> {
  await page.goto(`${origin}/?todo=${ROLE_LOG.item}`, { waitUntil: "load" });
  await page.locator("[data-item-state-log]").click({ timeout: 20_000 });
}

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

// The seat's own log, which the job's lines stand in but no screen of this job reads.
const seatLog = (path: string): boolean => path.endsWith(`/api/agents/${ROLE_LOG.seat}/log`);
const jobLog = (path: string): boolean => path.endsWith(`/api/jobs/${ROLE_LOG.job}/log`);

interface Stood {
  rows: number;
  others: number;
  newestInView: boolean;
  atEnd: boolean;
}

// Where the dialog's log stands: how many lines it holds, whether any of them belongs to another agent of the role,
// whether the job's newest line is in view and the box stands at its end.
async function stood(page: Page): Promise<Stood> {
  return await page.evaluate(() => {
    const log = [...document.querySelectorAll("[role=dialog] [data-agent-log]")].at(-1) as HTMLElement | undefined;

    // The dialog's log is not drawn yet: nothing stands, and the reader is nowhere near its end.
    if (log === undefined) return { rows: 0, others: 0, newestInView: false, atEnd: false };

    let scroller = log.parentElement as HTMLElement;

    while (!/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement as HTMLElement;

    const rows = [...log.querySelectorAll("[data-log-row]")] as HTMLElement[];
    const last = rows.at(-1);
    const box = last?.getBoundingClientRect();

    return {
      rows: rows.length,
      others: rows.filter((one) => (one.textContent ?? "").includes("builder-01") || (one.textContent ?? "").includes("builder-02")).length,
      newestInView: box !== undefined && box.top < scroller.getBoundingClientRect().bottom && box.bottom > scroller.getBoundingClientRect().top,
      atEnd: scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 8
    };
  });
}

// The reader at the top of the log. The first scroll stands with the box's sizes new to the view, which the view reads
// as the layout moving rather than the reader and answers by carrying them back to the end; the scroll after it is
// read as theirs.
async function scrollToHead(page: Page): Promise<void> {
  await until(
    async () => {
      await page.evaluate(() => {
        const log = [...document.querySelectorAll("[role=dialog] [data-agent-log]")].at(-1) as HTMLElement;
        let scroller = log.parentElement as HTMLElement;

        while (!/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement as HTMLElement;

        scroller.scrollTop = 0;
      });
      await Bun.sleep(150);

      return await page.evaluate(() => {
        const log = [...document.querySelectorAll("[role=dialog] [data-agent-log]")].at(-1) as HTMLElement;
        let scroller = log.parentElement as HTMLElement;

        while (!/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement as HTMLElement;

        return scroller.scrollTop;
      });
    },
    (top) => top === 0
  );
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

describe.skipIf(!origin || !touchReady())("a running job's log opened from the TODO panel", () => {
  for (const viewport of WIDTHS) {
    test(`opens the job it works on its newest line, of that job's own lines only, ${viewport.width}px wide`, async () => {
      const context = await open(viewport);

      try {
        const page = await context.newPage();
        const reads: { log: "job" | "seat"; query: URLSearchParams }[] = [];

        page.on("request", (request) => {
          const path = new URL(request.url()).pathname;

          if (jobLog(path)) reads.push({ log: "job", query: new URL(request.url()).searchParams });
          else if (seatLog(path)) reads.push({ log: "seat", query: new URL(request.url()).searchParams });
        });

        await openLog(page);

        const dialog = page.getByRole("dialog").filter({ has: page.locator("[data-agent-log]") }).last();
        // The newest line is read in the log itself: the view's head repeats the newest line the session wrote as
        // what it is doing now, and that stands beside the log rather than in it.
        const newest = dialog.locator("[data-agent-log]").getByText(`${ROLE_LOG.seat} working on step ${RUN_LAST}`, { exact: true });

        // The job's newest page, in one read of the opening size and no cursor: the reader stands on the job's last
        // line, not on its first.
        const opening = (await until(async () => reads[0]?.query, (query) => query !== undefined))!;

        expect(opening.get("limit")).toBe(String(AGENT_LOG_OPENING_SIZE));
        expect(opening.get("after")).toBeNull();
        expect(opening.get("before")).toBeNull();

        await newest.waitFor({ timeout: 15_000 });

        const stoodOn = await until(async () => await stood(page), (one) => one.rows > 0);

        // A call and the result answering it stand as one row, so the rows held are fewer than the lines read in.
        expect(stoodOn.rows).toBeGreaterThan(20);
        // Every line is this job's: nothing of the two other agents of the role, whose lines stand between the job's
        // in the seat's log, came in.
        expect(stoodOn.others).toBe(0);
        expect(stoodOn.newestInView).toBe(true);
        expect(stoodOn.atEnd).toBe(true);
        // Nothing of another log was read beside the job's own lines.
        expect(reads.some((one) => one.log === "seat")).toBe(false);
        expect(await dialog.locator("[data-log-to-end]").isVisible()).toBe(false);

        // Reading up brings the job's older lines, a full page at a time, and still nothing of another agent.
        await scrollToHead(page);

        const older = (await until(async () => reads[1]?.query, (query) => query !== undefined))!;

        expect(older.get("before")).not.toBeNull();
        expect(older.get("limit")).toBe(String(AGENT_LOG_PAGE_SIZE));

        const grown = await until(async () => await stood(page), (one) => one.rows > AGENT_LOG_OPENING_SIZE);

        expect(grown.others).toBe(0);
        // The reader who went up is not carried back down.
        expect(grown.atEnd).toBe(false);
        expect(await dialog.locator("[data-log-to-end]").isVisible()).toBe(true);
      } finally {
        await context.close();
      }
    }, 90_000);

    test(`keeps the job's first line above the reader who reads back to it, ${viewport.width}px wide`, async () => {
      const context = await open(viewport);

      try {
        const page = await context.newPage();

        await openLog(page);

        const dialog = page.getByRole("dialog").filter({ has: page.locator("[data-agent-log]") }).last();

        await until(async () => await stood(page), (one) => one.rows > 0);

        // The run's first line is not read in before the reader asks for it, and the job's header line is nowhere
        // until they have read back through the job.
        expect(await dialog.getByText(ROLE_LOG.header, { exact: true }).isVisible()).toBe(false);

        for (let read = 0; read < 6; read++) {
          await scrollToHead(page);
          await Bun.sleep(400);

          if (await dialog.getByText(ROLE_LOG.header, { exact: true }).isVisible()) break;
        }

        // Every line read back is the job's, whatever stand around it in the seat's log.
        expect((await stood(page)).others).toBe(0);
      } finally {
        await context.close();
      }
    }, 90_000);
  }
});
