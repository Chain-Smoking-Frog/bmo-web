import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { withPlace } from "../support/item-place";

import type { Browser, BrowserContext, Page } from "playwright-core";
import type { StandingNote, TodoBoard, TodoItem, TodoReport } from "../../apps/web/shared/types";

// A row raised from an item's note (docs/web.md, the TODO panel's section): the strands and the other standing notes
// picked in the form go with the raise, and while the form holds anything, closing the dialog asks first. It drives the
// console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up, and serves the board and the
// item's reports through the page's own routes.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "todo-raise", password: "fixture-password-2871" };
const NOTED = 1;
const PLAIN = 2;
const NUMBERED = 3;
const NOW = Math.floor(Date.now() / 1000);

const REPORT: TodoReport = { id: 1, kind: "final", body: "report-body", actor: "agent-a", at: NOW - 60 };
// The notes still standing as the raising form reads them: the item being viewed, which the chooser leaves out, one
// numbering its strands and one of prose.
const STANDING: StandingNote[] = [
  { id: NUMBERED, title: `item-title-${NUMBERED}`, strands: [{ number: 1, text: "first-strand" }, { number: 2, text: "second-strand" }] },
  { id: 5, title: "item-title-5", strands: [{ number: 1, text: "other-first" }, { number: 2, text: "other-second" }] },
  { id: 6, title: "item-title-6", strands: [] }
];

function item(id: number, unfinished: string | null): TodoItem {
  return withPlace({
    id,
    title: `item-title-${id}`,
    instruction: "item-instruction",
    goal: null,
    background: null,
    conversation: [],
    requester: "Owner",
    requesterId: 42,
    chatId: 42,
    approved: true,
    awaitingApproval: false,
    recommended: false,
    done: true,
    worker: "agent-a",
    priority: 1, position: 0,
    status: "done",
    model: null,
    agent: null,
    ranOn: null,
    note: null,
    reports: [REPORT],
    unfinished,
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
    createdAt: NOW - 120,
    doneAt: NOW - 60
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

async function open(): Promise<BrowserContext> {
  const context = await browser!.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([
    { name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }
  ]);
  await context.route(/\/api\/todos(\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return await route.continue();

    const board = (await (await route.fetch()).json()) as TodoBoard;

    await route.fulfill({
      json: { ...board, done: [item(NOTED, "unfinished-note"), item(PLAIN, null), item(NUMBERED, "1. first-strand\n2. second-strand")], standing: { ...board.standing, done: 3 } }
    });
  });
  await context.route(/\/api\/todos\/\d+$/, (route) => {
    const id = Number(new URL(route.request().url()).pathname.split("/").at(-1));
    const rows = [item(NOTED, "unfinished-note"), item(PLAIN, null), item(NUMBERED, "1. first-strand\n2. second-strand")];
    const found = rows.find((one) => one.id === id);

    return found === undefined ? route.continue() : route.fulfill({ json: found });
  });
  await context.route(/\/api\/todos\/\d+\/reports$/, (route) => route.fulfill({ json: [REPORT] }));
  await context.route(/\/api\/todos\/standing-notes$/, (route) => route.fulfill({ json: STANDING }));

  return context;
}

// The page opened on the item's address and its dialog standing on the screen.
async function visit(page: Page, id: number): Promise<void> {
  await page.goto(`${origin}/?todo=${id}`, { waitUntil: "load" });
  await page.getByText(`item-title-${id}`).filter({ visible: true }).first().waitFor({ state: "visible", timeout: 30_000 });
}

// The open dialog on the screen, the one holding the item's title; a drawer standing the panel on a phone is a
// dialog too, and holds no title.
function dialog(page: Page, id: number) {
  return page.locator('[role="dialog"][data-state="open"]').filter({ hasText: `item-title-${id}` }).last();
}

describe.skipIf(!origin || !touchReady())("raising a row from an item's note", () => {
  test("picks what the row takes up, asks before letting it go, and sends it", async () => {
    const context = await open();
    let raised: Record<string, unknown> | null = null;

    await context.route(/\/api\/todos$/, async (route) => {
      if (route.request().method() !== "POST") return await route.fallback();

      raised = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({ json: { ok: true, raised: 77 } });
    });

    try {
      const page = await context.newPage();
      const question = page.getByText(wording("common.title.discard_changes"));

      await visit(page, NUMBERED);

      const sheet = dialog(page, NUMBERED);
      const chooser = sheet.locator("[data-raise-strands]");

      await sheet.getByRole("button", { name: wording("todo.action.create_item"), exact: true }).click();
      await chooser.click();
      await page.getByRole("option", { name: "2. second-strand" }).click();
      await page.keyboard.press("Escape");
      await page.getByRole("listbox").waitFor({ state: "detached", timeout: 10_000 });
      await sheet.locator("[data-raise-sources]").click();
      await page.getByRole("option", { name: "#5 2. other-second" }).click();
      await page.getByRole("option", { name: "#6 item-title-6" }).click();
      await page.keyboard.press("Escape");
      await page.getByRole("listbox").waitFor({ state: "detached", timeout: 10_000 });

      // A strand picked is a change, so closing asks, and the question turned down leaves the form as it was.
      await sheet.getByRole("button", { name: wording("common.action.close"), exact: true }).filter({ visible: true }).first().click();
      await question.waitFor({ state: "visible", timeout: 10_000 });
      await page.keyboard.press("Escape");
      await question.waitFor({ state: "hidden", timeout: 10_000 });
      expect(await chooser.innerText()).toContain("2. second-strand");

      await sheet.getByRole("textbox", { name: wording("todo.label.new_title"), exact: true }).fill("the rest");
      await sheet.getByRole("textbox", { name: wording("todo.aria.new_goal"), exact: true }).fill("carry on");
      await sheet.getByRole("textbox", { name: wording("todo.aria.new_background"), exact: true }).fill("two repositories, one after the other");
      await sheet.getByRole("button", { name: wording("todo.action.submit_for_approval"), exact: true }).click();
      await chooser.waitFor({ state: "detached", timeout: 10_000 });
      expect(raised).toMatchObject({
        action: "raise",
        id: NUMBERED,
        title: "the rest",
        goal: "carry on",
        background: "two repositories, one after the other",
        strands: [2],
        sources: [{ item: 5, strand: 2 }, { item: 6, strand: null }]
      });
    } finally {
      // The board may still be reading through its route as the test ends.
      await context.unrouteAll({ behavior: "ignoreErrors" });
      await context.close();
    }
  }, 120_000);
});
