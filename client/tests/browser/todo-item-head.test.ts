import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { contrast } from "./contrast";
import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";
import { withPlace } from "../support/item-place";

import type { Browser, BrowserContext, Locator, Page } from "playwright-core";
import type { AgentList, TodoApproval, TodoBoard, TodoItem } from "../../apps/web/shared/types";

// The TODO modal's head as the browser lays it out (docs/web.md, the TODO modal): under the title and the state, the run
// log's line and then one wrapping line of names and values, with no box round any of them and every name written the
// same way; on a narrow sheet the approval line's pairs alone, the assignment heading the manage tab; the content
// keeping most of the dialog's height, and the recommendation saying what it is to a pointer and to a finger.
// What each approval pair says is the domain's own test; here it is only seen drawn.
// It drives the console tests/support/browser-console.ts stands up, serving what each place reads through the page's
// own routes; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "todo-item-head", password: "fixture-password-3767" };
const ITEM = 3767;
const NOW = Math.floor(Date.now() / 1000);
// The share of the dialog's height the content keeps at least, at each width.
const WIDTHS = [
  { width: 1024, height: 900, phone: false, content: 0.6 },
  { width: 1280, height: 900, phone: false, content: 0.6 },
  { width: 360, height: 780, phone: true, content: 0.4 }
] as const;
const APPROVAL_PAIRS = ["request", "recommend", "approve"];
const ASSIGNMENT_PAIRS = ["agent", "worker", "model", "priority"];

const BRIEF = ["Fix the layout of the modal.", "", ...Array.from({ length: 60 }, (_, index) => `- Line ${index + 1} of the brief.`)].join("\n");
const APPROVAL: TodoApproval = { id: 2, kind: "approval", caller: "agent-a", at: NOW - 3_000 };
const RECOMMENDATION: TodoApproval = { id: 1, kind: "recommendation", caller: "agent-b", at: NOW - 3_500 };

