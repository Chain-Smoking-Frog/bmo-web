import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { placeOf, withPlace } from "../support/item-place";

import type { Browser, BrowserContext, Page } from "playwright-core";
import type { ItemRuns, TodoBoard, TodoItem } from "../../apps/web/shared/types";
import type { Workspace, WorkspaceOverlaps } from "../../apps/web/shared/workspace";

// An item's workspace (docs/web.md, 「An item's workspace」): the dialog's progress tab shows the item's branch, its
// files, its diff, its dev server and the files another item at work changes too, with the merge that passes the job's
// last stage and the clean, each asking first; the board marks a row whose files another item changes, in error where
// git could not merge them. Every case runs at a phone's width and a desk's.
//
// It drives the console tests/support/browser-console.ts stands up, serving what the page reads through its own
// routes; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "todo-workspace", password: "fixture-password-4246" };
const [ITEM, OTHER, JOB] = [4246, 4247, 77];
const NOW = Math.floor(Date.now() / 1000);
const ADDRESS = "http://127.0.0.1:3999/";
const WIDTHS = [360, 1280] as const;

function item(): TodoItem {
  return withPlace({ goal: null, background: null, conversation: [],
    id: ITEM, title: "item-title", instruction: "item-instruction", requester: "Owner", requesterId: 42, chatId: 42, approved: true,
    awaitingApproval: false, recommended: false, done: false, place: placeOf(ITEM, "working", { job: JOB }), worker: "repo-a",
    priority: 1, position: 0, status: "leased", model: null, agent: "agent-a", ranOn: null, note: null, reports: [], unfinished: null,
    rejections: 0, unfinishedResolvedAt: null, unfinishedResolution: null, heldAt: null, heldReason: null, dropReason: null, heldKind: null,
    noticesOff: null, mergedInto: null, mergedAt: null, mergedIntoTitle: null, mergedFrom: [], attempts: 1,
    stopped: null, holding: null, waiting: null, deployWaits: false,
    orderActive: false, seconds: null, spans: [], createdAt: NOW - 3_600, doneAt: null
  });
}

const RUNS: ItemRuns = {
  attempts: 1, seconds: 600, ranOn: null, plan: [], latest: null, figures: null,
  jobs: [{ job: JOB, run: `job-${JOB}`, agent: "agent-a", state: "running", startedAt: NOW - 1_200, finishedAt: null, worked: null, waited: null }]
};

const PATCH = ["diff --git a/src/main.rs b/src/main.rs", "--- a/src/main.rs", "+++ b/src/main.rs", "@@ -1 +1,2 @@", " fn main() {}", "+fn helper() {}"].join("\n");

function workspace(): Workspace {
  return {
    itemId: ITEM,
    branch: `work/${ITEM}`,
    atWork: false,
    jobs: [{ id: JOB, state: "reviewing", workerName: "repo-a", lastStage: true }],
    overlaps: [{ repository: "repo-a", items: [ITEM, OTHER], files: ["src/main.rs"], clash: ["src/main.rs"] }],
    branches: [
      {
        repository: "repo-a",
        branch: `work/${ITEM}`,
        checkout: "repo-a-w1",
        path: "/srv/repo-a-w1",
        main: "main",
        ahead: 3,
        behind: 1,
        landed: false,
        files: [
          { path: "src/main.rs", added: 1, removed: 0, open: false },
          { path: "notes/a-very-long-file-name-that-has-to-break-inside-its-box-on-a-phone.md", added: null, removed: null, open: true }
        ],
        patch: PATCH,
        patchCut: false,
        devServer: { checkout: "repo-a-w1", running: true, addresses: [ADDRESS], log: "/srv/log", logTail: ["ready on 3999", "compiled"] }
      }
    ]
  };
}

const OVERLAPS: WorkspaceOverlaps = { overlaps: workspace().overlaps };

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

// Every write the page sends to the workspace routes, in order.
interface Sent {
  path: string;
  body: unknown;
}

