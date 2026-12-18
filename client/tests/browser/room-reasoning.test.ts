import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, centreOf, fingerOn, touchReady } from "./touch";

import type { Browser, Page } from "playwright-core";
import type { ArchivedMessage } from "../../apps/web/shared/types";

declare global {
  interface Window {
    // Hands the played stream one of the bot's numbered events, as the console's relay writes it.
    playBot: (data: unknown) => void;
    // Breaks the played stream, as a lost connection does.
    breakStream: () => void;
  }
}

// What a round at work says of itself while it works stands at the conversation's foot in the reasoning block,
// as no message (docs/web.md, 「What it is doing right now」): the one line the round says of itself now, under
// the day's rows, blank lines and drafts of its answer read as nothing said, its box on the message column's
// line and its title line and words in from it by the bubble's inner room, beside its speaker's photo, drawn as
// the answer's run draws it, nothing of a message's own marks about it, two supervisors' blocks each with their
// own photo. The line shows only while the stream can say its record is the bot's current word: it swaps as the
// round says a new one, and folds away on an empty `said`, on the round's end, on a cut and on a broken stream.
// A fold a reader leaves stands for the next line too. Read at a desk's width and a phone's, the fold and the
// slide while choosing a finger reaches on the phone; with motion let stand, the block appears, swaps and folds
// frame by frame rather than in a jump, and a reader at the end of the conversation stays there through it.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up, and
// serves the room's line through the page's own routes. The tab's event stream is stood in for, as in
// tests/browser/room-background-work.test.ts: it opens, names its run and brings the bot's picture, then says
// nothing until the test hands it one event at a time — so the stream stands open while the block is read, and
// the record is the bot's current word for as long as the test lets it be. The suite stands up no console, so
// there it skips.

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
// The default answerer's answer, the newest message of the room.
const ANSWER = `m${FIRST + LINES}`;
// A line with no space in it at all, which must break inside its box rather than run past the room.
const LONG = "x".repeat(180);
const KEPT = "reading the room's last three lines";
const NEXT = "comparing what the room said against the file it opened";
// A line long enough to stand several rows tall, for the motion of its coming and going to read frame by frame.
const TALL = "the round is reading through the room's last hundred lines, weighing each against the file it opened, and saying what it finds as it goes, one finding to a line, so the reader can follow the work as it is done";
const DRAFT = "<<SEND: the answer is ready>>";

