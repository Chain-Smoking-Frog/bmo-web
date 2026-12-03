import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { contrast } from "./contrast";
import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, BrowserContext, Page } from "playwright-core";
import type { AgentList, TodoApproval, TodoBoard, TodoItem } from "../../apps/web/shared/types";

// The TODO modal as an approval document, as the browser lays it out (docs/web.md, 「The modal is built as an approval
// document to read one item」): the close mark on a row of its own above the title, and the state on a line of its own
// under the title, never beside it; on a wide dialog the head's last row with the run log at the left and the form
// block beside it, the approval line's box and the assignment's; on a narrow one the run log under the state and the
// approval box under it alone, the assignment heading the control tab; at both widths every word of the box readable
// on its cells, and the content taking most of the dialog's height. What each approval cell says is the domain's own test; here it is only
// seen drawn.
// It drives the console tests/support/browser-console.ts stands up, serving what each place reads through the page's
// own routes; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "todo-form-box", password: "fixture-password-3767" };
const ITEM = 3767;
const NOW = Math.floor(Date.now() / 1000);
// The share of the dialog's height the content keeps at least, at each width: the head's rows — the close row, the
// title, the state and the run log with the form block — leave it near 65% on a wide dialog and 43% on a phone's sheet.
const WIDTHS = [
  { width: 1280, height: 900, phone: false, content: 0.6 },
  { width: 360, height: 780, phone: true, content: 0.4 }
] as const;

const BRIEF = ["Fix the layout of the modal.", "", ...Array.from({ length: 60 }, (_, index) => `- Line ${index + 1} of the brief.`)].join("\n");
const APPROVALS: TodoApproval[] = [
  { id: 2, kind: "approval", caller: "agent-a", at: NOW - 3_000 },
  { id: 1, kind: "recommendation", caller: "agent-b", at: NOW - 3_500 }
];

