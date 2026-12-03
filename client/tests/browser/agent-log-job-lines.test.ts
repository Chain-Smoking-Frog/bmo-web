import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { AGENT_LOG_OPENING_SIZE, AGENT_LOG_PAGE_SIZE } from "../../apps/web/shared/config";
import { ROLE_LOG, RUN_LAST } from "../support/role-log";

import type { Browser, Page } from "playwright-core";

// A working agent's state cell opens the log of the job its run works, read by the job and standing on that job's
// newest line (docs/web.md, 「Agent screen」, 「The work view」, 「Where the log comes from」): the seat's log holds the
// lines of every agent of its role and of the runs it has worked through, so the job's own lines are what the cell
// reads — none of another agent among them — and the reader lands on the newest of them, the older ones coming a page
// at a time as they scroll up. The log is the console's own read through the agency's stand-in
// (tests/support/role-log.ts).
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

describe.skipIf(!origin || !touchReady())("a working agent's state cell", () => {
  for (const viewport of WIDTHS) {
    test(`opens the job it works on its newest line, of that job's own lines only, ${viewport.width}px wide`, async () => {
      const context = await browser!.newContext({
        viewport: { width: viewport.width, height: viewport.height }, isMobile: viewport.phone, hasTouch: viewport.phone, serviceWorkers: "block", reducedMotion: "reduce"
      });
      const at = cookie.indexOf("=");
      const now = Date.now();

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
      // The seat runs the job, opened by the job's run.
      await context.route(/\/api\/agent-runs$/, (route) =>
        route.fulfill({
          json: {
            readAt: now,
            runs: [
              {
                role: ROLE_LOG.role, agent: ROLE_LOG.seat, place: ROLE_LOG.checkout, path: `/srv/checkouts/${ROLE_LOG.checkout}`, source: "Job", provider: null,
                model: null, since: now - 600_000, title: "Running item", itemId: ROLE_LOG.item, job: ROLE_LOG.job, log: ROLE_LOG.run, session: null,
                stop: { kind: "item", id: String(ROLE_LOG.item) }
              }
            ],
            reservations: []
          }
        })
      );

      try {
        const page = await context.newPage();
        const reads: { log: "job" | "seat"; query: URLSearchParams }[] = [];

        page.on("request", (request) => {
          const path = new URL(request.url()).pathname;

          if (jobLog(path)) reads.push({ log: "job", query: new URL(request.url()).searchParams });
          else if (seatLog(path)) reads.push({ log: "seat", query: new URL(request.url()).searchParams });
        });

        await page.goto(`${origin}/organization?company=platform&tab=supervisors`, { waitUntil: "load" });

        const cell = page.locator("[data-role-agents-table] tbody tr").filter({ hasText: ROLE_LOG.seat }).locator('[data-agent-state="working"]');

        await cell.waitFor({ timeout: 15_000 });
        await cell.click();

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
      const context = await browser!.newContext({
        viewport: { width: viewport.width, height: viewport.height }, isMobile: viewport.phone, hasTouch: viewport.phone, serviceWorkers: "block", reducedMotion: "reduce"
      });
      const at = cookie.indexOf("=");
      const now = Date.now();

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
      await context.route(/\/api\/agent-runs$/, (route) =>
        route.fulfill({
          json: {
            readAt: now,
            runs: [
              {
                role: ROLE_LOG.role, agent: ROLE_LOG.seat, place: ROLE_LOG.checkout, path: `/srv/checkouts/${ROLE_LOG.checkout}`, source: "Job", provider: null,
                model: null, since: now - 600_000, title: "Running item", itemId: ROLE_LOG.item, job: ROLE_LOG.job, log: ROLE_LOG.run, session: null,
                stop: { kind: "item", id: String(ROLE_LOG.item) }
              }
            ],
            reservations: []
          }
        })
      );

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/organization?company=platform&tab=supervisors`, { waitUntil: "load" });

        const cell = page.locator("[data-role-agents-table] tbody tr").filter({ hasText: ROLE_LOG.seat }).locator('[data-agent-state="working"]');

        await cell.waitFor({ timeout: 15_000 });
        await cell.click();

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
