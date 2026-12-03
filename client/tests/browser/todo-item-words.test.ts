import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { withPlace } from "../support/item-place";

import type { Locator } from "playwright-core";
import type { Browser, BrowserContext, Page } from "playwright-core";
import type { TodoBoard, TodoItem, TodoReport, WorkOrderView, WorkTask } from "../../apps/web/shared/types";

// An item says three things of itself, and the dialog opens on them in that order: the conversation it was asked
// in, each line with who wrote it and when, its background and its goal. Under them stands its plan, cut into bundles
// where the examinations cut it, each step with the one repository its work changes and the next place the change
// is looked at whole marked on the step it falls at. A row raised before the three were fields carries its
// instruction alone and is drawn exactly as it was written, and a row with no plan says it has none rather than
// standing an empty box (docs/web.md, the TODO panel's section). All of it is read at a desktop width and at a
// phone's, in light and dark.
//
// Nothing is pressed to reach them: the item's own words are the row's first tab and every item opens there, an item
// that has ended among them, with its result and its progress standing a press behind.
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

// The words the item was asked in, and the two texts written from them.
const SPOKEN = [
  { who: "owner", at: 1_790_000_000, text: "show the three first, the plan under them" },
  { who: "agent-a", at: 1_790_000_060, text: "the bundles and the next place fall out of the steps" }
];
const GOAL = "the console opens on what the item says of itself";
const BACKGROUND = "the row carried one long text nobody could correct";
// A repository named long enough that its words and the step's own cannot share a line at a phone's width, and
// still share one at a desktop's.
const REPOSITORY = "bmo-web-console";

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

function item(id: number, over: Partial<TodoItem>): TodoItem {
  return withPlace({
    id, title: `item-title-${id}`,
    instruction: id === LEGACY ? LEGACY_INSTRUCTION : "",
    goal: id === LEGACY ? null : GOAL,
    background: id === LEGACY ? null : BACKGROUND,
    conversation: id === WITH_WORDS ? SPOKEN : [],
    requester: "tester", requesterId: null, chatId: null, approved: true, awaitingApproval: false, recommended: false,
    done: false, running: false, liveState: null, worker: "worker-a", priority: 1, position: id, status: "open",
    model: null, agent: null, ranOn: null, note: null, reports: [], unfinished: null, rejections: 0,
    unfinishedResolvedAt: null, unfinishedResolution: null, heldAt: null, heldReason: null, dropReason: null, heldKind: null,
    noticesOff: null, mergedInto: null, mergedAt: null, mergedIntoTitle: null, mergedFrom: [], attempts: 1, progress: null,
    stopped: null, holding: null, waiting: null, deployWaits: false, closing: null, deployHeld: false, holdPending: false,
    orderActive: false, seconds: null, spans: [], createdAt: 1_790_000_000, doneAt: null,
    ...over
  });
}

function step(id: string, state: WorkTask["state"], examined: boolean, repository: string | null, title: string): WorkTask {
  return {
    id, title, repository, examined, role: "worker", model: "", instruction: title, state, attempt: 1, unit: null, jobId: null,
    startedAt: null, result: null, artifact: null, error: null
  };
}

const DONE_TITLE = "mend what the dialog reads";
const STANDING_TITLE = "carry the three texts into the row";
const OTHER_TITLE = "let the plan say its repositories";
const EXAMINED_TITLE = "stand the bundles below the words";
const LAST_TITLE = "read it at a phone's width";

const DONE = step("1", "done", true, "bmo-web", DONE_TITLE);
const STANDING = step("2", "running", false, null, STANDING_TITLE);
const OTHER = step("3", "pending", false, "bmo-job", OTHER_TITLE);
const EXAMINED = step("4", "pending", true, REPOSITORY, EXAMINED_TITLE);
const LAST = step("5", "pending", false, null, LAST_TITLE);