function item(over: Partial<TodoItem> = {}): TodoItem {
  return withPlace({
    id: ITEM, title: "item-title of a fairly ordinary length for a request", instruction: BRIEF, goal: null, background: null, conversation: [], requester: "requester-a", requesterId: null, chatId: null, approved: true,
    awaitingApproval: false, recommended: true, done: false, worker: "worker-b", priority: 3, position: 0, status: "open", model: null, agent: "agent-a", ranOn: null, note: null,
    reports: [], unfinished: null, rejections: 0,
    unfinishedResolvedAt: null, unfinishedResolution: null, heldAt: null, heldReason: null, dropReason: null, heldKind: null, noticesOff: null,
    mergedInto: null, mergedAt: null, mergedIntoTitle: null, mergedFrom: [], attempts: 1, stopped: null, holding: null, waiting: null,
    deployWaits: false, orderActive: false, seconds: null, spans: [], createdAt: NOW - 4_000, doneAt: null,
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

async function open(viewport: (typeof WIDTHS)[number], over: Partial<TodoItem> = {}): Promise<BrowserContext> {
  const context = await browser!.newContext({ viewport: { width: viewport.width, height: viewport.height }, isMobile: viewport.phone, hasTouch: viewport.phone, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");
  const approvals = item(over).recommended ? [APPROVAL, RECOMMENDATION] : [APPROVAL];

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
  await context.route(new RegExp(`/api/todos/${ITEM}/approvals$`), (route) => route.fulfill({ json: approvals }));
  await context.route(new RegExp(`/api/todos/${ITEM}/(notes|reports|reviews)$`), (route) => route.fulfill({ json: [] }));
  await context.route(new RegExp(`/api/todos/${ITEM}/talk$`), (route) => route.fulfill({ json: { messages: [], answering: false, unanswered: null } }));

  return context;
}

// The item's dialog, once its approvals and runs are read, so nothing in the head still waits as a bar or moves.
async function dialogOf(page: Page): Promise<Locator> {
  await page.goto(`${origin}/?todo=${ITEM}`, { waitUntil: "load" });

  const dialog = page.getByRole("dialog").filter({ hasText: "item-title" }).last();

  await dialog.locator('[data-pair="approve"]').getByText("agent-a").waitFor({ timeout: 30_000 });
  await dialog.locator("[data-item-job-waiting]").waitFor({ state: "detached", timeout: 30_000 });

  return dialog;
}

const pairsIn = async (within: Locator) => await within.locator("[data-pair]").evaluateAll((all) => all.map((one) => one.getAttribute("data-pair")));

async function drawn(dialog: Locator) {
  return await dialog.evaluate((root) => {
    const facts = root.querySelector("[data-item-facts]") as HTMLElement;
    const runLog = facts.querySelector("[data-item-run-log]")!;
    const approvals = facts.querySelector("[data-item-approvals]")!;
    const assignment = facts.querySelector('[data-pair="agent"]')?.closest("dl") ?? null;
    const framed = [runLog, approvals, ...(assignment === null ? [] : [assignment])].filter((one) => {
      const style = getComputedStyle(one);

      return [style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth].some((width) => parseFloat(width) > 0);
    });
    const names = [...facts.querySelectorAll("dt")].map((one) => {
      const style = getComputedStyle(one);

      return `${style.fontSize} ${style.color} ${style.backgroundColor}`;
    });

    return {
      framed: framed.length,
      nameStyles: new Set(names).size,
      names: names.length,
      stateBottom: root.querySelector("[data-item-state]")!.getBoundingClientRect().bottom,
      runLog: runLog.getBoundingClientRect().toJSON() as DOMRect,
      pairsTop: approvals.parentElement!.getBoundingClientRect().top,
      // How far the head's facts run past the width they stand in.
      overflow: facts.scrollWidth - facts.clientWidth,
      content: (root.querySelector("[data-item-body]") as HTMLElement).clientHeight / root.getBoundingClientRect().height
    };
  });
}

describe.skipIf(!origin || !touchReady())("the TODO modal's head", () => {
  for (const viewport of WIDTHS) {
    test(`reads as one head with no box round its facts, and the content keeps the height, ${viewport.width}px wide`, async () => {
      const context = await open(viewport);

      try {
        const page = await context.newPage();
        const dialog = await dialogOf(page);
        const facts = dialog.locator("[data-item-facts]");
        const head = viewport.phone ? APPROVAL_PAIRS : [...APPROVAL_PAIRS, ...ASSIGNMENT_PAIRS];

        expect(await pairsIn(facts)).toEqual(head);
        expect(await facts.locator('[data-pair="request"]').innerText()).toContain("requester-a");
        expect(await facts.locator('[data-pair="recommend"]').innerText()).toContain("agent-b");

        const read = await drawn(dialog);

        expect(read.framed).toBe(0);
        // The run log's name and every pair's are written alike.
        expect(read.names).toBe(head.length + 1);
        expect(read.nameStyles).toBe(1);
        expect(read.runLog.top).toBeGreaterThanOrEqual(read.stateBottom);
        expect(read.pairsTop).toBeGreaterThanOrEqual(read.runLog.bottom);
        expect(read.overflow).toBe(0);
        expect(read.content).toBeGreaterThanOrEqual(viewport.content);

        const ratios = await contrast(page, "[data-item-facts] dt, [data-item-facts] span:not(:has(*))");

        expect(ratios.filter((one) => one.ratio < 4.5)).toEqual([]);

        if (viewport.phone) {
          await dialog.getByRole("tab", { name: wording("todo.label.control"), exact: true }).click();
          await dialog.locator('[data-pair="worker"]').waitFor({ timeout: 10_000 });
          expect(await pairsIn(dialog)).toEqual([...APPROVAL_PAIRS, ...ASSIGNMENT_PAIRS]);
        }
      } finally {
        await context.close();
      }
    }, 60_000);
  }

  for (const viewport of [WIDTHS[1], WIDTHS[2]]) {
    test(`the recommendation says it is not an approval, ${viewport.width}px wide`, async () => {
      const context = await open(viewport);

      try {
        const page = await context.newPage();

        await dialogOf(page);

        const pair = page.locator('[data-item-facts] [data-pair="recommend"]');

        if (viewport.phone) await pair.tap();
        else await pair.hover();

        await page.getByRole("tooltip").filter({ hasText: wording("todo.label.approval_recommended_tip") }).waitFor({ timeout: 10_000 });
      } finally {
        await context.close();
      }
    }, 60_000);
  }

  test("an item nobody recommended stands no recommendation pair, 1280px wide", async () => {
    const context = await open(WIDTHS[1], { recommended: false });

    try {
      const dialog = await dialogOf(await context.newPage());

      expect(await pairsIn(dialog.locator("[data-item-facts]"))).toEqual(["request", "approve", ...ASSIGNMENT_PAIRS]);
    } finally {
      await context.close();
    }
  }, 60_000);

  // The narrowest wide dialog, where the head has the least room for them.
  test("a long agent or repository name is never cut or drawn past the dialog, 1024px wide", async () => {
    const agent = "agent-with-a-rather-long-registered-name-for-testing";
    const worker = "worker-with-a-rather-long-repository-name";
    const context = await open(WIDTHS[0], { agent, worker });

    try {
      const dialog = await dialogOf(await context.newPage());
      const facts = dialog.locator("[data-item-facts]");

      await facts.locator('[data-pair="worker"]').getByText(worker).waitFor({ timeout: 10_000 });
      expect(await facts.locator('[data-pair="agent"]').innerText()).toContain(agent);

      const kept = await facts.evaluate((head) => {
        const edge = head.closest('[role="dialog"]')!.getBoundingClientRect().right;
        const leaves = [...head.querySelectorAll("*")].filter((one) => one.children.length === 0 && one.getBoundingClientRect().width > 0) as HTMLElement[];

        return {
          cut: leaves.filter((one) => one.scrollWidth > one.clientWidth + 1 && getComputedStyle(one).overflow !== "visible").map((one) => one.textContent),
          outside: leaves.filter((one) => one.getBoundingClientRect().right > edge + 0.5).map((one) => one.textContent)
        };
      });

      expect(kept).toEqual({ cut: [], outside: [] });
    } finally {
      await context.close();
    }
  }, 60_000);
});
