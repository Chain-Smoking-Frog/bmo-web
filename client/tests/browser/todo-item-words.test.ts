import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { withPlace } from "../support/item-place";

import type { Locator } from "playwright-core";
import type { Browser, BrowserContext, Page } from "playwright-core";
import type { TodoBoard, TodoItem, TodoReport, TodoTalk } from "../../apps/web/shared/types";

// An item says three things of itself, and the dialog opens on them in that order: the conversation it was asked
// in, each line with who wrote it and when, its background and its goal. Under them stands its plan, cut into bundles
// where the examinations cut it, each step with the one repository its work changes and the next place the change
// is looked at whole marked on the step it falls at. A row raised before the three were fields carries its
// instruction alone and is drawn exactly as it was written, and a row with no plan says it has none rather than
// standing an empty box (docs/web.md, the TODO panel's section). All of it is read at a desktop width and at a
// phone's, in light and dark.
//
// Nothing is pressed to reach them: the tabs stand in the order the work goes through, its last step first
// (docs/web.md, the TODO modal's section) — the progress, the instruction, then the request's own words — and the
// item opens on the row's first tab. An item that has ended opens on its result, which stands in front of them all.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up, and
// serves the board and the items' work orders through the page's own routes.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "todo-words", password: "fixture-password-4419" };
// A desktop, and a Galaxy S25 held upright.
const WIDTHS = [{ width: 1280, height: 800, phone: false }, { width: 360, height: 780, phone: true }];
const SCHEMES = ["light", "dark"] as const;

const WITH_WORDS = 1;
const LEGACY = 2;
const NO_ORDER = 3;
const ENDED = 4;
const TALKED = 5;
const WITH_REPORT = 6;

// The words the item was asked in, and the two texts written from them.
const SPOKEN = [
  { who: "owner", at: 1_790_000_000, text: "show the three first, the plan under them" },
  { who: "agent-a", at: 1_790_000_060, text: "the bundles and the next place fall out of the steps" }
];
const GOAL = "the console opens on what the item says of itself";
const BACKGROUND = "the row carried one long text nobody could correct";
// A repository named long enough that its words and the step's own cannot share a line at a phone's width, and
// still share one at a desktop's.

// An instruction written in parts before an item's own words were three, in the shape bmo-job wrote them in.
const FENCE = "```";
const LEGACY_INSTRUCTION = [
  "The conversation, word for word:",
  "",
  `Instruction as said (2026-09-23T00:00:00Z):\n${FENCE}text\nsay the three apart\n${FENCE}`,
  "",
  `What the work is (2026-09-23T00:01:00Z):\n${FENCE}text\nthe dialog shows each of the item's own words\n${FENCE}`
].join("\n\n");

// How a row that has ended was told: bmo-job keeps each report's kind, its words, who wrote them and when.
const CLOSING: TodoReport = { id: 41, kind: "final", body: "the three texts stand, and the plan reads under them", actor: "worker-a", at: 1_790_000_900 };
const LISTED_REPORT: TodoReport = { id: 61, kind: "final", body: "the closing report read from the item's own read", actor: "worker-a", at: 1_790_000_900 };
// A talk about an ended item, its last message said after the closing report.
const TALK: TodoTalk = {
  messages: [{ id: 51, todoId: TALKED, speaker: "owner", text: "talk-after-the-report", saidAt: 1_790_001_000 }],
  answering: false,
  failure: null
};

function item(id: number, over: Partial<TodoItem>): TodoItem {
  return withPlace({
    id, title: `item-title-${id}`,
    instruction: id === LEGACY ? LEGACY_INSTRUCTION : "",
    goal: id === LEGACY ? null : GOAL,
    background: id === LEGACY ? null : BACKGROUND,
    conversation: id === WITH_WORDS ? SPOKEN : [],
    requester: "tester", requesterId: null, chatId: null, approved: true, awaitingApproval: false, recommended: false,
    done: false, worker: "worker-a", priority: 1, position: id, status: "open",
    model: null, agent: null, ranOn: null, note: null, reports: [], unfinished: null, rejections: 0,
    unfinishedResolvedAt: null, unfinishedResolution: null, heldAt: null, heldReason: null, dropReason: null, heldKind: null,
    noticesOff: null, mergedInto: null, mergedAt: null, mergedIntoTitle: null, mergedFrom: [], attempts: 1,
    stopped: null, holding: null, waiting: null, deployWaits: false,
    orderActive: false, seconds: null, spans: [], createdAt: 1_790_000_000, doneAt: null,
    ...over
  });
}

// A list row as the server now carries it: the fields the list draws, with the long texts and report bodies left to
// the item's own read.
function listed(full: TodoItem): TodoItem {
  return {
    ...full,
    instruction: "",
    goal: null,
    background: null,
    conversation: [],
    reports: full.reports.map((report) => ({ ...report, body: "" }))
  };
}