async function open(width: number, sent: Sent[]): Promise<BrowserContext> {
  const context = await browser!.newContext({ viewport: { width, height: 900 }, serviceWorkers: "block", reducedMotion: "reduce", hasTouch: width < 640 });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route(/\/api\/todos(\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return await route.continue();

    const board = (await (await route.fetch()).json()) as TodoBoard;

    await route.fulfill({ json: { ...board, queue: [item()] } });
  });
  await context.route(new RegExp(`/api/todos/${ITEM}$`), (route) => route.fulfill({ json: item() }));
  await context.route(new RegExp(`/api/todos/${ITEM}/runs(\\?|$)`), (route) => route.fulfill({ json: RUNS }));
  await context.route(new RegExp(`/api/todos/${ITEM}/(notes|approvals|reports|reviews)$`), (route) => route.fulfill({ json: [] }));
  await context.route(new RegExp(`/api/todos/${ITEM}/talk$`), (route) => route.fulfill({ json: { messages: [], answering: false, unanswered: null } }));
  await context.route(new RegExp(`/api/todos/${ITEM}/workspace$`), (route) => route.fulfill({ json: workspace() }));
  await context.route(new RegExp(`/api/todos/${ITEM}/workspace/(merge|clean)$`), async (route) => {
    const request = route.request();

    sent.push({ path: new URL(request.url()).pathname.replace(/^.*\/api\//, "/api/"), body: request.postDataJSON() });
    await route.fulfill({ json: request.url().endsWith("merge") ? { state: "closing" } : { lines: [] } });
  });
  await context.route(/\/api\/workspace-overlaps$/, (route) => route.fulfill({ json: OVERLAPS }));

  return context;
}

async function openedItem(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();

  await page.goto(`${origin}/?todo=${ITEM}`, { waitUntil: "load" });

  const sheet = page.getByRole("dialog").filter({ hasText: "item-title" }).last();

  // An item opens on its progress, where the workspace stands (docs/web.md, the TODO modal's section).
  await sheet.getByRole("tab", { name: wording("todo.label.progress"), exact: true, selected: true }).first().waitFor({ timeout: 20_000 });
  await page.locator("[data-item-workspace]:visible [data-workspace-branch]").first().waitFor({ timeout: 20_000 });

  return page;
}

describe.skipIf(!origin || !touchReady())("an item's workspace", () => {
  for (const width of WIDTHS) {
    test(`shows the branch, its files, diff and dev server, and fits at ${width}px`, async () => {
      const context = await open(width, []);

      try {
        const page = await openedItem(context);
        const section = page.locator("[data-item-workspace]:visible").first();

        expect(await section.innerText()).toContain(`work/${ITEM}`);
        expect(await section.locator("[data-workspace-counts]").innerText()).toBe(wording("todo.label.workspace_counts", { main: "main", ahead: "3", behind: "1" }));
        expect(await section.locator("[data-workspace-files] li").count()).toBe(2);
        expect(await section.locator("[data-workspace-files]").innerText()).toContain(wording("todo.status.workspace_open"));
        expect(await section.locator("[data-workspace-address]").getAttribute("href")).toBe(ADDRESS);
        expect(await section.locator("[data-workspace-overlaps]").innerText()).toContain(`#${OTHER}`);

        // The diff opens on a press and is drawn as a highlighted diff, not as plain text.
        await section.locator("[data-workspace-diff] > button").click();
        await section.locator("[data-workspace-diff] pre").first().waitFor({ timeout: 10_000 });
        expect(await section.locator("[data-workspace-diff]").innerText()).toContain("fn helper() {}");

        // The dev server's last lines open the same way, in the code viewer.
        await section.locator("[data-workspace-log] > button").click();
        await section.locator("[data-workspace-log] pre").first().waitFor({ timeout: 10_000 });
        expect(await section.locator("[data-workspace-log]").innerText()).toContain("ready on 3999");

        // Nothing in the section runs past the page's width, the long path and the diff included.
        const overflow = await section.evaluate((box) => {
          const right = box.getBoundingClientRect().right;
          const wide = [...box.querySelectorAll<HTMLElement>("*")].filter((one) => one.closest("pre") === null && one.getBoundingClientRect().right > right + 1);

          return { width: box.getBoundingClientRect().width, section: right - document.documentElement.clientWidth, wide: wide.length };
        });

        expect(overflow.width).toBeGreaterThan(0);
        expect(overflow.section).toBeLessThanOrEqual(0);
        expect(overflow.wide).toBe(0);

        // Both buttons sit inside the viewport and are tall enough for a finger.
        for (const button of [section.locator("[data-workspace-merge]"), section.locator("[data-workspace-clean]")]) {
          const box = (await button.boundingBox())!;

          expect(box.x + box.width).toBeLessThanOrEqual(width);
          expect(box.height).toBeGreaterThanOrEqual(28);
        }
      } finally {
        await context.close();
      }
    }, 60_000);

    test(`merges and cleans only after asking, at ${width}px`, async () => {
      const sent: Sent[] = [];
      const context = await open(width, sent);

      try {
        const page = await openedItem(context);
        const section = page.locator("[data-item-workspace]:visible").first();

        // Turned down, the question sends nothing.
        await section.locator("[data-workspace-merge]").click();

        const question = page.getByRole("alertdialog").or(page.getByRole("dialog").filter({ hasText: wording("todo.message.workspace_merge_question") })).last();

        await question.getByText(wording("todo.message.workspace_merge_question")).waitFor({ timeout: 10_000 });
        await page.keyboard.press("Escape");
        await question.waitFor({ state: "hidden", timeout: 10_000 });
        expect(sent).toEqual([]);

        await section.locator("[data-workspace-merge]").click();

        const merged = page.waitForResponse((answer) => answer.url().endsWith("/workspace/merge"), { timeout: 10_000 });

        await question.getByRole("button", { name: wording("todo.action.workspace_merge"), exact: true }).click();
        await merged;
        expect(sent.length).toBe(1);
        expect(sent[0]).toEqual({ path: `/api/todos/${ITEM}/workspace/merge`, body: { jobId: JOB } });

        await section.locator("[data-workspace-clean]").click();

        const cleaning = page.getByRole("alertdialog").or(page.getByRole("dialog").filter({ hasText: wording("todo.message.workspace_clean_question") })).last();

        const cleaned = page.waitForResponse((answer) => answer.url().endsWith("/workspace/clean"), { timeout: 10_000 });

        await cleaning.getByRole("button", { name: wording("todo.action.workspace_clean"), exact: true }).click();
        await cleaned;
        expect(sent.length).toBe(2);
        expect(sent[1]!.path).toBe(`/api/todos/${ITEM}/workspace/clean`);
      } finally {
        await context.close();
      }
    }, 60_000);

    test(`a refused merge is told in the console's one message, at ${width}px`, async () => {
      const context = await open(width, []);

      try {
        // The agency refuses the pass: the job moved off its last stage meanwhile.
        await context.route(new RegExp(`/api/todos/${ITEM}/workspace/merge$`), (route) =>
          route.fulfill({ status: 409, json: { statusCode: 409, message: wording("todo.error.merge_not_reviewing") } })
        );

        const page = await openedItem(context);
        const section = page.locator("[data-item-workspace]:visible").first();

        await section.locator("[data-workspace-merge]").click();
        await page.getByRole("button", { name: wording("todo.action.workspace_merge"), exact: true }).last().click();

        const island = page.locator(".bmo-island");

        await island.waitFor({ state: "visible", timeout: 10_000 });
        expect(await island.innerText()).toContain(wording("todo.error.merge_not_reviewing"));
      } finally {
        await context.close();
      }
    }, 60_000);

    test(`the board marks a row whose files another item changes, at ${width}px`, async () => {
      const context = await open(width, []);

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/`, { waitUntil: "load" });

        const row = page.locator(`[data-todo-id="${ITEM}"]:visible`).first();

        if (!(await row.waitFor({ timeout: 10_000 }).then(() => true, () => false))) {
          await page.getByRole("button", { name: wording("todo.action.open_todo") }).click();
          await row.waitFor({ timeout: 10_000 });
        }

        const badge = row.locator("[data-item-overlap]");

        await badge.waitFor({ timeout: 20_000 });
        expect(await badge.innerText()).toBe(wording("todo.label.workspace_overlap_badge"));
        // Git could not merge the two branches, so the mark stands in the error colour.
        expect(await badge.getAttribute("class")).toContain("text-error");
      } finally {
        await context.close();
      }
    }, 60_000);
  }
});
