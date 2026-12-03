import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";
import { writeFileSync } from "node:fs";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, BrowserContext, Page } from "playwright-core";
import type { ItemPlace, TodoBoard, TodoItem } from "../../apps/web/shared/types";

// The two places the console reads where an item stands from the agency's one answer (docs/web.md, the TODO
// panel's section): the board's rows and the item's page. The words they wear are the ones the console has always
// worn for those rows — this reads nothing new into the screen, it only shows where an answer reaching the row
// came from and what the row says when the answer is missing, refused or late. It works the console that
// tests/support/browser-console.ts stands up at a desk's width and a phone's, pressing a row open and scrolling
// it; the suite stands up no console, so there it skips. The harness runs with BMO_STATE_WORD_MODE_FILE set to a
// file this test writes "answered", "refused" or "late" into, which is how the agency's stand-in answers the
// board's question while each reading goes on.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const modeFile = process.env.BMO_STATE_WORD_MODE_FILE ?? "";
const ACCOUNT = { name: "state-word-board", password: "fixture-password-4601" };

// The fixture rows, as tests/support/browser-console.ts boards them: `STATE_WORD_BASE` 460_100 plus their suffixes.
const DEPLOY = 460_201; // a close merged its commit and its repository's batch is what it waits for
const HELD = 460_202; // set aside by a hand
const HELD_DEPLOY = 460_203; // held by its job only until its close's commit goes live
const REVIEWING = 460_204; // a job at its plan's second stage
const ANSWERLESS = 460_208; // the agency keeps no row for it

const WIDTHS = [
  { width: 1_280, height: 900, phone: false },
  { width: 360, height: 780, phone: true }
];

const words = {
  waiting: () => wording("todo.label.state_waiting"),
  held: () => wording("todo.label.state_held"),
  deploy: () => wording("todo.label.state_awaiting_deploy")
};

let browser: Browser | null = null;
let cookie = "";

function setMode(mode: string): void {
  writeFileSync(modeFile, `${mode}\n`);
}

async function board(): Promise<TodoBoard> {
  const read = await fetch(`${origin}/api/todos`, { headers: { cookie } });

  expect(read.ok).toBe(true);

  return (await read.json()) as TodoBoard;
}

const inList = (rows: readonly TodoItem[], id: number): TodoItem | undefined => rows.find((row) => row.id === id);

async function contextAt(width: (typeof WIDTHS)[number]): Promise<BrowserContext> {
  const context = await browser!.newContext({
    viewport: { width: width.width, height: width.height },
    isMobile: width.phone,
    hasTouch: width.phone,
    serviceWorkers: "block",
    reducedMotion: "reduce"
  });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

  return context;
}

// The state tab of that name, among the panel's filter tabs, whose names carry their counts after them.
async function chooseTab(page: Page, label: string): Promise<void> {
  await page.getByRole("tab", { name: new RegExp(`^${label}`) }).filter({ visible: true }).first().click();
}

// The panel open and settled: on a desk it stands beside the page, on a phone a finger takes it from the title
// bar's button. It returns only once nothing on the panel is still moving, so a measured row is a row at rest.
async function openedPage(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();

  await page.goto(`${origin}/`, { waitUntil: "domcontentloaded" });

  await page.waitForFunction(() => {
    const root: (Element & { __vue_app__?: { $nuxt?: { isHydrating?: boolean } } }) | null = document.querySelector("#__nuxt");

    return root?.__vue_app__?.$nuxt?.isHydrating === false;
  }, undefined, { timeout: 60_000 });

  const deploy = page.locator(`[data-todo-id="${DEPLOY}"]:visible`).first();
  const opener = page.getByRole("button", { name: wording("todo.action.open_todo") });

  await deploy.or(opener).first().waitFor({ timeout: 30_000 });

  if (!(await deploy.isVisible())) {
    await opener.click();
    await deploy.waitFor({ timeout: 10_000 });
  }

  await page.waitForFunction(
    () => document.getAnimations().every((one) => one.playState !== "running" || one.effect?.getComputedTiming().endTime === Infinity),
    null,
    { timeout: 10_000 }
  );

  return page;
}

beforeAll(async () => {
  if (!origin || !modeFile || !touchReady()) return;

  setMode("answered");

  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ACCOUNT) });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

