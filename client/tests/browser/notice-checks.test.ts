import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";
import { withPlace } from "../support/item-place";

import type { Browser, BrowserContext, Locator, Page } from "playwright-core";
import type { JobQuestion, OwnerChat, OwnerCheck, TodoItem } from "../../apps/web/shared/types";

// The checks a supervisor left to the owner on items whose work is done, in the side panel's notices tab (docs/web.md,
// 「The side panel」): they stand under their own heading, each its words and its item's number and title, count on
// the tab, and one he marks done leaves at once, the console asking for that item's check alone to be taken off; the
// heading's button marks every one shown done in one request. At a
// desk's width, the panel beside the page, and a phone's, the drawer its top bar opens with its notices tab pressed;
// the phone's width holds every row and its button with nothing reaching past the screen. Each row shows its own number,
// its item as a link that opens the item's job window, and a reply that opens the reader's own room with the notice's
// line at the head of the box and the keyboard after it.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up, and serves
// the questions and the checks through the page's own routes.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "notice-checks", password: "fixture-password-5172" };
const WIDTHS = [
  { width: 1280, height: 900, phone: false },
  { width: 360, height: 780, phone: true }
] as const;
// How long a step the page takes on its own is waited for.
const STEP_MS = 30_000;
const CHECKS: OwnerCheck[] = [
  { id: 4695, title: "store detail screen", check: "Look at the values the store injects, one by one." },
  { id: 4693, title: "node install", check: "Run the install line on the machine and see the node come up." }
];

let browser: Browser | null = null;
let cookie = "";

beforeAll(async () => {
  if (!origin || !touchReady()) return;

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

// The notices tab as the width draws it: beside the page, its tab pressed, or the drawer the top bar opens — standing
// on the tab as it was left — with its notices tab pressed for the checks. A press made before the page's handlers
// land is lost, so each is asked for again a bounded number of times.
async function noticesTab(page: Page, phone: boolean): Promise<Locator> {
  const checks = page.locator("[data-owner-checks]:visible");

  for (let tries = 0; tries < 3 && !(await checks.isVisible()); tries += 1) {
    const tab = page.getByRole("tab", { name: wording("side.label.notices") }).filter({ visible: true }).first();

    // The drawer is opened where its tabs do not stand; another dialog, a question's card in the room, is no drawer.
    if (phone && !(await tab.isVisible())) {
      const opener = page.getByRole("button", { name: wording("todo.action.open_todo") }).first();

      await opener.waitFor({ timeout: STEP_MS });
      await opener.click();
    }

    await tab.waitFor({ timeout: STEP_MS });
    await tab.click();

    await checks.waitFor({ timeout: 5_000 }).catch(() => undefined);
  }

  await checks.waitFor({ timeout: STEP_MS });

  return checks;
}

// A browser on the width, signed in as the fixture account.
async function signedIn(viewport: (typeof WIDTHS)[number]): Promise<BrowserContext> {
  const context = await browser!.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    isMobile: viewport.phone,
    hasTouch: viewport.phone,
    serviceWorkers: "block",
    reducedMotion: "reduce"
  });
  const at = cookie.indexOf("=");

  await context.addCookies([
    { name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! },
    { name: "console_auto_translate", value: "false", url: origin! }
  ]);

  return context;
}

