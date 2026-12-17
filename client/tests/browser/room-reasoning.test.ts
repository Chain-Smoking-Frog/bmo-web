import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, centreOf, fingerOn, touchReady } from "./touch";

import type { Browser, Page } from "playwright-core";
import type { ArchivedMessage } from "../../apps/web/shared/types";

// What a round at work says of itself while it works stands at the conversation's foot in the reasoning block,
// as no message (docs/web.md, 「What it is doing right now」): the round's own lines under the day's rows, the
// blank line and the draft of its answer left out, its words on the message column's line with no photo drawn,
// nothing of a message's own marks about it, standing while the round is at a tool and gone once it ends. Read at
// a desk's width and a phone's, the fold a finger reaches on the phone.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up, and
// serves the room's line and the stream through the page's own routes; the suite stands up no console, so there
// it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "room-reasoning", password: "fixture-password-4117" };
const OWNER_CHAT = 42;
const ROOM = 44;
const WIDTHS = [
  { width: 1280, height: 800, phone: false },
  { width: 360, height: 780, phone: true }
] as const;

const FIRST = 9_700;
const LINES = 12;
// A line with no space in it at all, which must break inside its box rather than run past the room.
const LONG = "x".repeat(180);
const KEPT = "reading the room's last three lines";
const DRAFT = "<<SEND: the answer is ready>>";

function lineOf(): ArchivedMessage[] {
  const now = Math.floor(Date.now() / 1000);

  return Array.from({ length: LINES }, (_, at) => ({
    chatId: ROOM,
    messageId: String(FIRST + at),
    senderId: at % 2 === 0 ? 7 : 1,
    senderName: at % 2 === 0 ? "person-b" : "owner",
    sentAt: now - 1_200 + at * 60,
    text: `words said in the room, line ${at + 1}`,
    imagePath: null,
    replyToMessageId: null
  }));
}

function progressOf(phase: string, said?: { text: string; before: number }[]): Record<string, unknown> {
  return {
    phase,
    tool: null,
    thinkingTokens: null,
    contextTokens: null,
    cacheReadTokens: null,
    requestId: null,
    spent: null,
    writtenTokens: null,
    actions: [],
    droppedActions: 0,
    droppedContext: 0,
    ...(said === undefined ? {} : { said })
  };
}

function frame(id: number, at: number, event: Record<string, unknown>): string {
  return `event: bot\ndata: ${JSON.stringify({ id, at, ...event })}\n\n`;
}

// The body one open of the stream hands, opening with the run's own id. The round starts and is at a tool with the
// lines it wrote, as a round that has said something stands live; the ending that takes the block away comes on the
// stream's next open, so the block is read standing before it goes.
function workingBody(): string {
  const now = Math.floor(Date.now() / 1000);
  const said = [{ text: KEPT, before: 1 }, { text: "   ", before: 2 }, { text: DRAFT, before: 3 }, { text: LONG, before: 4 }];

  return (
    `event: run\ndata: ${JSON.stringify({ run: "reasoning-run" })}\n\n` +
    frame(1, now, { type: "run-started", chatId: ROOM, messageId: null }) +
    frame(2, now, { type: "run-progress", chatId: ROOM, messageId: null, speaker: null, progress: progressOf("tool", said) })
  );
}

function endedBody(): string {
  return `event: run\ndata: ${JSON.stringify({ run: "reasoning-run" })}\n\n${frame(3, Math.floor(Date.now() / 1000) + 1, { type: "run-failed", chatId: ROOM, messageId: null, speaker: null })}`;
}

let browser: Browser | null = null;
let cookie = "";
const pages: Page[] = [];

// The tab is opened onto the room, and each body is handed on the stream's next open; an open past the last
// body is left waiting, so the round the frames left stands while it is read.
async function opened(bodies: string[], viewport: (typeof WIDTHS)[number], next: Promise<void> = Promise.resolve()): Promise<Page> {
  const context = await browser!.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    isMobile: viewport.phone,
    hasTouch: viewport.phone,
    serviceWorkers: "block",
    reducedMotion: "reduce",
    locale: "ko-KR"
  });
  const at = cookie.indexOf("=");
  let served = 0;

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route(/\/api\/control$/, (route) => route.fulfill({ json: { reachable: true, ownerChatId: OWNER_CHAT } }));
  await context.route(/\/api\/events(\?|$)/, async (route) => {
    const body = bodies[served];

    if (body === undefined) return;

    served += 1;
    if (served > 1) await next;
    await route.fulfill({ status: 200, contentType: "text/event-stream", body });
  });
  await context.route(new RegExp(`/api/rooms/${ROOM}/messages(\\?|$)`), (route) =>
    route.fulfill({ json: { messages: lineOf(), judgements: [], hasMore: false } })
  );
  await context.route(new RegExp(`/api/rooms/${ROOM}/members$`), (route) =>
    route.fulfill({ json: { members: [{ person: null, name: "person-b", status: null, account: null, inConsole: false, muted: null, supervisor: null }], chatMembers: "listed", entry: { letIn: false, takeOut: false } } })
  );

  const page = await context.newPage();

  pages.push(page);
  await page.goto(`${origin}/rooms/${ROOM}`, { waitUntil: "load" });
  await page.locator(`[data-message="m${FIRST + LINES - 1}"]`).waitFor({ timeout: 60_000 });
  await page.locator("form textarea").first().waitFor({ timeout: 60_000 });

  return page;
}

