import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { withPlace } from "../support/item-place";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, BrowserContext, Page } from "playwright-core";
import type { JobQuestion } from "../../apps/web/shared/types";

// An answer given in the questions window (docs/web.md, 「The questions window」): a choice or the reader's own words go
// to the job service and the question leaves the window at once. The questions and the items they belong to are fixtures
// served through the page's own routes; the console around them is the one given in BMO_CONSOLE_TEST_URL, which
// tests/support/browser-console.ts stands up. The window stands for the owner's login alone, so the file signs in as the
// harness's first account. The suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "agent-topbar", password: "fixture-password-1558" };
const WINDOW = "section[role=dialog][aria-modal=false]";
// The room's own foot, not the typing band that wears the same mark.
const FOOT = "[data-screen-foot]:not([data-typing-band])";

let browser: Browser | null = null;
let cookie = "";
let owner = 0;

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ACCOUNT) });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  owner = ((await (await fetch(`${origin}/api/owner`, { headers: { cookie } })).json()) as { chatId: number | null }).chatId ?? 1;
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

const now = Math.floor(Date.now() / 1000);

function asked(id: number, todoId: number, over: Partial<JobQuestion> = {}): JobQuestion {
  return {
    id,
    todoId,
    asker: "agent-a",
    answerer: null,
    question: `Which storage should item ${todoId} keep its index in?`,
    options: ["Keep the index in the service's own table", "Move the index to the shared cache", "Drop the index and read the rows each time"],
    recommended: 0,
    recommendation: null,
    why: "Moving it changes what every reader of the index waits on.",
    askedAt: now - 180 * id,
    dueAt: now + 3_600,
    chosen: null,
    answer: null,
    pausedLeft: null,
    settledAt: null,
    settledBy: null,
    ...over
  };
}

// What the routes stand: the questions waiting and what the page sent.
interface Stand {
  questions: JobQuestion[];
  sent: Record<string, unknown>[];
  // Whether the read after the next answer is served the list as it stood before it, as a read started before the
  // answer was written answers.
  staleAfterAnswer?: boolean;
  stale?: JobQuestion[] | null;
}

async function open(stand: Stand): Promise<BrowserContext> {
  const context = await browser!.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([
    { name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! },
    { name: "console_auto_translate", value: "false", url: origin! }
  ]);

  const api = (name: string) => (url: URL) => url.pathname.endsWith(`/api/${name}`);

  await context.route(api("questions"), async (route) => {
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON() as Record<string, unknown>;

      stand.sent.push(body);

      if (stand.staleAfterAnswer === true) {
        stand.staleAfterAnswer = false;
        stand.stale = stand.questions;
      }

      stand.questions = stand.questions.filter((question) => question.id !== body.id);

      return await route.fulfill({ json: { ok: true } });
    }

    const served = stand.stale ?? stand.questions;

    stand.stale = null;

    return await route.fulfill({ json: served });
  });
  await context.route(api("todos/items"), async (route) => {
    const ids = (new URL(route.request().url()).searchParams.get("ids") ?? "").split(",").map(Number);

    await route.fulfill({
      json: ids.map((id) => withPlace({ id, title: `Keep the search index fresh for item ${id}`, instruction: "", requester: "owner", requesterId: null, chatId: null, approved: true, awaitingApproval: false, recommended: false, done: false, priority: 1, position: 0, status: "leased", model: null, agent: null, worker: "agent-a" }))
    });
  });

  return context;
}

async function openRoom(page: Page): Promise<void> {
  await page.goto(`${origin}/rooms/${owner}`, { waitUntil: "load" });
  await page.locator(FOOT).waitFor({ timeout: 60_000 });
}

const card = (page: Page, id: number) => page.locator(`section[aria-label="${wording("question.label.question", { id })}"]`);

describe.skipIf(!origin || !touchReady())("an answer to a question", () => {
  test("is sent, and takes the question off at once", async () => {
    const stand: Stand = { questions: [], sent: [] };
    const words = { todoId: 0, question: "Run this command on the node node-a?" };

    // Two questions asked with no item and the same words, told apart by their own numbers.
    stand.questions = [asked(11, 0, words), asked(12, 0, words)];
    stand.staleAfterAnswer = true;

    const context = await open(stand);
    const page = await context.newPage();

    try {
      await openRoom(page);
      await card(page, 11).waitFor({ timeout: 30_000 });
      expect(await card(page, 12).count()).toBe(1);

      // Answered with a choice: the read right after it still lists the question, which leaves all the same.
      await card(page, 11).getByRole("button", { name: /^1\. / }).click();
      await card(page, 11).getByRole("button", { name: wording("question.action.answer_with", { number: 1 }) }).click();
      await card(page, 11).waitFor({ state: "detached", timeout: 10_000 });
      expect(await card(page, 12).count()).toBe(1);

      // The last answered in its own words: the window goes.
      await card(page, 12).getByRole("textbox").fill("Run it once the build is idle");
      await card(page, 12).getByRole("button", { name: wording("question.action.answer_as_written") }).click();
      await page.locator(WINDOW).waitFor({ state: "detached", timeout: 10_000 });
      expect(stand.sent).toEqual([
        { id: 11, chosen: 0 },
        { id: 12, answer: "Run it once the build is idle" }
      ]);
    } finally {
      await context.close();
    }
  }, 120_000);
});
