import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, fingerOn, touchReady } from "./touch";
import { placeOf, withPlace } from "../support/item-place";

import type { Browser, BrowserContext, BrowserContextOptions, Page } from "playwright-core";
import type { ItemTestbedTurn, TodoBoard, TodoItem } from "../../apps/web/shared/types";

// A running item whose job stands in the testbed's queue, on the TODO panel (docs/web.md, the TODO panel's section):
// its row carries one line under its title saying the command holding a seat, or the command's place in its lane's
// line, cut to one line with the whole command in its tooltip where it is too long, and nothing once the command has left the queue. Each phase is read as a tab opening reads it; which command
// belongs to which row is the server tests'.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up, and
// serves the board and the queue through the page's own routes.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "todo-testbed", password: "fixture-password-2771" };
const ITEM = 1;
const NOW = Math.floor(Date.now() / 1000);
const COMMAND = "cargo test --workspace --all-targets";
const LONG_COMMAND = "bun test --timeout=120000 ./tests/browser/todo-testbed.test.ts ./tests/browser/todo-job-wait.test.ts ./tests/browser/todo-panel.test.ts";

function item(): TodoItem {
  return withPlace({
    id: ITEM,
    title: "testbed-fixture",
    instruction: "testbed-fixture-brief",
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
    place: placeOf(ITEM, "working", { job: 91 }),
    worker: "worker",
    priority: 1, position: 0,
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
    createdAt: NOW - 30,
    doneAt: null
  });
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

// Opens the console with the queue standing as given, and answers the row's line once the queue has been read.
async function opened(page: Page): Promise<void> {
  const read = page.waitForResponse((answer) => answer.url().includes("/api/todos/testbed"));

  await page.goto(`${origin}/`, { waitUntil: "load" });

  const row = page.locator(`[data-todo-id="${ITEM}"]:visible`).first();

  if (!(await row.waitFor({ timeout: 10_000 }).then(() => true, () => false))) {
    await page.getByRole("button", { name: wording("todo.action.open_todo") }).click();
    await row.waitFor({ timeout: 10_000 });
  }

  await read;
}

// A signed-in context whose board holds the running item and whose queue answers what `turns` says at each read.
async function consoleContext(options: BrowserContextOptions & { colorScheme: "light" | "dark" }, turns: () => ItemTestbedTurn[]): Promise<BrowserContext> {
  const context = await browser!.newContext({ serviceWorkers: "block", reducedMotion: "reduce", ...options });
  const at = cookie.indexOf("=");

  await context.addCookies([
    { name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! },
    { name: "nuxt-color-mode", value: options.colorScheme, url: origin! }
  ]);
  await context.route(/\/api\/todos(\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return await route.continue();

    const board = (await (await route.fetch()).json()) as TodoBoard;

    await route.fulfill({ json: { ...board, queue: [item()] } });
  });
  await context.route(/\/api\/todos\/testbed/, async (route) => await route.fulfill({ json: { items: turns() } }));

  return context;
}

describe.skipIf(!origin || !touchReady())("a running row's testbed line", () => {
  for (const [width, height] of [[1280, 900], [360, 780]] as const) {
    for (const scheme of ["light", "dark"] as const) {
      test(`says the held seat, then the place, then nothing, at ${width}px in ${scheme}`, async () => {
        let turns: ItemTestbedTurn[] = [{ itemId: ITEM, command: COMMAND, place: null }];
        const context = await consoleContext({ viewport: { width, height }, colorScheme: scheme }, () => turns);

        try {
          const page = await context.newPage();

          await opened(page);

          const row = page.locator(`[data-todo-id="${ITEM}"]:visible`).first();
          const line = row.locator("[data-item-testbed]");
          const holding = wording("todo.label.testbed_holding", { command: COMMAND });

          await line.waitFor({ timeout: 5_000 });
          expect((await line.textContent())?.replace(/\s+/g, " ").trim()).toBe(holding);

          // The command is machine text, and the line stays inside its row rather than running past it.
          const fonts = await line.evaluate((one) => ({
            line: getComputedStyle(one).fontFamily,
            command: getComputedStyle(one.querySelector(".font-mono")!).fontFamily
          }));

          expect(fonts.command).not.toBe(fonts.line);

          const [lineBox, rowBox] = await Promise.all([line.boundingBox(), row.boundingBox()]);

          expect(lineBox!.x + lineBox!.width).toBeLessThanOrEqual(rowBox!.x + rowBox!.width + 0.5);

          turns = [{ itemId: ITEM, command: "check", place: 1234 }];
          await opened(page);
          await page.waitForFunction(
            ([selector, words]) => document.querySelector(selector)?.textContent?.replace(/\s+/g, " ").trim() === words,
            [`[data-todo-id="${ITEM}"] [data-item-testbed]`, wording("todo.label.testbed_waiting", { n: "1,234", command: "check" })] as const,
            { timeout: 5_000 }
          );

          // A command short enough to read whole has no tooltip.
          const words = line.locator("span.truncate");

          expect(await words.evaluate((one) => one.scrollWidth <= one.clientWidth)).toBe(true);
          await words.hover();
          await page.waitForTimeout(1_000);
          expect(await page.locator('[role="tooltip"]').count()).toBe(0);

          turns = [];
          await opened(page);
          expect(await line.count()).toBe(0);
        } finally {
          await context.close();
        }
      }, 60_000);
    }
  }

  for (const [width, height, touch] of [[1280, 900, false], [360, 780, true]] as const) {
    test(`cuts a long command to one line and says it whole in a tooltip, at ${width}px`, async () => {
      const context = await consoleContext(
        { viewport: { width, height }, colorScheme: "light", hasTouch: touch, isMobile: touch },
        () => [{ itemId: ITEM, command: LONG_COMMAND, place: null }]
      );

      try {
        const page = await context.newPage();

        await opened(page);

        const row = page.locator(`[data-todo-id="${ITEM}"]:visible`).first();
        const line = row.locator("[data-item-testbed]");
        const words = line.locator("span.truncate");
        const tip = page.locator('[role="tooltip"]');

        await words.waitFor({ timeout: 5_000 });
        expect((await line.textContent())?.replace(/\s+/g, " ").trim()).toBe(wording("todo.label.testbed_holding", { command: LONG_COMMAND }));

        const measured = await words.evaluate((one) => ({
          height: one.getBoundingClientRect().height,
          lineHeight: Number.parseFloat(getComputedStyle(one).lineHeight),
          scroll: one.scrollWidth,
          client: one.clientWidth
        }));

        expect(measured.height).toBeLessThan(measured.lineHeight * 1.5);
        expect(measured.scroll).toBeGreaterThan(measured.client);

        const [wordsBox, rowBox] = await Promise.all([words.boundingBox(), row.boundingBox()]);

        expect(wordsBox!.x + wordsBox!.width).toBeLessThanOrEqual(rowBox!.x + rowBox!.width + 0.5);

        if (touch) {
          await (await fingerOn(page)).tap({ x: wordsBox!.x + wordsBox!.width / 2, y: wordsBox!.y + wordsBox!.height / 2 });
        } else {
          await words.hover();
        }

        expect((await tip.first().innerText({ timeout: 5_000 })).trim()).toBe(LONG_COMMAND);
        expect(await tip.count()).toBe(1);

        if (!touch) {
          await page.mouse.move(0, 0);
          await tip.waitFor({ state: "detached", timeout: 5_000 });
          await row.locator("button").first().focus();
          await page.keyboard.press("Tab");
          expect(await words.evaluate((one) => one === document.activeElement)).toBe(true);
          expect((await tip.first().innerText({ timeout: 5_000 })).trim()).toBe(LONG_COMMAND);
        }
      } finally {
        await context.close();
      }
    }, 60_000);
  }
});
