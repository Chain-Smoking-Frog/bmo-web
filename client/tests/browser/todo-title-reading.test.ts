import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { withPlace } from "../support/item-place";

import type { Browser, BrowserContext, Locator, Page } from "playwright-core";
import type { TodoBoard, TodoItem } from "../../apps/web/shared/types";

// An item's title a job filed in English, read in the reader's language (docs/web.md, 「The original, and its
// translation in its place」), at a phone's drawer width and a wide screen's modal width alike: where the browser
// reads on opening, the TODO panel's row and the opened item's head stand the reading in the title's place, the
// head's line puts the title as filed back, and the item the opened one was merged from is listed by its reading
// too. Where the browser does not read on opening, the row stands the title as filed and nothing is asked.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up, and
// serves the board, the item and the translator through the page's own routes.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "todo-title-reading", password: "fixture-password-4315" };
const ITEM = 4315;
const MERGED = 4316;
const NOW = Math.floor(Date.now() / 1000);

// The two widths the reading stands at: a phone's drawer, where the dialog rises from the bottom edge and one row of
// tabs carries every place, and a wide screen's modal, where the dialog stands in the middle and the tabs stand as
// two rows over two columns.
const WIDTHS = [
  { width: 1280, height: 900, phone: false },
  { width: 360, height: 780, phone: true }
] as const;

const TITLE = "Carry the two-call confirmation on the console's repository removal";
const MERGED_TITLE = "Name the repository the removal confirms";
// The translator's readings stand in neutral words: the console asks for one because the reader reads Korean and
// the title holds no Hangul, and stands whatever comes back.
const READINGS: Record<string, string> = {
  [TITLE]: "reading-of-the-item-title",
  [MERGED_TITLE]: "reading-of-the-merged-title"
};

