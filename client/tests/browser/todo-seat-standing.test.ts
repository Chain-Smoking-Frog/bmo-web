import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";
import { withPlace } from "../support/item-place";

import type { Browser, BrowserContext, Locator, Page } from "playwright-core";
import type { TodoBoard, TodoItem } from "../../apps/web/shared/types";

// Where the queue's order and each seat's standing are read (docs/web.md, the TODO panel's section and
// 「Agent management screen」, and the agency's `docs/api.md`, 「queue」). The overall tab of the panel stands its
// sections in their own order, what is set aside under the queue, and every waiting row says for itself why it does
// not start, in the console's own fixed phrase for the agency's reason code — `standing_server` for a server holding
// every run its model serves, `standing_machine_room` for the machine having no room for a launch,
// `standing_agents_resting` for every seat that could take it standing at rest — and never in the agency's own
// sentence. Agent management stands each seat's place and its own rest switch. Each is
// read as the browser draws it, on a desktop and on a phone: the words shown whole, nothing cut off, and no page
// scrolling sideways.
// It drives the console tests/support/browser-console.ts stands up, serving its board and the queue's standing
// through the page's own routes; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "todo-seat-standing", password: "fixture-password-3971" };
const WAITING = 3971;
const ROOMLESS = 3972;
const SET_ASIDE = 3973;
const RESTING = 3974;
const UNWORKED = 3975;
const NOW = Math.floor(Date.now() / 1000);
const WIDTHS = [
  { width: 1280, height: 900, phone: false },
  { width: 360, height: 780, phone: true }
] as const;
// What a box's edge may stand off a whole pixel where the layout lands between two.
const SUBPIXEL = 0.5;

// Why each row does not start, as the agency's queue standing kept it. Only the code reaches the screen: its
// sentence carries figures in the agency's own English and is never shown.
const STANDING = {
  readAt: NOW * 1_000,
  items: {
    [WAITING]: { code: "server-concurrency", source: "system", since: NOW - 60 },
    [ROOMLESS]: { code: "machine-room-held", source: "system", since: NOW - 60 },
    [RESTING]: { code: "agents_resting", source: "system", since: NOW - 60 },
    [UNWORKED]: { code: "take-failed", source: "system", since: NOW - 60 }
  },
  agents: {}
};