function lineOf(): ArchivedMessage[] {
  const now = Math.floor(Date.now() / 1000);

  const said: ArchivedMessage[] = Array.from({ length: LINES }, (_, at) => ({
    chatId: ROOM,
    messageId: String(FIRST + at),
    senderId: at % 2 === 0 ? 7 : 1,
    senderName: at % 2 === 0 ? "person-b" : "owner",
    sentAt: now - 1_200 + at * 60,
    text: `words said in the room, line ${at + 1}`,
    imagePath: null,
    replyToMessageId: null
  }));

  return [
    ...said,
    { chatId: ROOM, messageId: String(FIRST + LINES), senderId: 90, senderName: "agent-a", agent: true, sentAt: now - 60, text: "an answer said in the room", imagePath: null, replyToMessageId: null }
  ];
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

// The one line the receiver says a round is at now, as its stream brings it.
function saidOf(text: string): { text: string; before: number }[] {
  return [{ text, before: 1 }];
}

let browser: Browser | null = null;
let cookie = "";
const pages: Page[] = [];
let eventId = 0;

// The tab is opened onto the room with its event stream stood in for: the stream opens, names its run and
// brings the bot's picture — which says nothing of its rounds, leaving them to the events — and then waits for
// the test to hand it one event at a time. `motion` lets the screen's own movement stand, as a reader who did
// not ask for less of it would see it.
async function opened(viewport: (typeof WIDTHS)[number], motion = false): Promise<Page> {
  const context = await browser!.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    isMobile: viewport.phone,
    hasTouch: viewport.phone,
    serviceWorkers: "block",
    reducedMotion: motion ? "no-preference" : "reduce",
    locale: "ko-KR"
  });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route(/\/api\/control$/, (route) => route.fulfill({ json: { reachable: true, ownerChatId: OWNER_CHAT } }));
  await context.route(new RegExp(`/api/rooms/${ROOM}/messages(\\?|$)`), (route) =>
    route.fulfill({ json: { messages: lineOf(), judgements: [], hasMore: false } })
  );
  await context.route(new RegExp(`/api/rooms/${ROOM}/members$`), (route) =>
    route.fulfill({ json: { members: [{ person: null, name: "person-b", status: null, account: null, inConsole: false, muted: null, supervisor: null }], chatMembers: "listed", entry: { letIn: false, takeOut: false } } })
  );
  await context.addInitScript(() => {
    const Real = window.EventSource;
    let latest: EventTarget | null = null;
    let spoken = false;

    // The tab's one event stream, in the frames the console's relay writes. The first open names its run and
    // brings the bot's picture; a stream opened again after a break says nothing until the test says so.
    class Played extends EventTarget {
      readonly url: string;
      readyState = 0;
      private quiet: ReturnType<typeof setInterval> | null = null;

      constructor(url: string) {
        super();
        this.url = url;
        latest = this;

        if (spoken) return;

        spoken = true;
        setTimeout(() => {
          this.readyState = 1;
          this.dispatchEvent(new Event("open"));
          this.dispatchEvent(new MessageEvent("run", { data: JSON.stringify({ run: "reasoning-run" }) }));
          this.dispatchEvent(new MessageEvent("live", { data: JSON.stringify({ at: Math.floor(Date.now() / 1000), compacting: [], rounds: [] }) }));
          this.quiet = setInterval(() => this.dispatchEvent(new MessageEvent("keep", { data: "{}" })), 5_000);
        }, 50);
      }

      close(): void {
        this.readyState = 2;

        if (this.quiet !== null) clearInterval(this.quiet);
      }
    }

    window.playBot = (data) => latest?.dispatchEvent(new MessageEvent("bot", { data: JSON.stringify(data) }));
    window.breakStream = () => latest?.dispatchEvent(new Event("error"));

    window.EventSource = new Proxy(Real, {
      construct: (target, [url, init]: [string | URL, EventSourceInit?]) => (String(url).includes("/api/events") ? new Played(String(url)) : new target(url, init))
    });
  });

  const page = await context.newPage();

  pages.push(page);
  await page.goto(`${origin}/rooms/${ROOM}`, { waitUntil: "load", timeout: 60_000 });
  await page.locator(`[data-message="${ANSWER}"]`).waitFor({ timeout: 60_000 });
  await page.locator("[data-composer-words]").first().waitFor({ timeout: 60_000 });

  return page;
}

// One of the bot's numbered events, read as the relay writes it, handed to the played stream.
async function play(page: Page, event: Record<string, unknown>): Promise<void> {
  eventId += 1;
  await page.evaluate((one) => window.playBot(one), { id: eventId, at: Math.floor(Date.now() / 1000), ...event });
}

// The round's own word on the stream: it starts, then says one line of itself, then another.
async function started(page: Page, speaker: Record<string, unknown> | null = null): Promise<void> {
  await play(page, { type: "run-started", chatId: ROOM, messageId: null, speaker });
}

async function said(page: Page, line: string, speaker: Record<string, unknown> | null = null): Promise<void> {
  await play(page, { type: "run-progress", chatId: ROOM, messageId: null, speaker, progress: progressOf("tool", saidOf(line)) });
}

// The round says nothing of itself now: its picture brings an empty `said`.
async function nothing(page: Page): Promise<void> {
  await play(page, { type: "run-progress", chatId: ROOM, messageId: null, speaker: null, progress: progressOf("tool", []) });
}

async function ended(page: Page, type: string): Promise<void> {
  await play(page, { type, chatId: ROOM, messageId: null, speaker: null });
}

// The block gone, and staying gone: what the record holds while the stream cannot say it is the bot's current
// word must not stand again on its own.
async function gone(page: Page): Promise<void> {
  await page.locator("[data-reasoning]").waitFor({ state: "detached", timeout: 30_000 });
  await page.waitForTimeout(1_500);
  expect(await page.locator("[data-reasoning]").count()).toBe(0);
}

type Face = {
  // The avatar as drawn: its picture or letter, and its classes.
  drawn: string;
  left: number;
  bottom: number;
  width: number;
  height: number;
};