let browser: Browser | null = null;
let cookie = "";

beforeAll(async () => {
  if (!origin || !touchReady()) {
    return;
  }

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

async function open(viewport: (typeof WIDTHS)[number], scheme: (typeof SCHEMES)[number]): Promise<BrowserContext> {
  const context = await browser!.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    isMobile: viewport.phone,
    hasTouch: viewport.phone,
    colorScheme: scheme,
    serviceWorkers: "block",
    reducedMotion: "reduce"
  });
  const at = cookie.indexOf("=");

  await context.addCookies([
    { name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! },
    { name: "nuxt-color-mode", value: scheme, url: origin! }
  ]);
  await context.route(/\/api\/todos(\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return await route.continue();

    const board = (await (await route.fetch()).json()) as TodoBoard;

    await route.fulfill({
      json: {
        ...board,
        queue: [listed(item(WITH_WORDS, {})), listed(item(LEGACY, {})), listed(item(NO_ORDER, {}))],
        done: [listed(item(WITH_REPORT, { done: true, status: "done", conversation: SPOKEN, reports: [LISTED_REPORT] }))],
        doneTotal: 1,
        standing: { ...board.standing, queue: 3 }
      }
    });
  });
  // Each listed item answers its whole self when its window opens, its words and reports included.
  await context.route(new RegExp(`/api/todos/${WITH_WORDS}$`), (route) => route.fulfill({ json: item(WITH_WORDS, {}) }));
  await context.route(new RegExp(`/api/todos/${LEGACY}$`), (route) => route.fulfill({ json: item(LEGACY, {}) }));
  await context.route(new RegExp(`/api/todos/${NO_ORDER}$`), (route) => route.fulfill({ json: item(NO_ORDER, {}) }));
  await context.route(new RegExp(`/api/todos/${WITH_REPORT}$`), (route) =>
    route.fulfill({ json: item(WITH_REPORT, { done: true, status: "done", conversation: SPOKEN, reports: [LISTED_REPORT] }) })
  );
  await context.route(new RegExp(`/api/todos/${WITH_REPORT}/reports$`), (route) => route.fulfill({ json: [LISTED_REPORT] }));
  // The ended row is one the board's page does not carry, so its link reads it on its own, as a notification's does.
  await context.route(new RegExp(`/api/todos/${ENDED}$`), (route) => route.fulfill({ json: item(ENDED, { done: true, status: "done", reports: [CLOSING] }) }));
  // The ended row answers the reports the dialog reads when it opens, as bmo-job answers them.
  await context.route(new RegExp(`/api/todos/${ENDED}/reports$`), (route) => route.fulfill({ json: [CLOSING] }));
  // An ended row talked about after it ended, read on its own the same way, its talk answered as the dialog reads it.
  await context.route(new RegExp(`/api/todos/${TALKED}$`), (route) => route.fulfill({ json: item(TALKED, { done: true, status: "done", reports: [CLOSING] }) }));
  await context.route(new RegExp(`/api/todos/${TALKED}/reports$`), (route) => route.fulfill({ json: [CLOSING] }));
  await context.route(new RegExp(`/api/todos/${TALKED}/talk$`), (route) => route.fulfill({ json: TALK }));

  return context;
}

// The dialog, opened on the item's address and on nothing pressed. The tabs stand in the order the work goes
// through, its last step first (docs/web.md, the TODO modal's section), and the item opens on the row's first of
// them — its result where it carries one, its progress otherwise — the tab named. A case reading another tab
// presses to it itself.
async function visit(page: Page, id: number, opensOn: string): Promise<Locator> {
  await page.goto(`${origin}/?todo=${id}`, { waitUntil: "load" });
  await page.getByText(`item-title-${id}`).filter({ visible: true }).first().waitFor({ state: "visible", timeout: 30_000 });

  const sheet = page.locator('[role="dialog"][data-state="open"]').filter({ hasText: `item-title-${id}` }).last();

  await sheet.getByRole("tab", { name: opensOn, exact: true, selected: true }).first().waitFor({ state: "visible", timeout: 30_000 });
  expect(await sheet.getByRole("tab", { selected: true }).first().innerText()).toContain(opensOn);

  return sheet;
}

// The request's own words, pressed to from the tab the dialog opened on.
async function pressWords(sheet: Locator): Promise<void> {
  await sheet.getByRole("tab", { name: wording("todo.label.request_text"), exact: true }).first().click();
  await sheet.getByRole("tab", { name: wording("todo.label.request_text"), exact: true, selected: true }).first().waitFor({ state: "visible", timeout: 30_000 });
}