describe.skipIf(!origin || !modeFile || !touchReady())("where an item stands, read from the agency's one answer", () => {
  test("the board's rows carry the answer, and the words they wear are the ones the console wears today", async () => {
    setMode("answered");

    const read = await board();
    const deployed = inList([...read.queue, ...read.held], DEPLOY);
    const held = inList(read.held, HELD);
    // A row held by its job only until its commit goes live stands in the queue, not under holds.
    const heldDeploy = inList([...read.queue, ...read.held], HELD_DEPLOY);
    const reviewing = inList(read.queue, REVIEWING);
    const answerless = inList(read.queue, ANSWERLESS);

    expect(deployed?.place?.state).toBe("awaiting-deploy");
    expect(deployed?.closing?.phase).toBe("waiting-batch");
    expect(deployed?.deployHeld).toBe(false);
    expect(held?.place?.state).toBe("held");
    expect(heldDeploy?.place?.state).toBe("awaiting-deploy");
    expect(heldDeploy?.deployHeld).toBe(true);
    expect(reviewing?.place?.state).toBe("reviewing");
    expect(reviewing?.place?.stage).toBe(2);
    expect(reviewing?.place?.stages).toBe(3);
    expect(answerless?.place?.state).toBe("unread");

    for (const width of WIDTHS) {
      const context = await contextAt(width);

      try {
        const page = await openedPage(context);
        const rowText = async (id: number): Promise<string> => await page.locator(`[data-todo-id="${id}"]:visible`).first().innerText();

        expect(await rowText(DEPLOY)).toContain(words.deploy());
        expect(await rowText(HELD_DEPLOY)).toContain(words.deploy());
        // A row the answer cannot tell more about wears the word its own state has always worn, and stands.
        expect(await rowText(REVIEWING)).toContain(words.waiting());
        expect(await rowText(ANSWERLESS)).toContain(words.waiting());

        // A phone carries the whole board inside its own width: nothing stands over or beside what a finger reaches.
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

        expect(overflow).toBeLessThanOrEqual(0);

        // A finger takes a row open and the item's page stands beside the same answer, then lets go of it.
        // The board hands out its rows once more as it settles; a press on a node that was put back answers
        // nothing, so the row is pressed again when the first press met no dialog (tests/browser/
        // todo-seat-standing.test.ts knows the same settling).
        const chip = page.getByRole("dialog").locator("[data-item-state]").first();

        // The row is opened by its title button, which stands at its head; a press on the row's middle hits
        // the chips' line and answers nothing.
        const press = async () => await page.locator(`[data-todo-id="${DEPLOY}"]:visible`).first().locator("button").first().click();

        await press();

        try {
          await chip.waitFor({ timeout: 6_000 });
        } catch {
          await press();
          await chip.waitFor({ timeout: 20_000 });
        }

        expect(await chip.innerText()).toContain(words.deploy());

        // The item's page is a sheet that its close mark lets go of; the sheet stays mounted as it goes, so
        // its going is said by standing hidden, not by leaving the document.
        await page.locator("[data-item-close]:visible").first().click();
        await chip.waitFor({ state: "hidden", timeout: 20_000 });

        // The hold's row stands under its own tab where the opened view does not carry it.
        if (!(await page.locator(`[data-todo-id="${HELD}"]:visible`).first().isVisible().catch(() => false)))
          await chooseTab(page, words.held());

        expect(await rowText(HELD)).toContain(words.held());
      } finally {
        await context.close();
      }
    }
  }, 180_000);

  test("an answer that is refused keeps every row standing, in the words its own state knows", async () => {
    setMode("refused");

    try {
      const read = await board();

      for (const row of [...read.queue, ...read.held]) {
        expect(row.place?.state).toBe("unread");
      }

      expect(inList(read.held, HELD)).toBeDefined();

      const context = await contextAt(WIDTHS[0]!);

      try {
        const page = await openedPage(context);

        if (!(await page.locator(`[data-todo-id="${HELD}"]:visible`).first().isVisible().catch(() => false)))
          await chooseTab(page, words.held());

        // Nothing waits for a deployment the queue cannot see: the deploy's word stands down till the answer comes
        // back, and a hand's hold says itself whatever the agency answers.
        expect(await page.locator(`[data-todo-id="${DEPLOY}"]:visible`).first().innerText()).not.toContain(words.deploy());
        expect(await page.locator(`[data-todo-id="${HELD}"]:visible`).first().innerText()).toContain(words.held());

        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

        expect(overflow).toBeLessThanOrEqual(0);
      } finally {
        await context.close();
      }
    } finally {
      setMode("answered");
    }
  }, 120_000);

  test("an answer that comes late still reaches the row, and the board is read while it waits", async () => {
    setMode("late");

    try {
      const context = await contextAt(WIDTHS[0]!);

      try {
        // The one slow reading the mode stands in (a second and a half) falls inside the board call the opening
        // waits on: the panel stands, the row stands, and the word the answer carries is on it by the time the
        // page has settled.
        const page = await openedPage(context);

        expect(await page.locator(`[data-todo-id="${DEPLOY}"]:visible`).first().innerText()).toContain(words.deploy());
      } finally {
        await context.close();
      }
    } finally {
      setMode("answered");
    }
  }, 120_000);

  test("the item's page says one thing with the board, answered or not", async () => {
    for (const mode of ["answered", "refused"] as const) {
      setMode(mode);

      const context = await contextAt(WIDTHS[0]!);

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/?todo=${DEPLOY}`, { waitUntil: "domcontentloaded" });

        await page.waitForFunction(() => {
          const root: (Element & { __vue_app__?: { $nuxt?: { isHydrating?: boolean } } }) | null = document.querySelector("#__nuxt");

          return root?.__vue_app__?.$nuxt?.isHydrating === false;
        }, undefined, { timeout: 60_000 });

        const chip = page.getByRole("dialog").locator("[data-item-state]").first();

        await chip.waitFor({ timeout: 30_000 });

        const place = (await (await fetch(`${origin}/api/todos/${DEPLOY}`, { headers: { cookie } })).json()) as { place?: ItemPlace };

        expect(place.place?.state).toBe(mode === "answered" ? "awaiting-deploy" : "unread");

        if (mode === "answered") expect(await chip.innerText()).toContain(words.deploy());
        else expect(await chip.innerText()).not.toContain(words.deploy());
      } finally {
        await context.close();
      }
    }

    setMode("answered");
  }, 180_000);
});
