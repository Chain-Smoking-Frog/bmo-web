import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { ASKED_RUN } from "../support/asked-run";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, Locator, Page } from "playwright-core";
import type { JobWait } from "../../apps/web/shared/types";

// The reader's own agents table on their own node's agents tab (docs/web.md, 「What each agent is doing now」 and
// 「Settings」, the own-agents section), at a desk's width and a phone's: each agent's row says what it is doing now — a
// supervisor its turns as the console's stream tells them, a role agent the run let in on it — and a press of a working
// cell opens its log; the table fits its panel with nothing running off the side, what does not fit left out; and its
// head stays stuck at the top of the page as the page scrolls. It drives the console tests/support/browser-console.ts
// stands up, the runs and the stream's picture answered by the test; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "own-agents", password: "fixture-password-4114" };
const RUN_TITLE = "Read the notes";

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

// How far each of the table's own parts runs past the box it stands in, and past the screen.
async function overrun(page: Page, list: Locator): Promise<{ box: number; bar: number; screen: number; heads: number }> {
  return await list.evaluate((section) => {
    const box = section.querySelector<HTMLElement>("[data-settings-table]")!;
    const bar = section.firstElementChild as HTMLElement;
    const right = box.getBoundingClientRect().right;
    const heads = [...box.querySelectorAll<HTMLElement>("thead th")].filter((one) => one.getClientRects().length > 0).map((one) => one.getBoundingClientRect().right - right);

    return {
      box: box.scrollWidth - box.clientWidth,
      bar: bar.scrollWidth - bar.clientWidth,
      screen: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      heads: Math.max(...heads)
    };
  });
}

describe.skipIf(!origin || !touchReady())("the reader's own agents table", () => {
  for (const [width, height, phone] of [[1280, 600, false], [360, 640, true]] as const) {
    test(`says what each agent is doing, fits its panel and keeps its head in view, ${width}px wide`, async () => {
      const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, locale: "ko-KR", serviceWorkers: "block", reducedMotion: "reduce" });
      const at = cookie.indexOf("=");
      const rooms = (await (await fetch(`${origin}/api/rooms`, { headers: { cookie } })).json()) as { chatId: number; title: string }[];
      const now = Math.floor(Date.now() / 1000);
      // The seeker seat the reader is given, named once its row stands; until then no run is let in on it.
      let seat: string | null = null;
      // What the run's job waits for, none until the cell has been read at work.
      let waiting: JobWait | null = null;

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
      // The reader's seeker seat at work on a run its asker named, opening the role's log where the run began.
      await context.route(/\/api\/agent-runs$/, (route) =>
        route.fulfill({
          json: {
            readAt: Date.now(),
            runs:
              seat === null
                ? []
                : [{ role: ASKED_RUN.role, agent: seat, place: "scratch", path: "/srv/scratch", source: wording("live.label.slot_source_ask"), provider: null, model: null, since: ASKED_RUN.since, title: RUN_TITLE, itemId: null, job: null, waiting, log: ASKED_RUN.run, session: null, stop: null }],
            reservations: []
          }
        })
      );
      // The default answerer answering in the first room, a round naming no speaker being its own.
      const live = { at: now, compacting: [], rounds: [{ chatId: rooms[0]!.chatId, since: now - 75, messages: 1, instructions: 0, speaker: null }] };

      await context.route(/\/api\/events(\?.*)?$/, (route) =>
        route.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: `retry: 60000\nevent: live\ndata: ${JSON.stringify(live)}\n\n` })
      );

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/organization?company=me&tab=agents`, { waitUntil: "load" });

        const list = page.locator("[data-own-agents-list]");
        const seeker = list.locator("tr:has([data-own-agent^='seeker-u'])").first();

        await seeker.waitFor({ timeout: 30_000 });
        seat = await seeker.locator("[data-own-agent]").getAttribute("data-own-agent");

        // The supervisor reads its turn and the room it answers in; the role agent the run let in on it.
        const answering = list.locator("tr:has([data-own-supervisor='agent-a']) [data-agent-state='working']");
        const working = seeker.locator("[data-agent-state='working']");

        await answering.waitFor({ timeout: 15_000 });
        expect(await answering.innerText()).toContain(wording("live.label.answering", { rooms: rooms[0]!.title }));
        await working.waitFor({ timeout: 15_000 });
        expect(await working.innerText()).toContain(RUN_TITLE);

        // The table fits its panel: nothing scrolls sideways in its box, no head runs past it, the bar over it holds
        // its presses, and the screen does not scroll sideways.
        await page.waitForFunction(() => document.querySelector("[data-own-agents-list] [data-settings-table][data-laid-out]") !== null, undefined, { timeout: 10_000 });
        expect(await overrun(page, list)).toEqual(expect.objectContaining({ box: 0, bar: 0, screen: 0 }));
        expect((await overrun(page, list)).heads).toBeLessThanOrEqual(0.5);

        // Scrolled past the table's top, the head stands at the top of the page's scroller, the rows passing under it.
        const stuck = await page.evaluate(() => {
          const body = document.querySelector<HTMLElement>("[data-organization-body]")!;
          const head = document.querySelector<HTMLElement>("[data-own-agents-list] thead")!;
          const table = head.closest("table")!;

          body.scrollTop += table.getBoundingClientRect().top - body.getBoundingClientRect().top + 60;

          return { head: head.getBoundingClientRect().top, top: body.getBoundingClientRect().top, table: table.getBoundingClientRect().top };
        });

        expect(stuck.table).toBeLessThan(stuck.top);
        expect(Math.abs(stuck.head - stuck.top)).toBeLessThanOrEqual(1);

        // A press of the working cell opens the role's log where the run began.
        await working.scrollIntoViewIfNeeded();
        if (phone) await working.tap();
        else await working.click();

        const dialog = page.getByRole("dialog").filter({ has: page.locator("[data-log-head]") });

        await dialog.waitFor({ timeout: 15_000 });
        await dialog.getByText(ASKED_RUN.header).first().waitFor({ timeout: 15_000 });
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "detached", timeout: 15_000 });

        // Waiting on a command as long as a script, the cell says it in three lines of its own width.
        const command = "echo building the release archive ".repeat(60);
        const since = Date.now() - 60_000;

        waiting = { for: "command", since, resting: true, seat: null, checkout: null, service: null, question: null, parked: null, check: null, orderer: null, owes: null, waits: [{ id: "run-a", kind: "shell", description: null, command, since, lastWroteAt: null, passed: null, failed: null }] };
        await page.reload({ waitUntil: "load" });

        const wait = seeker.locator("[data-agent-wait]");

        await wait.waitFor({ timeout: 30_000 });

        const drawn = await wait.evaluate((one) => ({ lines: one.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(one).lineHeight), cut: one.scrollHeight > one.clientHeight, across: one.scrollWidth - one.clientWidth }));

        expect(drawn.lines).toBeGreaterThan(2.5);
        expect(drawn.lines).toBeLessThanOrEqual(3.1);
        expect(drawn.cut).toBe(true);
        expect(drawn.across).toBeLessThanOrEqual(1);
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