describe.skipIf(!origin || !touchReady())("an item's three texts, then its plan", () => {
  for (const viewport of WIDTHS) {
    for (const scheme of SCHEMES) {
      test(`stands the conversation, the background and the goal at ${viewport.width}px in ${scheme}`, async () => {
        const context = await open(viewport, scheme);

        try {
          const page = await context.newPage();
          const sheet = await visit(page, WITH_WORDS, wording("todo.label.progress"));
          await pressWords(sheet);
          const cells = sheet.locator("[data-item-text]");

          await cells.first().waitFor({ state: "visible", timeout: 30_000 });
          // The three texts first, each in a cell of its own, in the order an item is read in.
          expect(await cells.count()).toBe(3);
          expect(await cells.evaluateAll((boxes) => boxes.map((box) => box.getAttribute("data-item-text-kind")))).toEqual(["conversation", "background", "goal"]);
          expect(
            await cells.evaluateAll((boxes) => boxes.map((box, at) => (at === 0 ? true : box.getBoundingClientRect().top > boxes[at - 1]!.getBoundingClientRect().bottom - 0.5)))
          ).toEqual([true, true, true]);

          // Each line of the conversation carries who wrote it and when, and the two texts say what they say.
          const conversation = await cells.nth(0).innerText();

          expect(conversation).toContain(wording("todo.title.conversation"));

          for (const word of SPOKEN) {
            expect(conversation).toContain(word.who);
            expect(conversation).toContain(word.text);
          }

          // Each line carries the moment it was written, in the console's shown date and clock, and the two
          // stand in the order they were said. The stamp's own shape is the console's, read here as written.
          const stamps = conversation.match(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/g) ?? [];

          expect(stamps).toHaveLength(SPOKEN.length);
          expect(stamps[0]! < stamps[1]!).toBe(true);

          expect(await cells.nth(1).innerText()).toContain(wording("todo.label.background"));
          expect(await cells.nth(1).innerText()).toContain(BACKGROUND);
          expect(await cells.nth(2).innerText()).toContain(wording("todo.label.goal"));
          expect(await cells.nth(2).innerText()).toContain(GOAL);
        } finally {
          await context.close();
        }
      }, 120_000);
    }
  }

  for (const viewport of WIDTHS) {
    test(`leaves a row older than the three texts standing as its instruction was written, and a row with no work order standing its words, at ${viewport.width}px`, async () => {
      const context = await open(viewport, "light");

      try {
        const page = await context.newPage();

        // A row with no goal carries one text: its brief's own parts stand in their cells, named as the brief
        // named them, and the cells of the three stand nowhere.
        const older = await visit(page, LEGACY, wording("todo.label.progress"));
        await pressWords(older);
        await older.getByText("say the three apart").first().waitFor({ state: "visible", timeout: 30_000 });

        expect(await older.locator("[data-item-text]").count()).toBe(0);
        expect(await older.innerText()).toContain(wording("todo.title.conversation"));
        expect(await older.innerText()).toContain("say the three apart");
        expect(await older.innerText()).toContain(wording("todo.label.part_what"));

        // A row with no work order stands its own words all the same.
        const bare = await visit(page, NO_ORDER, wording("todo.label.progress"));
        await pressWords(bare);

        await bare.locator("[data-item-text]").first().waitFor({ state: "visible", timeout: 30_000 });
        expect(await bare.locator("[data-item-text]").count()).toBe(2);
        expect(await bare.locator("[data-item-text]").nth(1).innerText()).toContain(GOAL);
      } finally {
        await context.close();
      }
    }, 120_000);
  }

  for (const viewport of WIDTHS) {
    test(`an item opened from a list row whose texts and report bodies are empty reads them whole, at ${viewport.width}px`, async () => {
      const context = await open(viewport, "light");

      try {
        const page = await context.newPage();
        const sheet = await visit(page, WITH_REPORT, wording("todo.label.result"));

        // The report comes from the dialog's own reports read, never from the list row's empty body.
        await sheet.locator("[data-report]").first().waitFor({ state: "visible", timeout: 30_000 });
        expect(await sheet.locator("[data-report]").first().innerText()).toContain(LISTED_REPORT.body);

        // The request's own words come from the dialog's own read of the item, never from the list row.
        await pressWords(sheet);
        const cells = sheet.locator("[data-item-text]");

        await cells.first().waitFor({ state: "visible", timeout: 30_000 });
        expect(await cells.count()).toBe(3);
        expect(await cells.nth(0).innerText()).toContain(SPOKEN[0]!.text);
        expect(await cells.nth(1).innerText()).toContain(BACKGROUND);
        expect(await cells.nth(2).innerText()).toContain(GOAL);
      } finally {
        await context.close();
      }
    }, 120_000);
  }

  for (const viewport of WIDTHS) {
    for (const scheme of SCHEMES) {
      // An item that has ended is opened on how it ended: the result its report brings in stands first, before the
      // progress, the instruction and the request's own words (docs/web.md, the TODO modal's section).
      test(`opens an ended item on its result, its own words and its progress standing behind, at ${viewport.width}px in ${scheme}`, async () => {
        const context = await open(viewport, scheme);

        try {
          const page = await context.newPage();
          const sheet = await visit(page, ENDED, wording("todo.label.result"));

          // The whole row's order: the result its report brings in first, then the work read backwards — its
          // progress, the instruction and the words the item was asked in — the talk and what he does to it.
          expect(await sheet.getByRole("tab").evaluateAll((all) => all.map((one) => one.textContent?.trim()))).toEqual([
            wording("todo.label.result"),
            wording("todo.label.progress"),
            wording("todo.label.field_instruction"),
            wording("todo.label.request_text"),
            wording("todo.label.discussion"),
            wording("todo.label.control")
          ]);

          // Where it opened stands how it ended, every report whole.
          await sheet.locator("[data-report]").first().waitFor({ state: "visible", timeout: 30_000 });
          expect(await sheet.locator("[data-report]").count()).toBe(1);
          expect(await sheet.locator("[data-report]").innerText()).toContain(CLOSING.body);

          // Behind it, pressed: its own words — its background and its goal, this row having left no conversation —
          // and no report shows itself there.
          await sheet.getByRole("tab", { name: wording("todo.label.request_text"), exact: true }).first().click();
          const cells = sheet.locator("[data-item-text]");

          await cells.first().waitFor({ state: "visible", timeout: 30_000 });
          expect(await cells.count()).toBe(2);
          expect(await cells.nth(1).innerText()).toContain(GOAL);
          expect(await sheet.locator("[data-report]").count()).toBe(0);

          // And the progress, where the stages and the job record stand.
          await sheet.getByRole("tab", { name: wording("todo.label.progress"), exact: true }).first().click();
          expect(await sheet.getByRole("region", { name: wording("todo.label.progress") }).count()).toBe(1);

          // Nothing of the row or of its reading runs off the screen sideways at either width.
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
          expect(await sheet.getByRole("tab", { name: wording("todo.label.request_text"), exact: true }).first().isVisible()).toBe(true);

          if (viewport.phone) {
            // At a phone's width six tab names still stand in one row's height, held to the top of the sheet, so the
            // reading keeps its body rather than a toolbar grown into a block.
            const row = await sheet.locator("[data-item-tabs]").evaluate((one) => ({ height: one.getBoundingClientRect().height, place: getComputedStyle(one).position }));

            expect(row.place).toBe("sticky");
            expect(Math.abs(row.height - 40)).toBeLessThanOrEqual(0.5);
          }
        } finally {
          await context.close();
        }
      }, 120_000);
    }
  }
  for (const viewport of WIDTHS) {
    // The talk is read after the item opens, and its last message is newer than the closing report. Nothing moves the
    // row: the tabs stand in the order the work goes through however new a tab's record is, and the item keeps
    // standing on its result (docs/web.md, the TODO modal's section).
    test(`a finished item opens on its result however newer its talk, at ${viewport.width}px`, async () => {
      const context = await open(viewport, "light");

      try {
        const page = await context.newPage();
        const sheet = await visit(page, TALKED, wording("todo.label.result"));

        // The talk's read has landed once its message stands in the right column, or once the phone's row holds it.
        if (viewport.phone) {
          await sheet.getByRole("tab").filter({ hasText: wording("todo.label.discussion") }).first().waitFor({ timeout: 30_000 });
        } else {
          await sheet.getByText("talk-after-the-report").first().waitFor({ state: "visible", timeout: 30_000 });
        }
        const names = await sheet.getByRole("tab").evaluateAll((all) => all.map((one) => one.textContent?.trim()));
        const chosen = await sheet.getByRole("tab", { selected: true }).evaluateAll((all) => all.map((one) => one.textContent?.trim()));

        // The result leads, the work read backwards behind it, and the talk's newer record moves nothing.
        if (viewport.phone) {
          expect(names).toEqual([
            wording("todo.label.result"),
            wording("todo.label.progress"),
            wording("todo.label.field_instruction"),
            wording("todo.label.request_text"),
            wording("todo.label.discussion"),
            wording("todo.label.control")
          ]);
          expect(chosen).toEqual([wording("todo.label.result")]);
        } else {
          expect(names).toEqual([
            wording("todo.label.result"),
            wording("todo.label.progress"),
            wording("todo.label.field_instruction"),
            wording("todo.label.request_text"),
            wording("todo.label.discussion"),
            wording("todo.label.control")
          ]);
          expect(chosen).toEqual([wording("todo.label.result"), wording("todo.label.discussion")]);
        }
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