// One examined step behind, three more of which the second-to-last is examined, and a last step the plan runs on
// without examining. The work stands in the second step, so the next place the work is examined whole is the
// fourth: the second bundle ends there and the third has no examination of its own.
const ORDER: WorkOrderView = {
  todoId: WITH_WORDS, intent: "the item's words, then its plan", instruction: GOAL, status: "active", phase: "implementation",
  stage: 1, stages: [], tasks: [DONE, STANDING, OTHER, EXAMINED, LAST], history: [], control: null, worker: "worker-a",
  cwd: "/srv/checkouts/worker-a", chatId: 0, model: "auto", error: null, updatedAt: 1_790_000_000, ended: {}
};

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

// `order` is what the item under way answers for its work order: the plan, nothing, or a read that failed.
async function open(viewport: (typeof WIDTHS)[number], scheme: (typeof SCHEMES)[number], order: WorkOrderView | null | "refused" = ORDER): Promise<BrowserContext> {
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
      json: { ...board, queue: [item(WITH_WORDS, {}), item(LEGACY, {}), item(NO_ORDER, {})], standing: { ...board.standing, queue: 3 } }
    });
  });
  // The ended row is one the board's page does not carry, so its link reads it on its own, as a notification's does.
  await context.route(new RegExp(`/api/todos/${ENDED}$`), (route) => route.fulfill({ json: item(ENDED, { done: true, status: "done", reports: [CLOSING] }) }));
  // The item under way has a plan; the older row, the unplanned one and the ended one have no work order at all.
  await context.route(/\/api\/todos\/\d+\/work-order$/, (route) => {
    if (!route.request().url().endsWith(`/${WITH_WORDS}/work-order`)) return route.fulfill({ json: null });
    if (order === "refused") return route.fulfill({ status: 500, json: { error: "the stand-in refused" } });

    return route.fulfill({ json: order });
  });
  // The ended row answers the reports the dialog reads when it opens, as bmo-job answers them.
  await context.route(new RegExp(`/api/todos/${ENDED}/reports$`), (route) => route.fulfill({ json: [CLOSING] }));

  return context;
}

// The dialog, opened on the item's address and on nothing pressed: an item opens on its own words, so its cells are
// read as they stand with no finger having asked for them. The row's first tab is its own words and it stands chosen
// before anything moves (docs/web.md, the TODO panel's section).
async function visit(page: Page, id: number): Promise<Locator> {
  await page.goto(`${origin}/?todo=${id}`, { waitUntil: "load" });
  await page.getByText(`item-title-${id}`).filter({ visible: true }).first().waitFor({ state: "visible", timeout: 30_000 });

  const sheet = page.locator('[role="dialog"][data-state="open"]').filter({ hasText: `item-title-${id}` }).last();

  await sheet.getByRole("tab", { name: wording("todo.label.request_text"), exact: true, selected: true }).first().waitFor({ state: "visible", timeout: 30_000 });
  expect(await sheet.getByRole("tab", { selected: true }).first().innerText()).toContain(wording("todo.label.request_text"));

  return sheet;
}