function row(id: number, over: Partial<TodoItem> = {}): TodoItem {
  return withPlace({
    id,
    title: `item-title-${id}`,
    instruction: "Do the thing.",
    goal: null,
    background: null,
    conversation: [],
    requester: "requester-a",
    requesterId: null,
    chatId: null,
    approved: true,
    awaitingApproval: false,
    recommended: false,
    done: false,
    running: false,
    liveState: null,
    worker: null,
    priority: id - WAITING + 1,
    position: id - WAITING,
    status: "open",
    model: null,
    agent: null,
    ranOn: null,
    note: null,
    reports: [],
    unfinished: null,
    rejections: 0,
    dropReason: null,
    unfinishedResolvedAt: null,
    unfinishedResolution: null,
    heldAt: null,
    heldReason: null,
    heldKind: null,
    noticesOff: null,
    mergedInto: null,
    mergedAt: null,
    mergedIntoTitle: null,
    mergedFrom: [],
    attempts: 0,
    progress: null,
    stopped: null,
    holding: null,
    waiting: null,
    deployWaits: false,
    closing: null,
    deployHeld: false,
    holdPending: false,
    orderActive: false,
    seconds: null,
    spans: [],
    createdAt: NOW - 4_000,
    doneAt: null,
    ...over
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

// A console whose board holds four waiting rows and one set aside, and whose queue standing answers their reasons.
async function boardStood(viewport: (typeof WIDTHS)[number]): Promise<{ context: BrowserContext; page: Page }> {
  const context = await stood(viewport);

  await context.route(/\/api\/todos(\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return await route.continue();

    const board = (await (await route.fetch()).json()) as TodoBoard;

    await route.fulfill({
      json: {
        ...board,
        queue: [row(WAITING), row(ROOMLESS), row(RESTING), row(UNWORKED)],
        held: [row(SET_ASIDE, { heldAt: NOW - 300, heldReason: "its repository is mid-release", heldKind: null })]
      }
    });
  });
  await context.route(/\/api\/todos\/\d+($|\?)/, (route) => route.fulfill({ json: row(WAITING) }));
  await context.route(/\/api\/queue-standing(\?|$)/, (route) => route.fulfill({ json: STANDING }));

  const page = await context.newPage();

  await page.goto(`${origin}/`, { waitUntil: "domcontentloaded" });

  // The panel stands open beside the page on a desktop and behind the drawer's button on a phone, and the list is
  // looked for once the app has stood: a loaded machine's development server takes its time over the hydration.
  await page.waitForFunction(() => {
    const root: (Element & { __vue_app__?: { $nuxt?: { isHydrating?: boolean } } }) | null = document.querySelector("#__nuxt");

    return root?.__vue_app__?.$nuxt?.isHydrating === false;
  }, undefined, { timeout: 60_000 });

  const waiting = page.locator(`[data-todo-id="${WAITING}"]:visible`).first();
  const opener = page.getByRole("button", { name: wording("todo.action.open_todo") });

  await waiting.or(opener).first().waitFor({ timeout: 30_000 });

  if (!(await waiting.isVisible())) {
    await opener.click();
    await waiting.waitFor({ timeout: 10_000 });
  }

  // A fold still running moves what stands under it, so the rows are measured once nothing is moving.
  await page.waitForFunction(
    () => document.getAnimations().every((one) => one.playState !== "running" || one.effect?.getComputedTiming().endTime === Infinity),
    null,
    { timeout: 10_000 }
  );

  return { context, page };
}

async function stood(viewport: (typeof WIDTHS)[number]): Promise<BrowserContext> {
  const context = await browser!.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    isMobile: viewport.phone,
    hasTouch: viewport.phone,
    serviceWorkers: "block"
  });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

  return context;
}

// Where a thing of the panel stands, in the page's own pixels.
async function top(of: Locator): Promise<number> {
  const box = await of.boundingBox();

  expect(box).not.toBeNull();
  return box!.y;
}

// How far a line stands outside the box it was given, and whether it is drawn at all.
async function clip(of: Locator): Promise<{ clip: number; height: number }> {
  return await of.evaluate((node) => ({
    clip: (node as HTMLElement).scrollWidth - (node as HTMLElement).clientWidth,
    height: (node as HTMLElement).getBoundingClientRect().height
  }));
}

// A page that does not scroll sideways, which is what a word cut off at a phone's edge begins as.
async function sideways(page: Page): Promise<{ scroll: number; view: number }> {
  return await page.evaluate(() => ({
    scroll: (document.scrollingElement as HTMLElement | null)?.scrollWidth ?? 0,
    view: window.innerWidth
  }));
}

describe("the queue's standing on the overall tab", () => {
  for (const viewport of WIDTHS) {
    test(`stands what is set aside under the queue and says why each row waits, at ${viewport.width}px`, async () => {
      if (!origin || !touchReady()) return;

      const { context, page } = await boardStood(viewport);

      try {
        // The section titles are the panel's own paragraphs: a tab or a chip wearing the same word is no heading.
        const queue = page.locator(`p:text-is("${wording("todo.title.section_queue")}")`).filter({ visible: true }).first();
        const held = page.locator(`p:text-is("${wording("todo.title.section_held")}")`).filter({ visible: true }).first();
        const lines = page.locator("[data-item-standing]:visible");

        // The sections keep their own order: the queue, then what is set aside, each row under the heading that
        // owns it.
        expect(await queue.isVisible()).toBe(true);
        expect(await held.isVisible()).toBe(true);
        expect(await top(held)).toBeGreaterThan(await top(queue));
        expect(await top(page.locator(`[data-todo-id="${SET_ASIDE}"]:visible`).first())).toBeGreaterThan(await top(held));

        // Each waiting row says its own reason, in the console's fixed words and not the agency's sentence. A row
        // whose every seat that could take it is resting says the switch's own word, never the words for a seat at
        // work.
        expect(await lines.count()).toBe(4);
        const said = (await lines.allInnerTexts()).map((line) => line.trim());

        expect(said).toEqual(
          expect.arrayContaining([
            wording("todo.label.standing_server"),
            wording("todo.label.standing_machine_room"),
            wording("todo.label.standing_agents_resting"),
            wording("todo.label.standing_take_failed")
          ])
        );
        expect(said.some((line) => line.includes("concurrency") || line.includes("memory") || line.includes("agents_resting"))).toBe(false);

        // Nothing is cut: each reason line holds its words inside itself.
        for (const line of [lines.nth(0), lines.nth(1), lines.nth(2), lines.nth(3)]) {
          const cut = await clip(line);

          expect(cut.clip).toBeLessThanOrEqual(SUBPIXEL);
          expect(cut.height).toBeGreaterThan(0);
        }

        const across = await sideways(page);

        expect(across.scroll).toBeLessThanOrEqual(across.view + SUBPIXEL);
      } finally {
        await context.close();
      }
    }, 180_000);
  }
});

describe("a seat's place and its own rest on agent management", () => {
  for (const viewport of WIDTHS) {
    test(`stands each seat's place and a rest switch of its own, at ${viewport.width}px`, async () => {
      if (!origin || !touchReady()) return;

      const context = await stood(viewport);

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/organization?company=platform&tab=agents`, { waitUntil: "load" });

        const table = page.locator("[data-role-agents-table]");

        // The table's own skeleton stands placeholder rows too, so the wait is on a row the screen drew.
        await table.locator("[data-agent-shown]:visible").first().waitFor({ timeout: 60_000 });

        // The column of the seat's own rest, named by the owner's word, and the place under its name.
        const headers = (await table.locator("thead th").allInnerTexts()).map((line) => line.trim());

        expect(headers).toContain(wording("agents.label.column_rest"));

        const first = table.locator("tbody tr").first();
        const name = (await first.innerText()).split("\n")[0]!.trim();

        expect(await first.locator("[data-agent-place]").first().isVisible()).toBe(true);
        expect(await first.getByRole("switch", { name: wording("agents.aria.agent_rest_of", { name }) }).count()).toBe(1);

        // The place line is short by its own words: nothing of it is cut at either width.
        const cut = await clip(first.locator("[data-agent-place]").first());

        expect(cut.clip).toBeLessThanOrEqual(SUBPIXEL);
        expect(cut.height).toBeGreaterThan(0);

        const across = await sideways(page);

        expect(across.scroll).toBeLessThanOrEqual(across.view + SUBPIXEL);
        expect(name.length).toBeGreaterThan(0);
      } finally {
        await context.close();
      }
    }, 180_000);
  }

  // The seat's own reason, read off the standing the screen shares: the console's fixed phrase for the agency's
  // code, on the row of the seat the standing names and nowhere else, whole at either width.
  for (const viewport of WIDTHS) {
    test(`says on the seat why it is not asking, at ${viewport.width}px`, async () => {
      if (!origin || !touchReady()) return;

      const context = await stood(viewport);

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/organization?company=platform&tab=agents`, { waitUntil: "load" });

        const table = page.locator("[data-role-agents-table]");

        await table.locator("[data-agent-shown]:visible").first().waitFor({ timeout: 60_000 });

        // The standing names a seat by its key, which the row shows beside its label or in place of one.
        const first = table.locator("tbody tr").first();
        const keyed = first.locator("[data-agent-key]");
        const key =
          (await keyed.count()) > 0
            ? (await keyed.first().innerText()).trim()
            : (await first.locator("[data-agent-shown]").first().innerText()).split("\n")[0]!.trim();

        expect(key.length).toBeGreaterThan(0);

        await context.route(/\/api\/queue-standing(\?|$)/, (route) =>
          route.fulfill({
            json: {
              readAt: NOW * 1_000,
              items: {},
              agents: { [key]: { code: "server-concurrency", source: "system", since: NOW - 60 } }
            }
          })
        );
        await page.reload({ waitUntil: "load" });

        const seat = table.locator("tbody tr", { hasText: key }).first();
        const line = seat.locator("[data-agent-standing]").first();

        await line.waitFor({ timeout: 30_000 });
        expect((await line.innerText()).trim()).toBe(wording("todo.label.standing_server"));

        const cut = await clip(line);

        expect(cut.clip).toBeLessThanOrEqual(SUBPIXEL);
        expect(cut.height).toBeGreaterThan(0);

        if ((await table.locator("tbody tr").count()) > 1) {
          expect(await table.locator("tbody tr").nth(1).locator("[data-agent-standing]").count()).toBe(0);
        }

        const across = await sideways(page);

        expect(across.scroll).toBeLessThanOrEqual(across.view + SUBPIXEL);
      } finally {
        await context.close();
      }
    }, 180_000);
  }
});