describe("the checks left to the owner in the notices tab", () => {
  for (const viewport of WIDTHS) {
    test(`stand under their heading and leave once marked done at ${viewport.width}px`, async () => {
      if (!origin || !touchReady()) return;

      const context = await signedIn(viewport);
      const marked: number[] = [];

      await context.route(/\/api\/questions(\?|$)/, async (route) => {
        if (route.request().method() !== "GET") return await route.continue();
        await route.fulfill({ json: [] });
      });
      await context.route(/\/api\/todos\/checks(\?|$)/, (route) =>
        route.fulfill({ json: CHECKS.filter((check) => !marked.includes(check.id)) })
      );
      await context.route(/\/api\/todos(\?|$)/, async (route) => {
        const body = route.request().postDataJSON() as { action?: string; id?: number } | null;

        if (route.request().method() !== "POST" || body?.action !== "checked") return await route.continue();

        marked.push(body.id!);
        await route.fulfill({ json: { ok: true } });
      });

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/`, { waitUntil: "load" });

        const checks = await noticesTab(page, viewport.phone);

        expect((await checks.getByRole("heading").innerText()).trim()).toBe(wording("side.label.check"));

        const rows = checks.locator("[data-owner-check]");

        expect(await rows.count()).toBe(2);
        expect(await rows.first().innerText()).toContain(CHECKS[0]!.check);
        expect(await rows.first().innerText()).toContain(`#${CHECKS[0]!.id} ${CHECKS[0]!.title}`);

        // Every row and its button stand inside the screen's width; nothing reaches past it.
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);

        const button = rows.first().locator("[data-owner-check-done]");

        // The drawer slides in from the screen's edge, so its button stands inside the screen once it has come to rest.
        await page.waitForFunction(
          (id) => {
            const shown = [...document.querySelectorAll(`[data-owner-check="${id}"] [data-owner-check-done]`)]
              .map((one) => one.getBoundingClientRect())
              .find((box) => box.width > 0);

            return shown !== undefined && shown.left >= 0 && shown.right <= window.innerWidth;
          },
          CHECKS[0]!.id,
          { timeout: STEP_MS }
        );
        expect(await button.getAttribute("aria-label")).toBe(wording("side.aria.check_done", { id: CHECKS[0]!.id }));

        if (viewport.phone) await button.tap();
        else await button.click();

        await page.waitForFunction(
          (id) => document.querySelector(`[data-owner-check="${id}"]`) === null,
          CHECKS[0]!.id,
          { timeout: STEP_MS }
        );

        expect(marked).toEqual([CHECKS[0]!.id]);
        expect(await checks.locator("[data-owner-check]").count()).toBe(1);
        expect(await checks.locator("[data-owner-check]").first().innerText()).toContain(CHECKS[1]!.check);
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`all leave in one request from the panel head's button at ${viewport.width}px`, async () => {
      if (!origin || !touchReady()) return;

      const context = await signedIn(viewport);
      const asked: unknown[] = [];

      await context.route(/\/api\/questions(\?|$)/, async (route) => {
        if (route.request().method() !== "GET") return await route.continue();
        await route.fulfill({ json: [] });
      });
      await context.route(/\/api\/todos\/checks(\?|$)/, async (route) => {
        if (route.request().method() !== "POST") return await route.fulfill({ json: asked.length === 0 ? CHECKS : [] });

        asked.push(route.request().postDataJSON());
        await route.fulfill({ json: { cleared: CHECKS.length } });
      });

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/`, { waitUntil: "load" });

        const checks = await noticesTab(page, viewport.phone);
        const button = page.locator("[data-owner-checks-done-all]:visible").last();

        expect((await button.innerText()).trim()).toBe(wording("side.action.check_done_all"));
        await page.waitForFunction(
          () => {
            const shown = [...document.querySelectorAll("[data-owner-checks-done-all]")]
              .map((one) => one.getBoundingClientRect())
              .find((box) => box.width > 0);

            return shown !== undefined && shown.left >= 0 && shown.right <= window.innerWidth;
          },
          null,
          { timeout: STEP_MS }
        );
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);

        // The button shares the read-all button's line, after it, ending where the rows' buttons end.
        const readAll = (await page.locator("[data-notice-read-all]:visible").last().boundingBox())!;
        const box = (await button.boundingBox())!;
        const row = (await checks.locator("[data-owner-check-done]").first().boundingBox())!;

        expect(Math.abs(readAll.y + readAll.height / 2 - (box.y + box.height / 2))).toBeLessThanOrEqual(1);
        expect(readAll.x + readAll.width).toBeLessThanOrEqual(box.x);
        expect(box.height).toBe(row.height);
        expect(Math.abs(box.x + box.width - (row.x + row.width))).toBeLessThanOrEqual(1);

        await press(button, viewport.phone);
        await page.getByText(wording("side.message.check_done_all", { n: CHECKS.length })).first().waitFor({ timeout: STEP_MS });
        await page.waitForFunction(() => document.querySelector("[data-owner-check]") === null, null, { timeout: STEP_MS });

        expect(asked).toEqual([{ ids: CHECKS.map((check) => check.id) }]);
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});

const NOW = Math.floor(Date.now() / 1000);
// A question put to the reader by a job on the second check's item.
const QUESTION: JobQuestion = {
  id: 81,
  todoId: 4693,
  asker: "job-1",
  answerer: null,
  question: "question-words",
  options: ["way-a", "way-b"],
  recommended: 0,
  recommendation: null,
  why: "Both work.",
  askedAt: NOW - 60,
  dueAt: NOW + 3_600,
  chosen: null,
  answer: null,
  pausedLeft: null,
  settledAt: null,
  settledBy: null
};

// The item a check stands on, as the job window reads it.
function itemOf(check: OwnerCheck): TodoItem {
  return withPlace({
    id: check.id,
    title: check.title,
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
    priority: 0,
    position: 0,
    status: "done",
    model: null,
    agent: null,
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
    createdAt: NOW - 120,
    doneAt: NOW - 60
  });
}

// A browser on the width with the checks served and the reader's own room named, the room the console answers for the
// account standing in for it where the account service names none.
async function replyContext(viewport: (typeof WIDTHS)[number], room: { id: number | null }): Promise<BrowserContext> {
  const context = await signedIn(viewport);

  await context.route(/\/api\/questions(\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return await route.continue();
    await route.fulfill({ json: [QUESTION] });
  });
  await context.route(/\/api\/todos\/checks(\?|$)/, (route) => route.fulfill({ json: CHECKS }));
  await context.route(/\/api\/todos\/\d+$/, (route) => {
    const id = Number(new URL(route.request().url()).pathname.split("/").at(-1));
    const check = CHECKS.find((one) => one.id === id);

    return check === undefined ? route.continue() : route.fulfill({ json: itemOf(check) });
  });
  await context.route(/\/api\/todos\/\d+\/reports$/, (route) => route.fulfill({ json: [] }));
  await context.route(/\/api\/owner(\?|$)/, async (route) => {
    const owner = (await (await route.fetch()).json()) as OwnerChat;
    const questionRoom = owner.questionRoom ?? owner.chatId;

    room.id = questionRoom;
    await route.fulfill({ json: { ...owner, questionRoom } });
  });

  return context;
}

async function press(target: Locator, phone: boolean): Promise<void> {
  if (phone) await target.tap();
  else await target.click();
}

describe("a notice's number, item link and reply", () => {
  for (const viewport of WIDTHS) {
    test(`name the notice, open its item and seed the owner's box at ${viewport.width}px`, async () => {
      if (!origin || !touchReady()) return;

      const room: { id: number | null } = { id: null };
      const context = await replyContext(viewport, room);
      const check = CHECKS[0]!;
      const line = `${wording("side.message.reply_check", { id: check.id })} `;
      const asked = `${wording("side.message.reply_question", { id: QUESTION.id })} `;

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/`, { waitUntil: "load" });

        const row = (await noticesTab(page, viewport.phone)).locator(`[data-owner-check="${check.id}"]`);

        expect((await row.locator("[data-notice-number]").innerText()).trim()).toBe(wording("side.label.check_number", { id: check.id }));
        expect((await row.locator("[data-notice-item]").innerText()).trim()).toBe(`#${check.id} ${check.title}`);

        // A question names itself by its own number and links the item that asked it.
        const question = page.locator(`[data-owner-question="${QUESTION.id}"]:visible`);

        expect((await question.locator("[data-notice-number]").innerText()).trim()).toBe(wording("side.label.question_number", { id: QUESTION.id }));
        expect((await question.locator("[data-notice-item]").innerText()).trim()).toBe(`#${QUESTION.todoId}`);
        expect(await question.locator("[data-notice-reply]").getAttribute("aria-label")).toBe(
          wording("side.aria.reply_question", { id: QUESTION.id })
        );

        const reply = row.locator("[data-notice-reply]");

        expect(await reply.getAttribute("aria-label")).toBe(wording("side.aria.reply_check", { id: check.id }));
        await page.waitForFunction(
          (id) => {
            const shown = [...document.querySelectorAll(`[data-owner-check="${id}"] [data-notice-reply]`)]
              .map((one) => one.getBoundingClientRect())
              .find((box) => box.width > 0);

            return shown !== undefined && shown.left >= 0 && shown.right <= window.innerWidth;
          },
          check.id,
          { timeout: STEP_MS }
        );
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
        await page.waitForFunction(() => document.querySelector("[data-owner-check] [data-notice-reply]:not([disabled])") !== null, null, {
          timeout: STEP_MS
        });

        // The reply opens the owner's room with the notice's line at the head of the box, the keyboard after it.
        await press(reply, viewport.phone);
        await page.waitForURL((url) => room.id !== null && url.pathname.endsWith(`/rooms/${room.id}`), { timeout: STEP_MS });

        const box = page.locator("[data-screen-foot] [data-composer-words]").first();

        await box.waitFor({ timeout: STEP_MS });
        await page.waitForFunction(
          (seeded) => {
            const area = document.querySelector<HTMLElement>("[data-screen-foot] [data-composer-words]");
            const caret = window.getSelection();

            return (
              area !== null &&
              area.innerText.startsWith(seeded) &&
              document.activeElement === area &&
              caret !== null &&
              caret.isCollapsed &&
              area.contains(caret.focusNode)
            );
          },
          line,
          { timeout: STEP_MS }
        );
        expect(await box.innerText()).toBe(line);

        // The drawer a phone's reply was made in closes for the room, and is opened again once it has gone.
        const settled = async (): Promise<void> => {
          if (viewport.phone) await page.locator("[data-owner-checks]:visible").waitFor({ state: "detached", timeout: STEP_MS });
        };

        await settled();

        // A reply pressed in the room, its box standing, puts the question's line ahead of what the box holds.
        const again = (await noticesTab(page, viewport.phone)).page().locator(`[data-owner-question="${QUESTION.id}"]:visible [data-notice-reply]`);

        await press(again, viewport.phone);
        await page.waitForFunction(
          (seeded) => {
            const area = document.querySelector<HTMLElement>("[data-screen-foot] [data-composer-words]");

            return area !== null && area.innerText === seeded && document.activeElement === area;
          },
          `${asked}${line}`,
          { timeout: STEP_MS }
        );
        await settled();

        // The item line opens the item's job window, the panel turned to TODO for it.
        const item = (await noticesTab(page, viewport.phone)).locator(`[data-owner-check="${check.id}"] [data-notice-item]`);

        await press(item, viewport.phone);
        await page.waitForURL((url) => url.searchParams.get("todo") === String(check.id), { timeout: STEP_MS });
        await page
          .locator('[role="dialog"][data-state="open"]')
          .filter({ hasText: check.title })
          .last()
          .waitFor({ timeout: STEP_MS });
        expect(
          await page.evaluate(
            (todo) => [...document.querySelectorAll('[role="tab"][aria-selected="true"]')].some((tab) => tab.textContent?.trim() === todo),
            wording("side.label.todo")
          )
        ).toBe(true);
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