describe.skipIf(!origin || !touchReady())("an item's three texts, then its plan", () => {
  for (const viewport of WIDTHS) {
    for (const scheme of SCHEMES) {
      test(`stands the conversation, the background and the goal above the plan's bundles at ${viewport.width}px in ${scheme}`, async () => {
        const context = await open(viewport, scheme);

        try {
          const page = await context.newPage();
          const sheet = await visit(page, WITH_WORDS);
          const cells = sheet.locator("[data-item-text]");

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

          // Under them, the plan: a bundle per examination, its steps since the last examination, and the step that
          // ends it saying so.
          const plan = sheet.locator("[data-item-bundles]");
          const bundles = plan.locator("[data-item-bundle]");

          expect(await plan.innerText()).toContain(wording("todo.title.plan_bundles"));

          // The plan stands under the three cells in the one scroll, not beside them and not above.
          const lastCell = await cells.last().evaluate((one) => one.getBoundingClientRect().bottom);

          expect(await plan.evaluate((one) => one.getBoundingClientRect().top)).toBeGreaterThan(lastCell - 0.5);

          expect(await bundles.count()).toBe(3);
          expect(await bundles.nth(0).locator("[data-item-step]").count()).toBe(1);
          expect(await bundles.nth(1).locator("[data-item-step]").count()).toBe(3);
          expect(await bundles.nth(0).innerText()).toContain(wording("todo.label.bundle_examined"));
          expect(await bundles.nth(1).innerText()).toContain(wording("todo.label.bundle_examined"));
          expect(await bundles.nth(2).innerText()).toContain(wording("todo.label.bundle_unexamined"));

          // The steps stand in the plan's order, each with the repository it changes, and the next examination
          // place marks the one step it falls at and no other.
          const lines = bundles.nth(1).locator("[data-item-step]");

          expect(await lines.nth(0).innerText()).toContain(STANDING_TITLE);
          expect(await lines.nth(1).innerText()).toContain(wording("todo.label.bundle_repository", { name: "bmo-job" }));
          expect(await lines.nth(2).innerText()).toContain(EXAMINED_TITLE);

          const marked = plan.locator("[data-item-next-examination]");

          expect(await marked.count()).toBe(1);
          expect(await marked.innerText()).toBe(wording("todo.label.next_examination"));
          expect(await marked.evaluate((one) => (one.closest("[data-item-step]") as HTMLElement | null)?.innerText ?? "")).toContain(EXAMINED_TITLE);

          // Nothing runs off the screen sideways, and no step is drawn past what the screen holds.
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
          expect(
            await plan.locator("[data-item-step]").evaluateAll((steps) =>
              steps.every((one) => {
                const box = (one as HTMLElement).getBoundingClientRect();

                return box.left >= -0.5 && box.right <= document.documentElement.clientWidth + 0.5;
              })
            )
          ).toBe(true);
        } finally {
          await context.close();
        }
      }, 120_000);
    }
  }

  for (const viewport of WIDTHS) {
    test(`reads a step's repository beside its words at a desktop width and under them at a phone's, ${viewport.width}px`, async () => {
      const context = await open(viewport, "light");

      try {
        const page = await context.newPage();
        const sheet = await visit(page, WITH_WORDS);
        const line = await sheet.locator("[data-item-step]").filter({ hasText: EXAMINED_TITLE }).first().evaluate((one, named) => {
          const spans = [...(one as HTMLElement).querySelectorAll("span")];
          const words = spans.find((span) => span.textContent?.includes(named.title))!;
          const repository = spans.find((span) => span.textContent?.includes(named.repository))!;
          const wordBox = words.getBoundingClientRect();
          const repositoryBox = repository.getBoundingClientRect();

          return { sameLine: repositoryBox.top < wordBox.bottom - 0.5 && wordBox.top < repositoryBox.bottom - 0.5, inside: repositoryBox.right <= document.documentElement.clientWidth + 0.5 };
        }, { title: EXAMINED_TITLE, repository: REPOSITORY });

        expect(line).toEqual({ sameLine: !viewport.phone, inside: true });

        // The next examination place is reached by scrolling the tab, which is the one scroll.
        const marked = sheet.locator("[data-item-next-examination]");

        await marked.scrollIntoViewIfNeeded();
        expect(await marked.evaluate((one) => {
          const box = one.getBoundingClientRect();

          return box.top >= 0 && box.bottom <= window.innerHeight;
        })).toBe(true);
      } finally {
        await context.close();
      }
    }, 120_000);
  }

  for (const viewport of WIDTHS) {
    test(`leaves a row older than the three texts standing as its instruction was written, and a row with no plan saying so, at ${viewport.width}px`, async () => {
      const context = await open(viewport, "light");

      try {
        const page = await context.newPage();

        // A row with no goal carries one text: its brief's own parts stand in their cells, named as the brief
        // named them, and the cells of the three stand nowhere.
        const older = await visit(page, LEGACY);

        expect(await older.locator("[data-item-text]").count()).toBe(0);
        expect(await older.innerText()).toContain(wording("todo.title.conversation"));
        expect(await older.innerText()).toContain("say the three apart");
        expect(await older.innerText()).toContain(wording("todo.label.part_what"));
        expect(await older.locator("[data-item-bundles]").innerText()).toContain(wording("todo.status.no_plan"));

        // A row with no plan says it has none, and its own words stand all the same.
        const bare = await visit(page, NO_ORDER);

        expect(await bare.locator("[data-item-text]").count()).toBe(2);
        expect(await bare.locator("[data-item-text]").nth(1).innerText()).toContain(GOAL);
        expect(await bare.locator("[data-item-bundles]").innerText()).toContain(wording("todo.status.no_plan"));
      } finally {
        await context.close();
      }
    }, 120_000);
  }

  for (const viewport of WIDTHS) {
    // A plan that cannot be read says so where it stands, and the item's own words above it stand all the same
    // (docs/web.md, the TODO panel's section).
    test(`stands the item's words and a way to read the plan again where the order cannot be read, at ${viewport.width}px`, async () => {
      const context = await open(viewport, "light", "refused");

      try {
        const page = await context.newPage();
        const sheet = await visit(page, WITH_WORDS);
        const plan = sheet.locator("[data-item-bundles]");

        expect(await sheet.locator("[data-item-text]").count()).toBe(3);
        expect(await plan.locator("[data-item-bundle]").count()).toBe(0);
        expect(await plan.getByRole("alert").innerText()).toContain(wording("todo.error.work_order_load_failed"));

        const again = plan.getByRole("button", { name: wording("common.action.refresh"), exact: true });

        expect(await again.count()).toBe(1);

        // Reading it again, once the order answers, stands the plan where its place was.
        await page.route(/\/api\/todos\/\d+\/work-order$/, (route) => route.fulfill({ json: ORDER }));
        await again.click();
        await plan.locator("[data-item-bundle]").first().waitFor({ state: "visible", timeout: 10_000 });
        expect(await plan.locator("[data-item-bundle]").count()).toBe(3);
      } finally {
        await context.close();
      }
    }, 120_000);
  }

  for (const viewport of WIDTHS) {
    for (const scheme of SCHEMES) {
      // An item that has ended is opened for what it was before it is read for how it ended: its own words stand
      // first there too, and its result and its progress stand behind them, a press away (docs/web.md, the TODO
      // panel's section).
      test(`opens an ended item on its own words as well, its result and its progress standing behind, at ${viewport.width}px in ${scheme}`, async () => {
        const context = await open(viewport, scheme);

        try {
          const page = await context.newPage();
          const sheet = await visit(page, ENDED);

          // The whole row's order: the item's own words, then the result its reports bring in, then its progress and
          // what the work is told, then the talk and what he does to it.
          expect(await sheet.getByRole("tab").evaluateAll((all) => all.map((one) => one.textContent?.trim()))).toEqual([
            wording("todo.label.request_text"),
            wording("todo.label.result"),
            wording("todo.label.progress"),
            wording("todo.label.field_instruction"),
            wording("todo.label.discussion"),
            wording("todo.label.control")
          ]);

          // Where it opened stand its own words — its background and its goal, this row having left no conversation —
          // and no report shows itself here.
          const cells = sheet.locator("[data-item-text]");

          expect(await cells.count()).toBe(2);
          expect(await cells.nth(1).innerText()).toContain(GOAL);
          expect(await sheet.locator("[data-report]").count()).toBe(0);

          // Behind them, pressed: how it ended, every report whole.
          await sheet.getByRole("tab", { name: wording("todo.label.result"), exact: true }).first().click();
          await sheet.locator("[data-report]").first().waitFor({ state: "visible", timeout: 30_000 });
          expect(await sheet.locator("[data-report]").count()).toBe(1);
          expect(await sheet.locator("[data-report]").innerText()).toContain(CLOSING.body);

          // And the progress behind the result, where the stages and the job record stand.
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
});