function item(): TodoItem {
  return withPlace({ goal: null, background: null, conversation: [],
    id: ITEM, title: TITLE, instruction: "item-instruction", requester: "Owner", requesterId: null, chatId: null, approved: true,
    awaitingApproval: false, recommended: false, done: false, worker: "worker-a", priority: 1, position: 0,
    status: "open", model: null, agent: null, ranOn: null, note: null, reports: [], unfinished: null, rejections: 0, dropReason: null,
    unfinishedResolvedAt: null, unfinishedResolution: null, heldAt: null, heldReason: null, heldKind: null, noticesOff: null, mergedInto: null,
    mergedAt: null, mergedIntoTitle: null, mergedFrom: [{ id: MERGED, title: MERGED_TITLE, done: false }], attempts: 0, progress: null,
    stopped: null, holding: null, waiting: null, deployWaits: false, orderActive: false,
    seconds: null, spans: [], createdAt: NOW - 600, doneAt: null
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

// A press the way the screen takes it: a finger's tap on a phone, a pointer's click on a wide screen.
async function press(at: Locator, phone: boolean): Promise<void> {
  if (phone) await at.tap();
  else await at.click();
}

// A console holding one item in the queue, at the viewport's width; `asked` gathers every original the translator
// was asked for.
async function open(viewport: (typeof WIDTHS)[number], autoTranslate: boolean, asked: string[]): Promise<BrowserContext> {
  const context = await browser!.newContext({ viewport: { width: viewport.width, height: viewport.height }, hasTouch: viewport.phone, isMobile: viewport.phone, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([
    { name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! },
    { name: "console_auto_translate", value: String(autoTranslate), url: origin! }
  ]);
  await context.route(/\/api\/todos(\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return await route.continue();

    const board = (await (await route.fetch()).json()) as TodoBoard;

    await route.fulfill({ json: { ...board, queue: [item()], standing: { ...board.standing, queue: 1 } } });
  });
  await context.route(new RegExp(`/api/todos/${ITEM}$`), (route) => route.fulfill({ json: item() }));
  await context.route(new RegExp(`/api/todos/${ITEM}/runs(\\?|$)`), (route) => route.fulfill({ json: { attempts: 0, seconds: null, ranOn: null, plan: [], latest: null } }));
  await context.route(new RegExp(`/api/todos/${ITEM}/(notes|approvals|reports|reviews)$`), (route) => route.fulfill({ json: [] }));
  await context.route(new RegExp(`/api/todos/${ITEM}/talk$`), (route) => route.fulfill({ json: { turns: [], answering: false, unanswered: null } }));
  await context.route(/\/api\/translations$/, async (route) => {
    const { originals } = route.request().postDataJSON() as { originals: string[] };

    asked.push(...originals);
    await route.fulfill({ json: { readings: originals.map((text) => ({ text: READINGS[text] ?? text, whole: true })) } });
  });

  return context;
}

// The page opened at `path` and standing: the console's app is in the window once it has taken the page over.
async function visit(page: Page, path: string): Promise<void> {
  await page.goto(`${origin}${path}`, { waitUntil: "load" });
  await page.waitForFunction(
    () => {
      const app = window.useNuxtApp?.();

      return app?.$router !== undefined && app.isHydrating !== true;
    },
    null,
    { timeout: 60_000 }
  );
}

// The panel's row of the item, as it is laid out on the screen, in the drawer or in the aside alike.
function row(page: Page) {
  return page.locator(`[data-todo-id="${ITEM}"]:visible`).first();
}

describe.skipIf(!origin || !touchReady())("an item's title filed in English, read in the reader's language", () => {
  for (const viewport of WIDTHS) {
    test(`stands in the reader's language in the row and the opened head, the head's line putting it back, ${viewport.width}px wide`, async () => {
      const asked: string[] = [];
      const context = await open(viewport, true, asked);

      try {
        const page = await context.newPage();

        await visit(page, `/?todo=${ITEM}`);

        // The opened item's head stands the reading in the title's place, and lists the merged item by its reading.
        const dialog = page.getByRole("dialog").filter({ has: page.locator("[data-item-title]") });
        const head = dialog.locator("[data-item-title]");

        await dialog.locator("[data-item-title]", { hasText: READINGS[TITLE]! }).waitFor({ state: "visible", timeout: 30_000 });
        expect((await head.innerText()).trim()).toBe(READINGS[TITLE]!);
        // The merge stands on the progress tab, a press past the item's own words.
        await press(dialog.getByRole("tab", { name: wording("todo.label.progress"), exact: true }).locator("visible=true").first(), viewport.phone);
        await dialog.getByText(READINGS[MERGED_TITLE]!, { exact: true }).waitFor({ state: "visible", timeout: 30_000 });

        // The line over the title puts the title as filed back, reached by a finger on a phone and by a pointer on a
        // wide screen.
        const original = dialog.locator("[data-reading-original]").first();

        await original.scrollIntoViewIfNeeded();
        await press(original, viewport.phone);
        expect((await head.innerText()).trim()).toBe(TITLE);

        // Closed, the panel's row under it stands the reading too, and a press on it opens the item again.
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "hidden", timeout: 10_000 });
        await row(page).scrollIntoViewIfNeeded();
        await row(page).getByText(READINGS[TITLE]!, { exact: true }).waitFor({ state: "visible", timeout: 30_000 });
        expect((await row(page).innerText()).includes(TITLE)).toBe(false);

        const title = row(page).getByText(READINGS[TITLE]!, { exact: true });
        const box = (await title.boundingBox())!;
        // Nothing stands over the title where a press lands on it.
        const top = await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest("[data-todo-id]")?.getAttribute("data-todo-id") ?? null, [
          box.x + box.width / 2,
          box.y + box.height / 2
        ]);

        expect(top).toBe(String(ITEM));
        await press(title, viewport.phone);
        await head.waitFor({ state: "visible", timeout: 10_000 });

        // Each title was asked for in its own right.
        expect(asked).toContain(TITLE);
        expect(asked).toContain(MERGED_TITLE);
      } finally {
        await context.close();
      }
    }, 180_000);

    test(`stands as filed in the row where the browser does not read on opening, asking nothing, ${viewport.width}px wide`, async () => {
      const asked: string[] = [];
      const context = await open(viewport, false, asked);

      try {
        const page = await context.newPage();

        await visit(page, "/");
        await page.evaluate(async (id) => {
          await window.useNuxtApp?.().$router.push({ query: { todo: String(id) } });
        }, ITEM);

        const dialog = page.getByRole("dialog").filter({ has: page.locator("[data-item-title]") });

        await dialog.locator("[data-item-title]").waitFor({ state: "visible", timeout: 30_000 });
        expect((await dialog.locator("[data-item-title]").innerText()).trim()).toBe(TITLE);
        // The close mark closes the dialog however it was opened. At a wide screen the dialog opens with the focus
        // on the mark and its tooltip standing over the dialog, so a first Escape lifts the tooltip rather than the
        // dialog; the mark closes it at every width.
        await dialog.locator("[data-item-close]").click();
        await dialog.waitFor({ state: "hidden", timeout: 10_000 });
        await row(page).waitFor({ state: "visible", timeout: 30_000 });
        expect((await row(page).innerText()).includes(TITLE)).toBe(true);
        await page.waitForTimeout(1_000);
        expect(asked).toEqual([]);
      } finally {
        await context.close();
      }
    }, 180_000);
  }
});