type Standing = {
  // The block's own words, as the browser drew them.
  words: string;
  // From the newest message's foot to the block's top.
  under: number;
  // How far the block's words stand from the bubble's line, and the room's edges.
  apart: number;
  overflow: number;
  // What of a message stands inside it.
  rows: number;
  bubbles: number;
  pictures: number;
  meta: number;
};

async function standing(page: Page): Promise<Standing> {
  await page.locator("[data-reasoning]").waitFor({ timeout: 30_000 });

  return await page.evaluate(() => {
    const block = document.querySelector<HTMLElement>("[data-reasoning]")!;
    const body = block.querySelector<HTMLElement>('[data-slot="body"]')!;
    const newest = [...document.querySelectorAll<HTMLElement>("[data-message]")].at(-1)!;
    const bubble = document.querySelector<HTMLElement>("[data-bubble]")!;
    let scroller: HTMLElement | null = block;

    while (scroller !== null && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;

    return {
      words: body.innerText,
      under: Math.round(block.getBoundingClientRect().top - newest.getBoundingClientRect().bottom),
      apart: Math.abs(body.getBoundingClientRect().left - bubble.getBoundingClientRect().left),
      overflow: scroller === null ? 0 : Math.round(scroller.scrollWidth - scroller.clientWidth),
      rows: block.querySelectorAll("[data-message]").length,
      bubbles: block.querySelectorAll("[data-bubble]").length,
      pictures: block.querySelectorAll("img").length,
      meta: block.querySelectorAll("[data-meta], [data-meta-reserve]").length
    };
  });
}

// Whether the block's words stand open, as the fold's own button says them.
async function unfolded(page: Page): Promise<boolean> {
  return await page.evaluate(() => document.querySelector<HTMLElement>("[data-reasoning] [data-slot='trigger']")?.getAttribute("aria-expanded") === "true");
}

async function waitsUnfolded(page: Page, unfoldedWanted: boolean): Promise<void> {
  await page.waitForFunction(
    (wanted: boolean) => document.querySelector<HTMLElement>("[data-reasoning] [data-slot='trigger']")?.getAttribute("aria-expanded") === String(wanted),
    unfoldedWanted,
    { timeout: 10_000 }
  );
}

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ACCOUNT) });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  for (const page of pages) await page.context().close();
  await browser?.close();
}, BROWSER_HOOK_MS);

describe.skipIf(!origin || !touchReady())("what a working round says of itself", () => {
  for (const viewport of WIDTHS) {
    test(`stands at the conversation's foot as no message, ${viewport.width}px`, async () => {
      const page = await opened([workingBody()], viewport);
      const read = await standing(page);

      // The round's own lines, in the order it wrote them, the blank line and the draft of its answer left out.
      expect(read.words).toContain(KEPT);
      expect(read.words).toContain(LONG);
      expect(read.words).not.toContain(DRAFT);
      expect(read.words).not.toContain("<<");

      // Under the day's rows, and on the message column's line with no photo drawn.
      expect(read.under).toBeGreaterThan(0);
      expect(read.apart).toBeLessThanOrEqual(1);

      // No message's own marks stand with it.
      expect(read.rows).toBe(0);
      expect(read.bubbles).toBe(0);
      expect(read.pictures).toBe(0);
      expect(read.meta).toBe(0);

      // Its words break inside the room at both widths, the unbroken word among them.
      expect(read.overflow).toBeLessThanOrEqual(1);
    }, 240_000);
  }

  test("stands while the round is at a tool and goes once it ends", async () => {
    let end = (): void => undefined;
    const ending = new Promise<void>((resolve) => {
      end = resolve;
    });
    const page = await opened([workingBody(), endedBody()], WIDTHS[0], ending);

    await page.locator("[data-reasoning]").waitFor({ timeout: 30_000 });
    end();
    await page.locator("[data-reasoning]").waitFor({ state: "detached", timeout: 30_000 });
  }, 240_000);

  test("a finger folds its words and lifts them again", async () => {
    const page = await opened([workingBody()], WIDTHS[1]);

    await page.locator("[data-reasoning]").waitFor({ timeout: 30_000 });
    await page.locator("[data-reasoning] [data-slot='trigger']").scrollIntoViewIfNeeded();
    expect(await unfolded(page)).toBe(true);

    const trigger = await centreOf(page, "[data-reasoning] [data-slot='trigger']");
    const finger = await fingerOn(page);

    await finger.tap(trigger);
    await waitsUnfolded(page, false);

    await finger.tap(trigger);
    await waitsUnfolded(page, true);
  }, 240_000);
});