function item(over: Partial<TodoItem> = {}): TodoItem {
  return {
    id: ITEM, title: "item-title of a fairly ordinary length for a request", instruction: BRIEF, goal: null, background: null, conversation: [], requester: "requester-a", requesterId: null, chatId: null, approved: true,
    awaitingApproval: false, recommended: true, done: false, running: false, worker: "worker-b", priority: 3, position: 0, status: "open", model: null, agent: "agent-a", ranOn: null, note: null,
    reports: [], unfinished: null, rejections: 0,
    unfinishedResolvedAt: null, unfinishedResolution: null, heldAt: null, heldReason: null, dropReason: null, heldKind: null, noticesOff: null,
    mergedInto: null, mergedAt: null, mergedIntoTitle: null, mergedFrom: [], attempts: 1, progress: null, stopped: null, holding: null, waiting: null,
    deployWaits: false, closing: null, deployHeld: false, holdPending: false, orderActive: false, seconds: null, spans: [], createdAt: NOW - 4_000, doneAt: null,
    ...over
  };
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

async function open(viewport: (typeof WIDTHS)[number], over: Partial<TodoItem> = {}): Promise<BrowserContext> {
  const context = await browser!.newContext({ viewport: { width: viewport.width, height: viewport.height }, isMobile: viewport.phone, hasTouch: viewport.phone, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route(/\/api\/todos(\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return await route.continue();

    const board = (await (await route.fetch()).json()) as TodoBoard;

    await route.fulfill({ json: { ...board, queue: [item(over)] } });
  });
  // The item's worker as the agency lists it, so its select names it as chosen.
  await context.route(/\/api\/agents(\?|$)/, async (route) => {
    const list = (await (await route.fetch()).json()) as AgentList;
    const worker = item(over).worker!;

    await route.fulfill({ json: { ...list, agents: [...list.agents, { name: worker, kind: "repository", label: worker, path: `/srv/checkouts/${worker}` }] } });
  });
  await context.route(new RegExp(`/api/todos/${ITEM}$`), (route) => route.fulfill({ json: item(over) }));
  await context.route(new RegExp(`/api/todos/${ITEM}/approvals$`), (route) => route.fulfill({ json: APPROVALS }));
  await context.route(new RegExp(`/api/todos/${ITEM}/(notes|reports|reviews)$`), (route) => route.fulfill({ json: [] }));
  await context.route(new RegExp(`/api/todos/${ITEM}/talk$`), (route) => route.fulfill({ json: { turns: [], answering: false, unanswered: null } }));
  await context.route(new RegExp(`/api/todos/${ITEM}/work-order$`), (route) => route.fulfill({ json: null }));

  return context;
}

// The boxes the layout is read from, each as the browser drew it.
async function boxes(page: Page) {
  const dialog = page.getByRole("dialog").filter({ hasText: "item-title" }).last();

  // The approval line stands once the approvals are read: no cell waits as a bar any more.
  await dialog.locator('[data-approval-cell="approve"]').getByText("agent-a").waitFor({ timeout: 30_000 });

  return await dialog.evaluate((root) => {
    const rect = (selector: string) => {
      const found = [...root.querySelectorAll(selector)].find((one) => (one as HTMLElement).offsetParent !== null);
      const box = found?.getBoundingClientRect();

      return box === undefined ? null : { top: box.top, bottom: box.bottom, left: box.left, right: box.right, height: box.height };
    };
    const closeBox = rect("[data-item-close]");

    return {
      dialog: root.getBoundingClientRect().height,
      title: rect("[data-item-title]")!,
      state: rect("[data-item-state]")!,
      form: rect("[data-item-form]")!,
      approvals: rect("[data-item-approvals]")!,
      runLog: rect("[data-item-run-log]")!,
      close: closeBox,
      body: (root.querySelector("[data-item-body]") as HTMLElement).clientHeight,
      formFields: root.querySelectorAll("[data-item-form] [data-pair]").length
    };
  });
}

describe.skipIf(!origin || !touchReady())("the TODO modal as an approval document", () => {
  for (const viewport of WIDTHS) {
    test(`the title stands alone, the form block holds the approval line, and the content keeps the height, ${viewport.width}px wide`, async () => {
      const context = await open(viewport);

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/?todo=${ITEM}`, { waitUntil: "load" });

        const drawn = await boxes(page);
        const dialog = page.getByRole("dialog").filter({ hasText: "item-title" }).last();

        // The close mark stands on a row of its own above the title, and no chip beside the title: the state stands on
        // a line of its own under it.
        expect(drawn.title.top).toBeGreaterThanOrEqual(drawn.close!.bottom);
        expect(drawn.state.top).toBeGreaterThanOrEqual(drawn.title.bottom);
        // The approval line names who asked, who recommended and who approved.
        expect(await dialog.locator("[data-approval-cell]").evaluateAll((all) => all.map((one) => one.getAttribute("data-approval-cell")))).toEqual(["request", "recommend", "approve"]);
        expect(await dialog.locator('[data-approval-cell="request"]').innerText()).toContain("requester-a");
        expect(await dialog.locator('[data-approval-cell="recommend"]').innerText()).toContain("agent-b");
        // Every word of the box reads at 4.5:1 or better, the names in their tinted cells among them.
        const ratios = await contrast(page, "[data-item-form] [data-approval-cell] span:not(:has(span)), [data-item-form] dt, [data-item-form] dd span:not(:has(*))");

        expect(ratios.filter((one) => one.ratio < 4.5)).toEqual([]);

        if (!viewport.phone) {
          // Under the state, the run log at the left and the form block beside it on one row, the approval line's box
          // at the block's left, and the block carrying the assignment.
          expect(drawn.runLog.top).toBeGreaterThanOrEqual(drawn.state.bottom);
          expect(Math.abs(drawn.form.top - drawn.runLog.top)).toBeLessThanOrEqual(1);
          expect(drawn.form.left).toBeGreaterThanOrEqual(drawn.runLog.right);
          expect(Math.abs(drawn.approvals.left - drawn.form.left)).toBeLessThanOrEqual(1);
          // The run log and the block's boxes stand as one even row, as tall as the tallest of them.
          expect(Math.abs(drawn.runLog.height - drawn.form.height)).toBeLessThanOrEqual(1);
          expect(Math.abs(drawn.approvals.height - drawn.form.height)).toBeLessThanOrEqual(1);
          expect(drawn.formFields).toBe(4);
        } else {
          // The run log stands under the state and the box under it with its approval line alone; the assignment heads
          // the control tab.
          expect(drawn.runLog.top).toBeGreaterThanOrEqual(drawn.state.bottom);
          expect(drawn.form.top).toBeGreaterThanOrEqual(drawn.runLog.bottom);
          expect(drawn.formFields).toBe(0);
          await dialog.getByRole("tab", { name: wording("todo.label.control"), exact: true }).click();
          await dialog.locator('[data-pair="worker"]').waitFor({ timeout: 10_000 });
          expect(await dialog.locator("[data-pair]").evaluateAll((all) => all.map((one) => one.getAttribute("data-pair")))).toEqual(["agent", "worker", "model", "priority"]);
        }

        // The content keeps most of the dialog's height.
        expect(drawn.body / drawn.dialog).toBeGreaterThanOrEqual(viewport.content);
      } finally {
        await context.close();
      }
    }, 60_000);
  }

  test("a long agent or repository name wraps in its cell and is never cut, 1280px wide", async () => {
    const context = await open(WIDTHS[0], { agent: "agent-with-a-rather-long-registered-name-for-testing", worker: "worker-with-a-rather-long-repository-name" });

    try {
      const page = await context.newPage();

      await page.goto(`${origin}/?todo=${ITEM}`, { waitUntil: "load" });
      await boxes(page);

      const dialog = page.getByRole("dialog").filter({ hasText: "item-title" }).last();

      await dialog.locator('[data-item-form] [data-pair="worker"]').getByText("worker-with-a-rather-long-repository-name").waitFor({ timeout: 10_000 });
      const kept = await dialog.locator("[data-item-form]").evaluate((form) => {
        const box = form.getBoundingClientRect();
        const leaves = [...form.querySelectorAll("*")].filter((one) => one.children.length === 0 && one.getBoundingClientRect().width > 0) as HTMLElement[];

        return {
          cut: leaves.filter((one) => one.scrollWidth > one.clientWidth + 1 && getComputedStyle(one).overflow !== "visible").map((one) => one.textContent),
          outside: leaves.filter((one) => one.getBoundingClientRect().right > box.right + 0.5).map((one) => one.textContent)
        };
      });

      expect(kept).toEqual({ cut: [], outside: [] });
    } finally {
      await context.close();
    }
  }, 60_000);
});