// The one photo a sender run draws, with the foot of what the run stands it beside and how many it draws.
type Run = { faces: number; face: Face; top: number; foot: number };

// The sender runs round the reasoning blocks, in order, and the answer's run.
async function runsOf(page: Page): Promise<{ blocks: Run[]; answer: Run }> {
  return await page.evaluate((answer: string) => {
    const runOf = (box: Element): Run => {
      // The avatar itself stands in the box that holds to the run's foot; the profile mark may sit on its letter alone.
      const faces = box.closest("[data-run]")!.querySelectorAll<HTMLElement>(":scope > div > .sticky > *");
      const face = faces[0]!;
      const at = face.getBoundingClientRect();
      const beside = box.getBoundingClientRect();

      return {
        faces: faces.length,
        face: { drawn: face.outerHTML, left: at.left, bottom: at.bottom, width: at.width, height: at.height },
        top: beside.top,
        foot: beside.bottom
      };
    };

    return {
      blocks: [...document.querySelectorAll("[data-reasoning]")].map(runOf),
      answer: runOf(document.querySelector(`[data-message="${answer}"] [data-bubble]`)!)
    };
  }, ANSWER);
}

type Standing = {
  // The block's own words, as the browser drew them.
  words: string;
  // From the newest message's foot to the block's top.
  under: number;
  // How far the block's box stands from the bubble's left edge, and how far its title line and words stand in
  // from the box, against the bubble's inner room read off the bubble's own padding.
  apart: number;
  inset: { trigger: number; body: number; top: number; foot: number };
  room: { x: number; y: number };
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
    const root = block.querySelector<HTMLElement>('[data-slot="root"]')!;
    const trigger = block.querySelector<HTMLElement>('[data-slot="trigger"]')!;
    const newest = [...document.querySelectorAll<HTMLElement>("[data-message]")].at(-1)!;
    const bubble = document.querySelector<HTMLElement>("[data-bubble]")!;
    const shown = getComputedStyle(root);
    const rootBox = root.getBoundingClientRect();
    let scroller: HTMLElement | null = block;

    while (scroller !== null && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;

    return {
      words: body.innerText,
      under: Math.round(block.getBoundingClientRect().top - newest.getBoundingClientRect().bottom),
      apart: Math.abs(rootBox.left - bubble.getBoundingClientRect().left),
      inset: {
        trigger: trigger.getBoundingClientRect().left - rootBox.left,
        body: body.getBoundingClientRect().left - rootBox.left,
        top: trigger.getBoundingClientRect().top - rootBox.top,
        foot: rootBox.bottom - body.getBoundingClientRect().bottom
      },
      room: { x: parseFloat(shown.paddingLeft), y: parseFloat(shown.paddingTop) },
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

// The block's words, once the line the round says now stands in them: a swap is read off the stream, so the
// screen takes a tick to bring it, and a measurement is taken only after it lands.
async function waitsWords(page: Page, words: string): Promise<void> {
  await page.waitForFunction(
    (wanted: string) => document.querySelector("[data-reasoning] [data-slot='body']")?.textContent === wanted,
    words,
    { timeout: 10_000 }
  );
}

async function waitsUnfolded(page: Page, unfoldedWanted: boolean): Promise<void> {
  await page.waitForFunction(
    (wanted: boolean) => document.querySelector<HTMLElement>("[data-reasoning] [data-slot='trigger']")?.getAttribute("aria-expanded") === String(wanted),
    unfoldedWanted,
    { timeout: 10_000 }
  );
}

// How tall the reasoning run stands now, or 0 where none stands. The moving list folds the keyed box the run
// stands in, so that box is what is measured.
async function runHeight(page: Page): Promise<number> {
  return await page.evaluate(() => {
    const mark = document.querySelector<HTMLElement>("[data-reasoning-run]");

    return mark === null ? 0 : mark.getBoundingClientRect().height;
  });
}

// The reasoning run's height and the reader's distance from the conversation's end, read once. The moving list
// folds the keyed box the run stands in, so that box is what grows and shrinks.
async function readRun(page: Page): Promise<{ height: number; away: number }> {
  return await page.evaluate(() => {
    const mark = document.querySelector<HTMLElement>("[data-reasoning-run]");
    let scroller: HTMLElement | null = document.querySelector<HTMLElement>("[data-message]");

    while (scroller !== null && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;

    return {
      height: mark === null ? 0 : mark.getBoundingClientRect().height,
      away: scroller === null ? 0 : scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight
    };
  });
}

// Fires one event and reads the run's height every ~12ms for `ms` after it, from the driver rather than a
// long-lived in-page promise (which bun's driver garbage-collects). The resting height is read before the
// event, so the movement is captured from where it starts.
async function movement(page: Page, event: Record<string, unknown>, ms: number): Promise<{ heights: number[]; away: number[] }> {
  const start = await readRun(page);
  const heights = [start.height];
  const away = [start.away];

  eventId += 1;
  await page.evaluate((one) => window.playBot(one), { id: eventId, at: Math.floor(Date.now() / 1000), ...event });

  const from = Date.now();

  while (Date.now() - from < ms) {
    const read = await readRun(page);

    heights.push(read.height);
    away.push(read.away);
    await new Promise((sleep) => setTimeout(sleep, 12));
  }

  return { heights, away };
}

// The empty-`said` event that takes the block away.
function nothingEvent(): Record<string, unknown> {
  return { type: "run-progress", chatId: ROOM, messageId: null, speaker: null, progress: progressOf("tool", []) };
}

// A run-progress event saying one line of the round.
function saidEvent(line: string): Record<string, unknown> {
  return { type: "run-progress", chatId: ROOM, messageId: null, speaker: null, progress: progressOf("tool", saidOf(line)) };
}

// What one movement of the block reads as: it comes, changes and goes over many frames, no one of which
// carries most of the change, and a reader standing at the end never loses it.
function readsSmoothly(moved: { heights: number[]; away: number[] }, from: number, to: number): void {
  const heights = moved.heights;
  const whole = Math.abs(to - from);

  expect(heights.length).toBeGreaterThan(8);
  expect(heights[0]).toBeCloseTo(from, 0);
  expect(heights.at(-1)).toBeCloseTo(to, 0);

  // The change is spread over frames: no single frame carries most of it, and many frames stand between
  // the two ends, whichever way the height is going.
  const low = Math.min(from, to);
  const high = Math.max(from, to);
  let between = 0;

  for (let at = 1; at < heights.length; at += 1) {
    expect(Math.abs(heights[at]! - heights[at - 1]!)).toBeLessThan(whole * 0.6);
    if (heights[at]! > low + whole * 0.05 && heights[at]! < high - whole * 0.05) between += 1;
  }

  expect(between).toBeGreaterThanOrEqual(4);

  // The reader at the end stays at the end throughout.
  for (const distance of moved.away) expect(distance).toBeLessThanOrEqual(32);
  expect(moved.away.at(-1)).toBeLessThanOrEqual(2);
}

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ACCOUNT) });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterEach(async () => {
  // Each test's tabs are taken down as it ends: nine room screens standing at once is what the machine's
  // memory cannot spare, and a room tab is of no use to the next test.
  while (pages.length > 0) {
    const page = pages.pop()!;
    await page.context().close().catch(() => undefined);
  }
}, BROWSER_HOOK_MS);

afterAll(async () => {
  for (const page of pages) await page.context().close().catch(() => undefined);
  await browser?.close();
}, BROWSER_HOOK_MS);

describe.skipIf(!origin || !touchReady())("what a working round says of itself", () => {
  for (const viewport of WIDTHS) {
    test(`stands the one line the round says now, at the conversation's foot as no message, ${viewport.width}px`, async () => {
      const page = await opened(viewport);

      await started(page);
      await said(page, KEPT);

      const read = await standing(page);

      // The one line the round says of itself now, and nothing else.
      expect(read.words).toBe(KEPT);

      // Under the day's rows, its box on the message column's line, its title line and words in from it by the
      // bubble's inner room: 12px at the sides, 8px above and below.
      expect(read.under).toBeGreaterThan(0);
      expect(read.apart).toBeLessThanOrEqual(1);
      expect(read.room).toEqual({ x: 12, y: 8 });
      expect(Math.abs(read.inset.trigger - read.room.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(read.inset.body - read.room.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(read.inset.top - read.room.y)).toBeLessThanOrEqual(1);
      expect(Math.abs(read.inset.foot - read.room.y)).toBeLessThanOrEqual(1);

      // No message's own marks stand with it.
      expect(read.rows).toBe(0);
      expect(read.bubbles).toBe(0);
      expect(read.pictures).toBe(0);
      expect(read.meta).toBe(0);

      // Its words break inside the room at both widths, the unbroken word among them.
      expect(read.overflow).toBeLessThanOrEqual(1);

      // Beside it one photo, the answer's own, at its size on its leading edge, its foot level with the block's.
      const { blocks, answer } = await runsOf(page);
      const [block] = blocks;

      expect(blocks.length).toBe(1);
      expect(block!.faces).toBe(1);
      expect(block!.face.drawn).toBe(answer.face.drawn);
      expect(block!.face.width).toBe(answer.face.width);
      expect(block!.face.height).toBe(answer.face.height);
      expect(Math.abs(block!.face.left - answer.face.left)).toBeLessThanOrEqual(1);
      expect(Math.abs(block!.face.bottom - block!.foot)).toBeLessThanOrEqual(1);
    }, 240_000);

    test(`stands each supervisor's block beside that supervisor's own photo, ${viewport.width}px`, async () => {
      const page = await opened(viewport);
      const speaker = { id: null, name: "tester" };

      await started(page);
      await said(page, KEPT);
      await started(page, speaker);
      await said(page, NEXT, speaker);

      await page.locator("[data-reasoning]").nth(1).waitFor({ timeout: 30_000 });

      const { blocks, answer } = await runsOf(page);
      const [first, second] = blocks;

      expect(blocks.length).toBe(2);
      expect(first!.face.drawn).toBe(answer.face.drawn);
      expect(second!.face.drawn).not.toBe(first!.face.drawn);

      for (const block of blocks) {
        expect(block.faces).toBe(1);
        expect(block.face.width).toBe(answer.face.width);
        expect(Math.abs(block.face.left - answer.face.left)).toBeLessThanOrEqual(1);
        expect(Math.abs(block.face.bottom - block.foot)).toBeLessThanOrEqual(1);
      }

      // Two runs stand a whole step of the conversation apart.
      expect(Math.round(second!.top - first!.foot)).toBe(8);
    }, 240_000);
  }

  test("shows only what the round says now: it swaps its line, and nothing stands while it says none", async () => {
    const page = await opened(WIDTHS[0]);

    await started(page);
    await said(page, KEPT);
    await standing(page);

    // The new line stands, and the old goes with it: the block says only what the round is at now.
    await said(page, NEXT);
    await waitsWords(page, NEXT);
    expect((await standing(page)).words).toBe(NEXT);

    // An unbroken word breaks inside its box rather than running past the room.
    await said(page, LONG);
    await waitsWords(page, LONG);
    const long = await standing(page);

    expect(long.words).toBe(LONG);
    expect(long.overflow).toBeLessThanOrEqual(1);

    // Nothing said stands nothing: an empty `said`, a line of spaces and a draft of the answer each fold the
    // block away, and the next line the round says brings it back.
    await nothing(page);
    await page.locator("[data-reasoning]").waitFor({ state: "detached", timeout: 30_000 });

    await said(page, "   ");
    await page.waitForTimeout(600);
    expect(await page.locator("[data-reasoning]").count()).toBe(0);

    await said(page, DRAFT);
    await page.waitForTimeout(600);
    expect(await page.locator("[data-reasoning]").count()).toBe(0);

    await said(page, KEPT);
    await waitsWords(page, KEPT);
    expect((await standing(page)).words).toBe(KEPT);
  }, 240_000);

  test("goes once the round ends, once it is cut, and while its stream is broken", async () => {
    const page = await opened(WIDTHS[0]);

    await started(page);
    await said(page, KEPT);
    await standing(page);

    // The round ended: the block goes at once and never stands saying it thought.
    await ended(page, "run-failed");
    await gone(page);

    // A round cut by a restart says the same.
    await started(page);
    await said(page, NEXT);
    await standing(page);
    await ended(page, "run-cut");
    await gone(page);

    // While the stream is broken the record may still hold the line, but nothing says the bot is still saying
    // it: the block stays hidden across the break and the silent stream opened again after it.
    await started(page);
    await said(page, KEPT);
    await standing(page);
    await page.evaluate(() => window.breakStream());
    await gone(page);
  }, 240_000);

  test("slides with its photo as a row does while a finger chooses messages", async () => {
    const page = await opened(WIDTHS[1]);
    const bubble = `[data-message="${ANSWER}"] [data-bubble]`;

    await started(page);
    await said(page, KEPT);
    await page.locator("[data-reasoning]").waitFor({ timeout: 30_000 });
    await page.locator(bubble).scrollIntoViewIfNeeded();

    const blockLeft = (): Promise<number> => page.evaluate(() => document.querySelector("[data-reasoning]")!.getBoundingClientRect().left);
    const before = await blockLeft();
    const stood = await runsOf(page);
    const finger = await fingerOn(page);

    await finger.press(await centreOf(page, bubble));
    await page.waitForFunction((left: number) => document.querySelector("[data-reasoning]")!.getBoundingClientRect().left > left + 1, before, { timeout: 10_000 });

    const slid = (await blockLeft()) - before;
    const chosen = await runsOf(page);
    const [block] = chosen.blocks;

    expect(Math.abs(block!.face.left - stood.blocks[0]!.face.left - slid)).toBeLessThanOrEqual(1);
    expect(Math.abs(chosen.answer.face.left - stood.answer.face.left - slid)).toBeLessThanOrEqual(1);
    // Slid, the block still ends inside the room: it keeps the choosing column clear on its far side.
    expect(await page.evaluate(() => document.querySelector("[data-reasoning]")!.getBoundingClientRect().right - window.innerWidth)).toBeLessThanOrEqual(0);
  }, 240_000);

  test("a finger folds its words, and the next line finds them folded too", async () => {
    const page = await opened(WIDTHS[1]);

    await started(page);
    await said(page, KEPT);
    await page.locator("[data-reasoning]").waitFor({ timeout: 30_000 });
    await page.locator("[data-reasoning] [data-slot='trigger']").scrollIntoViewIfNeeded();
    expect(await unfolded(page)).toBe(true);

    const finger = await fingerOn(page);

    // The trigger is measured again before every tap: folding the block takes its words out from under the
    // title line, which moves the button, and a stale point would land above it.
    await finger.tap(await centreOf(page, "[data-reasoning] [data-slot='trigger']"));
    await waitsUnfolded(page, false);

    // The line changes while the block is folded, and it stays folded: the reader's fold is the round's, not
    // the line's, and a new line never opens the block back up on them.
    await said(page, NEXT);
    await waitsWords(page, NEXT);
    expect(await unfolded(page)).toBe(false);

    // Lifted again, it is the line the round says now that stands, not the one the reader folded away on.
    await finger.tap(await centreOf(page, "[data-reasoning] [data-slot='trigger']"));
    await waitsUnfolded(page, true);
    expect((await standing(page)).words).toBe(NEXT);
  }, 240_000);

  test("comes, swaps and folds frame by frame, keeping a reader at the end there", async () => {
    const page = await opened(WIDTHS[0], true);

    await started(page);

    // A reader standing at the end of the conversation, with nothing said yet.
    expect(
      await page.evaluate(() => {
        let scroller: HTMLElement | null = document.querySelector<HTMLElement>("[data-message]");

        while (scroller !== null && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;

        return scroller === null ? -1 : scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
      })
    ).toBeLessThanOrEqual(2);

    // The block comes: its run unfolds from nothing to its full height over many frames. The height it lands
    // at is read once the movement has come to rest, not off the event that started it.
    const arrived = await movement(page, saidEvent(TALL), 800);
    const tall = await runHeight(page);

    readsSmoothly(arrived, 0, tall);

    // The line swaps: the old folds as the new unfolds, the block stands throughout, and no frame carries
    // most of the change of height.
    const swapped = await movement(page, saidEvent(KEPT), 800);
    const kept = await runHeight(page);

    expect(Math.min(...swapped.heights)).toBeGreaterThanOrEqual(Math.min(tall, kept) - 2);
    readsSmoothly(swapped, tall, kept);

    // The round says nothing: the block folds to nothing over many frames, and the reader never loses the end.
    const folded = await movement(page, nothingEvent(), 800);

    readsSmoothly(folded, kept, 0);
  }, 240_000);
});
