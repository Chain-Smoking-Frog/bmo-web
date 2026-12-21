import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium, devices } from "playwright-core";

import { wordingIn } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, centreOf, fingerOn, touchReady } from "./touch";

import type { Browser, BrowserContext, BrowserContextOptions, Page } from "playwright-core";
import type { ArchivedMessage } from "../../apps/web/shared/types";

// Passages quoted out of an agent's long answer (docs/web.md, the room screen's section on quoting passages): words
// dragged across in the answer's bubble raise the box beside them, adding piles each passage up as a chip over
// the input box with the words put on it, the chips' passages stay marked in the answer, pointing at a mark shows its
// words to change, and the send carries every passage in one message naming the answer's id, as a reply to it. The
// message filed stands its passages as quote cards and keeps them marked; sending one as a reply sends it at once. It
// drives the console tests/support/browser-console.ts stands up, serving the room through the page's own routes; the
// suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "agent-topbar", password: "fixture-password-1558" };
const ROOM = 43;
const OWNER = 42;
const OWNER_SENDER = 1;
const ANSWER_ID = "9300";
const say = wordingIn("ko");

const answer: ArchivedMessage = {
  chatId: ROOM, messageId: ANSWER_ID, senderId: 0, senderName: "agent-a", sentAt: Math.floor(Date.now() / 1000) - 600,
  text: "The **power band** becomes very narrow and the torque comes all at once.\n\n- The engine life gets short, so a rebuild is due every few hours.\n- Fuel use climbs and the `cooling` grows heavy.",
  imagePath: null, replyToMessageId: null, agent: true
};

// Another member's words that carry the very line a send writes over a quote: they read back as a quote card naming the
// sender and the phrase, and leave no mark.
const SENT_ID = "9305";
const sent: ArchivedMessage = {
  chatId: ROOM, messageId: SENT_ID, senderId: 7, senderName: "member", sentAt: Math.floor(Date.now() / 1000) - 400,
  text: `${say("room.message.quote_source", { name: "agent-a", phrase: "The power band", id: ANSWER_ID })}\n> power band\n\nsent as a quote`,
  imagePath: null, replyToMessageId: null
};

// Another member's words that only look like a sent passage, a line that is not the one a send writes: they stand as written.
const LOOKALIKE_ID = "9310";
const lookalike: ArchivedMessage = {
  chatId: ROOM, messageId: LOOKALIKE_ID, senderId: 7, senderName: "member", sentAt: Math.floor(Date.now() / 1000) - 300,
  text: `${say("room.message.quote_source", { name: "agent-a", phrase: "The power band", id: ANSWER_ID }).replace("#", "no. ")}\n> power band\n\nlooks like a quote`,
  imagePath: null, replyToMessageId: null
};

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

// A browser context signed in to the room, its archive served by the page's own routes: what was said is filed under the
// next id and read back, and an edit changes what is filed.
async function roomContext(
  options: BrowserContextOptions,
  held: ArchivedMessage[] = [answer, lookalike],
  offPage: ArchivedMessage[] = [],
  firstSaid = 9400
): Promise<{ context: BrowserContext; sends: { text: string; replyTo?: string }[]; edits: string[]; originReads: string[] }> {
  const context = await browser!.newContext({ serviceWorkers: "block", reducedMotion: "reduce", ...options });
  const at = cookie.indexOf("=");
  const archive: ArchivedMessage[] = [...held];
  const sends: { text: string; replyTo?: string }[] = [];
  const edits: string[] = [];
  const originReads: string[] = [];
  let next = firstSaid;

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route(/\/api\/control$/, (route) => route.fulfill({ json: { reachable: true, ownerChatId: OWNER } }));
  await context.route(new RegExp(`/api/rooms/${ROOM}/messages(\\?|$)`), (route) => {
    const params = new URL(route.request().url()).searchParams;
    const at = params.get("at");
    const after = params.get("after");
    const limit = params.get("limit");

    if (at !== null) originReads.push(at);

    const rows = at !== null
      ? [...archive, ...offPage].filter((one) => one.messageId === at)
      : archive.filter((one) => after === null || Number(one.messageId) > Number(after));

    return route.fulfill({ json: { messages: limit === null ? rows : rows.slice(-Number(limit)), judgements: [], hasMore: false } });
  });
  await context.route(new RegExp(`/api/rooms/${ROOM}/say$`), async (route) => {
    const body = route.request().postDataJSON() as { text: string; replyTo?: string };
    const messageId = String(next++);
    const answered = body.replyTo === undefined ? undefined : archive.find((one) => one.messageId === body.replyTo);

    sends.push(body);
    archive.push({
      chatId: ROOM,
      messageId,
      senderId: OWNER_SENDER,
      senderName: "owner",
      sentAt: Math.floor(Date.now() / 1000),
      text: body.text,
      imagePath: null,
      replyToMessageId: body.replyTo ?? null,
      // The archive stands the answered message the way the room's own read does, so a reply reads back quoting it.
      ...(answered === undefined ? {} : { replyQuote: { messageId: answered.messageId, scope: "message" as const, senderName: answered.senderName, text: answered.text } })
    });
    await route.fulfill({ json: { messageId } });
  });
  await context.route(new RegExp(`/api/rooms/${ROOM}/messages/\\d+/edit$`), async (route) => {
    const id = /messages\/(\d+)\/edit/u.exec(route.request().url())![1]!;
    const { text } = route.request().postDataJSON() as { text: string };
    const held = archive.findIndex((one) => one.messageId === id);

    edits.push(text);
    archive[held] = { ...archive[held]!, text };
    await route.fulfill({ json: { notCarried: [] } });
  });

  return { context, sends, edits, originReads };
}

// The console settles its shell around the room after the first words stand — side panels, the composer, a
// scrollbar, a module the development server is still compiling — moving the words sideways. A drag measured
// meanwhile lands beside them, so the answer's box and the document's width are held until they stand still over a
// few frames.
async function settleWords(page: Page, messageId: string): Promise<void> {
  await page.evaluate(async (id) => {
    const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const place = (): string => {
      const box = document.querySelector(`[data-message="m${id}"] div[data-words]`)!.getBoundingClientRect();

      return `${document.documentElement.clientWidth}:${box.left}:${box.top}:${box.width}`;
    };
    let held = place();
    let still = 0;

    for (let tries = 0; tries < 90; tries += 1) {
      await frame();
      await frame();

      const now = place();

      if (now !== held) {
        held = now;
        still = 0;
        continue;
      }

      still += 1;

      if (still >= 5) return;
    }
  }, messageId);
}

async function openRoom(context: BrowserContext, answered = ANSWER_ID): Promise<Page> {
  const page = await context.newPage();

  await page.goto(`${origin}/rooms/${ROOM}`, { waitUntil: "load" });
  await page.locator(`[data-message="m${answered}"] div[data-words]`).getByText("becomes very narrow", { exact: false }).waitFor({ timeout: 30_000 });
  // Words are measured to be dragged across, so they must stand in their own type, not a fallback swapped out later.
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await settleWords(page, answered);

  return page;
}

// Where words of a message stand on the screen: from the start of the first words to the end of the last, which may
// stand in another run of the formatting.
async function spanOf(page: Page, messageId: string, first: string, last = first): Promise<{ from: { x: number; y: number }; to: { x: number; y: number } }> {
  return await page.evaluate(
    ([id, start, end]) => {
      const root = document.querySelector(`[data-message="m${id}"] div[data-words]`)!;
      const rectsOf = (wanted: string): DOMRect[] => {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);

        for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
          const at = node.nodeValue!.indexOf(wanted);

          if (at < 0) continue;

          const range = document.createRange();

          range.setStart(node, at);
          range.setEnd(node, at + wanted.length);

          return [...range.getClientRects()];
        }

        throw new Error(`no ${wanted}`);
      };
      const head = rectsOf(start!)[0]!;
      const tail = rectsOf(end!).at(-1)!;

      return { from: { x: head.left + 1, y: head.top + head.height / 2 }, to: { x: tail.right - 1, y: tail.top + tail.height / 2 } };
    },
    [messageId, first, last] as const
  );
}

// The words between two phrases of a message, as the page holds them: what a drag across them must take.
async function wordsBetween(page: Page, messageId: string, first: string, last = first): Promise<string> {
  return await page.evaluate(
    ([id, start, end]) => {
      const root = document.querySelector(`[data-message="m${id}"] div[data-words]`)!;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      let head: Text | null = null;
      let headAt = 0;

      for (let node = walker.nextNode() as Text | null; node !== null; node = walker.nextNode() as Text | null) {
        const at = node.nodeValue!.indexOf(start!);

        if (at < 0) continue;

        head = node;
        headAt = at;
        break;
      }

      if (head === null) throw new Error(`no ${start}`);

      range.setStart(head, headAt);

      // The last phrase stands in the same run or a later one.
      let searched = false;

      for (let node: Text | null = head; node !== null; node = walker.nextNode() as Text | null) {
        const at = node.nodeValue!.indexOf(end!, searched ? 0 : headAt);

        if (at >= 0) {
          range.setEnd(node, at + end!.length);

          return range.toString();
        }

        searched = true;
      }

      throw new Error(`no ${end}`);
    },
    [messageId, first, last] as const
  );
}

// The words dragged across with the mouse, as a reader chooses them. The first navigation's modules and panels may
// still be taking their places after the words stand, and a drag measured a moment before one of them moves lands
// inside the words it meant; so the words are taken again from where they stand, and what the drag chose is read
// back rather than assumed. A selection raises the icon-only menu waiting on copy or quote; the quote icon opens the
// quote box.
async function selectWords(page: Page, messageId: string, first: string, last = first): Promise<void> {
  for (let tries = 1; ; tries += 1) {
    await settleWords(page, messageId);

    const wanted = await wordsBetween(page, messageId, first, last);
    const span = await spanOf(page, messageId, first, last);

    await page.mouse.move(span.from.x, span.from.y);
    await page.mouse.down();
    await page.mouse.move((span.from.x + span.to.x) / 2, span.to.y, { steps: 4 });
    await page.mouse.move(span.to.x, span.to.y, { steps: 4 });
    await page.mouse.up();

    const chosen = await page.evaluate(() => getSelection()?.toString().trim() ?? "");

    if (chosen === wanted.trim()) break;
    if (tries >= 4) throw new Error(`the drag chose ${JSON.stringify(chosen)}, not ${JSON.stringify(wanted)}`);

    // What the wrong words opened goes, and the words are taken again once they stand still.
    await page.evaluate(() => getSelection()?.removeAllRanges());
    await page.keyboard.press("Escape");
    await page.locator("[data-quote-menu]").waitFor({ state: "detached", timeout: 5_000 }).catch(() => undefined);
    await page.locator("[data-quote-panel]").waitFor({ state: "detached", timeout: 5_000 }).catch(() => undefined);
  }

  await page.locator("[data-quote-menu]").waitFor();
}

async function drag(page: Page, messageId: string, first: string, last = first): Promise<void> {
  await selectWords(page, messageId, first, last);
  await page.locator("[data-quote-menu]").getByRole("button", { name: say("room.action.quote") }).click();
  await page.locator("[data-quote-panel]").waitFor();
}

async function chosenMarks(page: Page): Promise<number> {
  return await page.evaluate(() => CSS.highlights.get("bmo-quote-chosen")?.size ?? 0);
}

async function marks(page: Page): Promise<number> {
  return await page.evaluate(() => CSS.highlights.get("bmo-quote")?.size ?? 0);
}

async function waitMarks(page: Page, count: number): Promise<void> {
  await page.waitForFunction((wanted) => (CSS.highlights.get("bmo-quote")?.size ?? 0) === wanted, count, { timeout: 10_000 }).catch(() => undefined);
  expect(await marks(page)).toBe(count);
}

describe.skipIf(!origin || !touchReady())("quoting passages of an agent's answer", () => {
  for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    test(`piles passages up as chips, marks them, and sends them as one message at ${viewport.width}px`, async () => {
      const { context, sends, edits } = await roomContext({ viewport });

      try {
        const page = await openRoom(context);

        // The first passage: the box stands beside it inside the screen, and its words go on the chip.
        await drag(page, ANSWER_ID, "power band", "very narrow");

        const panel = await page.locator("[data-quote-panel]").boundingBox();

        expect(panel!.x).toBeGreaterThanOrEqual(0);
        expect(panel!.x + panel!.width).toBeLessThanOrEqual(viewport.width);
        expect(panel!.y + panel!.height).toBeLessThanOrEqual(viewport.height);

        const add = page.locator("[data-quote-panel]").getByRole("button", { name: say("room.action.quote_add") });

        expect((await add.boundingBox())!.height).toBeGreaterThanOrEqual(28);
        await page.locator("[data-quote-panel] textarea").fill("How to widen it?");
        await add.click();
        await page.locator("[data-quote-chip]").first().waitFor();
        await page.waitForFunction(() => document.querySelector("[data-composer-words]")?.contains(document.activeElement));
        await waitMarks(page, 1);

        // A second and a third; the third taken out again by its x.
        await drag(page, ANSWER_ID, "engine life gets short");
        await page.locator("[data-quote-panel] textarea").fill("How to make it last?");
        await page.locator("[data-quote-panel] textarea").press("Enter");
        await page.waitForFunction(() => document.querySelector("[data-composer-words]")?.contains(document.activeElement));
        await drag(page, ANSWER_ID, "cooling", "grows heavy");
        await page.locator("[data-quote-panel]").getByRole("button", { name: say("room.action.quote_add") }).click();
        await waitMarks(page, 3);
        expect(await page.locator("[data-quote-chip]").count()).toBe(3);
        await page.locator("[data-quote-chip]").nth(2).getByRole("button", { name: say("room.action.quote_remove") }).click();
        await waitMarks(page, 2);
        expect(await page.locator("[data-quote-chip]").allInnerTexts()).toEqual(["How to widen it?", "How to make it last?"]);

        // Pointing at the first mark shows its words; they are changed there and the chip follows.
        const mark = await spanOf(page, ANSWER_ID, "band");

        await page.mouse.move(mark.from.x + 4, mark.from.y);
        await page.locator("[data-quote-note]").getByText("How to widen it?").waitFor();
        await page.locator("[data-quote-note]").getByRole("button", { name: say("room.action.quote_edit") }).click();
        await page.locator("[data-quote-panel] textarea").fill("How to widen the band?");
        await page.locator("[data-quote-panel]").getByRole("button", { name: say("common.action.save") }).click();
        expect(await page.locator("[data-quote-chip]").first().innerText()).toBe("How to widen the band?");

        // The send: one message, the words first, the answer named once with its passages under it, as a reply to it.
        const box = page.locator("[data-composer-words]").first();

        await box.fill("Two questions");
        await box.press("Enter");

        // Both passages came from the one answered message, so they stand under one card: its source named once.
        const sentQuotes = page.locator(`[data-message="m9400"] [data-passage-quote]`);

        await sentQuotes.first().waitFor({ timeout: 30_000 });
        expect(await sentQuotes.count()).toBe(1);
        expect(await sentQuotes.innerText()).toContain("power band becomes very narrow");
        expect(await sentQuotes.innerText()).toContain("How to make it last?");
        // Each quoted part stands highlighted inside its original text, cut with an ellipsis where the original runs
        // long, and the card carries a single tooltip on its button holding the whole original.
        expect(await sentQuotes.locator("mark[data-quote-mark]").allInnerTexts()).toEqual(["power band becomes very narrow", "engine life gets short"]);
        expect(await sentQuotes.innerText()).toContain("The ");
        expect(await sentQuotes.innerText()).toContain("…");
        expect(await sentQuotes.locator("[title]").count()).toBe(1);
        expect(await sentQuotes.locator("button").first().getAttribute("title")).toContain("torque comes all at once");
        // The one source names its sender once over both passages, and the line the send wrote is not drawn.
        expect((await sentQuotes.innerText()).match(/agent-a/gu)?.length).toBe(1);
        expect(await sentQuotes.innerText()).not.toContain(`#${ANSWER_ID}`);
        expect(sends.length).toBe(1);
        expect(sends[0]!.replyTo).toBe(ANSWER_ID);
        expect(sends[0]!.text.startsWith("Two questions\n\n")).toBe(true);
        expect(sends[0]!.text.match(new RegExp(`#${ANSWER_ID}`, "gu"))?.length).toBe(1);
        expect(sends[0]!.text).toContain("power band becomes very narrow");
        expect(sends[0]!.text).toContain("How to widen the band?");
        expect(sends[0]!.text).toContain("How to make it last?");
        expect(sends[0]!.text).not.toContain("grows heavy");
        expect(await page.locator("[data-quote-chip]").count()).toBe(0);
        // The passages the sent message carries stay marked.
        await waitMarks(page, 2);

        // A sent passage's words changed from its mark edit the message.
        const sentMark = await spanOf(page, ANSWER_ID, "life gets");

        await page.mouse.move(sentMark.from.x + 4, sentMark.from.y);
        await page.locator("[data-quote-note]").getByText("How to make it last?").waitFor();
        await page.locator("[data-quote-note]").getByRole("button", { name: say("room.action.quote_edit") }).click();
        await page.locator("[data-quote-panel] textarea").fill("Rebuild interval?");
        const edited = page.waitForResponse(/\/messages\/\d+\/edit$/u);

        await page.locator("[data-quote-panel] textarea").press("Enter");
        await edited;
        expect(edits[0]).toContain("Rebuild interval?");
        expect(edits[0]).toContain("How to widen the band?");
        expect(edits[0]).not.toContain("How to make it last?");

        // Words typed in the box are not thrown away unasked: Esc asks, and keeping them keeps the box.
        await page.mouse.move(1, 1);
        await drag(page, ANSWER_ID, "torque comes");
        await page.locator("[data-quote-panel] textarea").fill("Unsent");
        await page.locator("[data-quote-panel] textarea").press("Escape");

        const discard = page.getByRole("button", { name: say("common.action.discard") });

        await discard.waitFor();
        await page.keyboard.press("Escape");
        await discard.waitFor({ state: "detached" });
        expect(await page.locator("[data-quote-panel] textarea").inputValue()).toBe("Unsent");
        await page.locator("[data-quote-panel] textarea").press("Escape");
        await discard.click();
        await page.locator("[data-quote-panel]").waitFor({ state: "detached" });
        await discard.waitFor({ state: "detached" });

        // The reply by Ctrl+Enter: the one passage goes at once as a reply.
        await drag(page, ANSWER_ID, "Fuel use climbs");
        const replied = page.waitForResponse(new RegExp(`/api/rooms/${ROOM}/say$`));

        await page.keyboard.press("Control+Enter");
        await replied;
        expect(sends.length).toBe(2);
        expect(sends[1]!.replyTo).toBe(ANSWER_ID);
        expect(sends[1]!.text.match(/^> /gmu)?.length).toBe(1);
        expect(sends[1]!.text).toContain("Fuel use climbs");

        // A reply to the whole answer draws the answer's sender and its phrase, the phrase keeping the answer's line
        // breaks rather than standing as one line.
        // A menu opened by a right press covers the bubble at a phone's width, so the press is sent without waiting
        // for the menu it opens to let it through.
        await page.locator(`[data-message="m${ANSWER_ID}"] [data-bubble]`).first().click({ button: "right", force: true });
        await page.getByRole("menuitem", { name: say("room.action.reply") }).click();
        await page.locator("[data-reply-bar]").waitFor({ timeout: 15_000 });

        const wholeSaid = page.waitForResponse((answer) => answer.url().endsWith(`/api/rooms/${ROOM}/say`) && answer.request().method() === "POST");

        await box.fill("The whole answer");
        await box.press("Enter");
        await wholeSaid;
        await page.reload({ waitUntil: "load" });

        const whole = page.locator(`[data-message="m9402"] [data-quote]`);

        await whole.waitFor({ timeout: 30_000 });
        expect(await whole.innerText()).toContain("agent-a");

        const phrase = whole.locator("span.line-clamp-4").first();

        expect(await phrase.textContent()).toContain("\n");
        expect(await phrase.evaluate((element) => getComputedStyle(element).whiteSpace)).toBe("pre-wrap");
      } finally {
        await context.close();
      }
    }, 180_000);
  }

  test("reads the original text of a quoted passage it finds nowhere on the loaded page once", async () => {
    const { context, originReads } = await roomContext({ viewport: { width: 1280, height: 900 } }, [sent, lookalike], [answer]);

    try {
      const page = await context.newPage();

      await page.goto(`${origin}/rooms/${ROOM}`, { waitUntil: "load" });
      const card = page.locator(`[data-message="m${SENT_ID}"] [data-passage-quote]`);

      await card.waitFor({ timeout: 30_000 });
      await page.waitForFunction(
        () => document.querySelector('[data-message="m9305"] [data-passage-quote] span.line-clamp-4')?.textContent?.includes("becomes very narrow") ?? false,
        undefined,
        { timeout: 10_000 }
      );
      expect(originReads).toEqual([ANSWER_ID]);
      expect(await card.locator("mark[data-quote-mark]").allInnerTexts()).toEqual(["power band"]);
      expect(await card.innerText()).toContain("The power band becomes very narrow");
      expect(await card.innerText()).toContain("…");
    } finally {
      await context.close();
    }
  }, 120_000);

  test("copies chosen words from the selection menu without opening the quote box", async () => {
    const { context } = await roomContext({ viewport: { width: 1280, height: 900 }, permissions: ["clipboard-read", "clipboard-write"] });

    try {
      const page = await openRoom(context);

      await selectWords(page, ANSWER_ID, "power band");
      await page.locator("[data-quote-menu]").getByRole("button", { name: say("common.action.copy") }).click();
      await page.locator("[data-quote-menu]").waitFor({ state: "detached", timeout: 5_000 });
      expect(await page.locator("[data-quote-panel]").count()).toBe(0);
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("power band");
    } finally {
      await context.close();
    }
  }, 120_000);

  test("selects several passages with Ctrl and sends them as one card of highlighted passages with one note", async () => {
    const { context, sends } = await roomContext({ viewport: { width: 1280, height: 900 } });

    try {
      const page = await openRoom(context);

      // The first passage raises the icon-only menu; holding Ctrl while dragging a second adds it to the chosen
      // passages instead of replacing them.
      await selectWords(page, ANSWER_ID, "cooling", "grows heavy");

      await page.keyboard.down("Control");
      await settleWords(page, ANSWER_ID);

      const span = await spanOf(page, ANSWER_ID, "power band", "very narrow");

      await page.mouse.move(span.from.x, span.from.y);
      await page.mouse.down();
      await page.mouse.move((span.from.x + span.to.x) / 2, span.to.y, { steps: 4 });
      await page.mouse.move(span.to.x, span.to.y, { steps: 4 });
      await page.mouse.up();
      await page.waitForFunction(() => (CSS.highlights.get("bmo-quote-chosen")?.size ?? 0) === 2, undefined, { timeout: 10_000 });
      await page.keyboard.up("Control");
      expect(await chosenMarks(page)).toBe(2);
      expect(await page.locator("[data-quote-menu]").count()).toBe(1);

      // While several passages are chosen neither the message menu nor the browser's own menu opens.
      await page.locator(`[data-message="m${ANSWER_ID}"] [data-bubble]`).first().click({ button: "right", force: true });
      expect(await page.locator('[role="menu"]').count()).toBe(0);

      // The quote icon opens the box with both passages still marked; adding piles both as chips, and the send puts
      // both in one card with the note on the last passage once.
      await page.locator("[data-quote-menu]").getByRole("button", { name: say("room.action.quote") }).click();
      await page.locator("[data-quote-panel]").waitFor();
      expect(await chosenMarks(page)).toBe(2);
      await page.locator("[data-quote-panel] textarea").fill("Both of these");
      await page.locator("[data-quote-panel]").getByRole("button", { name: say("room.action.quote_add") }).click();
      await page.locator("[data-quote-chip]").first().waitFor();
      expect(await page.locator("[data-quote-chip]").count()).toBe(2);

      const box = page.locator("[data-composer-words]").first();

      await box.fill("Two passages");
      await box.press("Enter");

      const card = page.locator(`[data-message="m9400"] [data-passage-quote]`);

      await card.waitFor({ timeout: 30_000 });
      expect(await card.locator("mark[data-quote-mark]").allInnerTexts()).toEqual(["power band becomes very narrow", "cooling grows heavy"]);
      expect((await card.innerText()).match(/Both of these/gu)?.length).toBe(1);
      expect(sends.length).toBe(1);
      expect(sends[0]!.text.match(/Both of these/gu)?.length).toBe(1);
      expect(sends[0]!.text).toContain("power band becomes very narrow");
      expect(sends[0]!.text).toContain("cooling grows heavy");
    } finally {
      await context.close();
    }
  }, 120_000);

  // A console room numbers its messages below zero, counting up.
  test("quotes passages in a room whose message ids are negative, the source line never shown", async () => {
    const answerId = "-998980998";
    const sentId = "-998980993";
    const { context, sends } = await roomContext({ viewport: { width: 1280, height: 900 } }, [{ ...answer, messageId: answerId }], [], Number(sentId));

    try {
      const page = await openRoom(context, answerId);
      const panel = page.locator("[data-quote-panel]");
      const menu = page.locator("[data-quote-menu]");

      // A selection raises the menu of two icons first, and the box only once its quote icon is pressed.
      await selectWords(page, answerId, "power band", "very narrow");
      expect(await panel.count()).toBe(0);
      expect(await menu.getByRole("button").count()).toBe(2);
      expect((await menu.innerText()).trim()).toBe("");

      // Holding Ctrl, a second drag adds its passage, and a right press raises no menu, the console's or the browser's.
      await page.keyboard.down("Control");
      await settleWords(page, answerId);

      const span = await spanOf(page, answerId, "engine life gets short");

      await page.mouse.move(span.from.x, span.from.y);
      await page.mouse.down();
      await page.mouse.move(span.to.x, span.to.y, { steps: 8 });
      await page.mouse.up();
      await page.waitForFunction(() => (CSS.highlights.get("bmo-quote-chosen")?.size ?? 0) === 2, undefined, { timeout: 10_000 });
      await page.evaluate(() => {
        addEventListener("contextmenu", (event) => setTimeout(() => (document.body.dataset.menuKept = String(event.defaultPrevented))), { capture: true, once: true });
      });
      await page.locator(`[data-message="m${answerId}"] [data-bubble]`).first().click({ button: "right", force: true });
      await page.waitForFunction(() => document.body.dataset.menuKept !== undefined, undefined, { timeout: 10_000 });
      expect(await page.evaluate(() => document.body.dataset.menuKept)).toBe("true");
      expect(await page.locator('[role="menu"]').count()).toBe(0);
      await page.keyboard.up("Control");

      await menu.getByRole("button", { name: say("room.action.quote") }).click();
      await panel.waitFor();
      await panel.getByRole("button", { name: say("room.action.quote_add") }).click();
      await page.locator("[data-quote-chip]").first().waitFor();

      const box = page.locator("[data-composer-words]").first();

      await box.fill("Two passages");
      await box.press("Enter");

      const bubble = page.locator(`[data-message="m${sentId}"] [data-bubble]`).first();
      const card = page.locator(`[data-message="m${sentId}"] [data-quote]`);

      await card.waitFor({ timeout: 30_000 });
      expect(await card.count()).toBe(1);

      // The message carries the line naming its source; the bubble draws the typed words and the card instead.
      const source = sends[0]!.text.split("\n").find((line) => line.includes(`#${answerId}`))!;

      expect(source).toBeDefined();
      expect(await bubble.innerText()).toContain("Two passages");
      expect(await bubble.innerText()).not.toContain(source);
      expect(await bubble.innerText()).not.toContain(`#${answerId}`);
      expect(await bubble.innerText()).not.toMatch(/^>/mu);

      // Each passage stands marked in its original, cut with an ellipsis on a side that runs past the context length.
      expect(await card.locator("mark[data-quote-mark]").allInnerTexts()).toEqual(["power band becomes very narrow", "engine life gets short"]);

      const [first, second] = await card.locator("span.line-clamp-4").allInnerTexts();

      expect(first!.startsWith("The power band")).toBe(true);
      expect(first!.endsWith("…")).toBe(true);
      expect(second!.startsWith("…")).toBe(true);
      expect(second!.endsWith("…")).toBe(true);

      // One tooltip on the card, and none inside the element carrying it.
      expect(await card.locator("[title]").count()).toBe(1);
      expect(await card.locator("[title] [title]").count()).toBe(0);

      // The reader's own passages stay marked in the message they were taken from.
      await waitMarks(page, 2);
    } finally {
      await context.close();
    }
  }, 120_000);

  test("quotes a chosen part from the message menu on a phone", async () => {
    const { context } = await roomContext({ ...devices["Pixel 5"] }, [answer, sent, lookalike]);

    try {
      const page = await openRoom(context);
      const finger = await fingerOn(page);

      // Another member's message carrying the exact line a send writes stands as a quote card naming the sender with
      // the quoted part highlighted in the original text, its source line not shown, and leaves no mark; look-alike
      // words stand as written with no card.
      const card = page.locator(`[data-message="m${SENT_ID}"] [data-passage-quote]`);

      await card.waitFor();
      expect(await card.innerText()).toContain("agent-a");
      expect(await card.innerText()).not.toContain(`#${ANSWER_ID}`);
      expect(await card.locator("mark[data-quote-mark]").allInnerTexts()).toEqual(["power band"]);
      expect(await card.innerText()).toContain("The power band becomes very narrow");
      expect(await card.innerText()).toContain("…");
      expect(await card.locator("[title]").count()).toBe(1);
      expect(await card.locator("button").first().getAttribute("title")).toContain("becomes very narrow");
      await page.locator(`[data-message="m${SENT_ID}"] div[data-words]`).getByText("sent as a quote", { exact: false }).waitFor();
      await page.locator(`[data-message="m${LOOKALIKE_ID}"] div[data-words]`).getByText("looks like a quote", { exact: false }).waitFor();
      expect(await page.locator(`[data-message="m${LOOKALIKE_ID}"] [data-passage-quote]`).count()).toBe(0);
      expect(await marks(page)).toBe(0);

      // A tap on the bubble opens the message's menu, whose quote entry opens its words to a finger's selection without
      // entering choosing first, and the hint names the next step.
      await page.locator(`[data-message="m${ANSWER_ID}"] [data-bubble]`).first().tap();
      await page.getByRole("menuitem", { name: say("room.action.quote") }).tap();
      await page.locator(`[data-message="m${ANSWER_ID}"][data-quoting]`).waitFor({ timeout: 10_000 });
      await page.getByText(say("room.status.quote_choose_words")).waitFor({ timeout: 10_000 });
      await page.locator('[role="menu"]').waitFor({ state: "detached", timeout: 10_000 });

      // A finger held still on the words of the quoting row is the browser's hold for selecting, not the menu's:
      // past the menu's own hold delay the message menu must not have opened, nor locked the page's pointers, so
      // the box those words open stands free to be pressed.
      const word = await spanOf(page, ANSWER_ID, "engine life gets short");

      await finger.press({ x: word.from.x + 2, y: word.from.y }, { holdMs: 1_200 });
      expect(await page.locator('[role="menu"]').count()).toBe(0);
      expect(await page.evaluate(() => getComputedStyle(document.body).pointerEvents)).not.toBe("none");

      // And when the browser takes the stream away for its own gesture — a cancel, no lift — the press is released
      // all the same, so words chosen after it still open the box.
      await finger.cancel({ x: word.from.x + 2, y: word.from.y }, { holdMs: 800 });

      // A hold on the words is the browser's own selection, which a headless browser does not make, so the words it
      // would select are selected for it.
      await page.evaluate((id) => {
        const root = document.querySelector(`[data-message="m${id}"] div[data-words]`)!;
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);

        for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
          const at = node.nodeValue!.indexOf("engine life gets short");

          if (at >= 0) getSelection()!.setBaseAndExtent(node, at, node, at + "engine life gets short".length);
        }
      }, ANSWER_ID);
      await page.locator("[data-quote-menu]").waitFor({ timeout: 10_000 });
      await finger.tap(await centreOf(page, `[data-quote-menu] button[aria-label='${say("room.action.quote")}']`));
      await page.locator("[data-quote-panel]").waitFor({ timeout: 10_000 });

      // Enter breaks the line on a phone; the button adds.
      const note = page.locator("[data-quote-panel] textarea");

      await note.fill("Why");
      await note.press("Enter");
      expect(await note.inputValue()).toBe("Why\n");
      await finger.tap(await centreOf(page, "[data-quote-panel] button:has-text('" + say("room.action.quote_add") + "')"));
      await page.locator("[data-quote-chip]").first().waitFor();
      await waitMarks(page, 1);
      // Adding the passage ends the asking, and the row goes back to what it was.
      await page.locator(`[data-message="m${ANSWER_ID}"][data-quoting]`).waitFor({ state: "detached" });
    } finally {
      await context.close();
    }
  }, 120_000);

  // A row asked to quote can be given up on, and its menu — the reply with it — opens again: by the hint's cancel, a
  // press elsewhere, Esc where there is a keyboard, and the same message pressed once more, which opens the menu at once.
  for (const phone of [true, false]) {
    const ways = ["the hint's cancel", "a press elsewhere", "the message pressed again", ...(phone ? [] : ["Esc"])];

    for (const way of ways) {
      test(`gives up asking to quote by ${way} and opens the message's menu again on ${phone ? "a phone" : "a desktop"}`, async () => {
        const { context } = await roomContext(phone ? { ...devices["Pixel 5"] } : { viewport: { width: 1280, height: 900 } });

        try {
          const page = await openRoom(context);
          const bubble = page.locator(`[data-message="m${ANSWER_ID}"] [data-bubble]`).first();
          const reply = page.getByRole("menuitem", { name: say("room.action.reply") });
          const press = async (): Promise<void> => {
            if (phone) await bubble.tap();
            else await bubble.click({ button: "right", force: true });
          };

          await press();
          await page.getByRole("menuitem", { name: say("room.action.quote") }).click();
          await page.locator(`[data-message="m${ANSWER_ID}"][data-quoting]`).waitFor({ timeout: 10_000 });
          await page.getByText(say("room.status.quote_choose_words")).waitFor({ timeout: 10_000 });
          await page.locator('[role="menu"]').waitFor({ state: "detached", timeout: 10_000 });

          if (way === "the message pressed again") {
            await press();
          } else {
            if (way === "the hint's cancel") await page.locator('[role="status"]').getByRole("button", { name: say("common.action.cancel") }).click();
            else if (way === "a press elsewhere") await page.locator("[data-composer-words]").first().click();
            else await page.keyboard.press("Escape");

            await page.locator(`[data-message="m${ANSWER_ID}"][data-quoting]`).waitFor({ state: "detached", timeout: 10_000 });
            await page.getByText(say("room.status.quote_choose_words")).waitFor({ state: "detached", timeout: 10_000 });
            await press();
          }

          await reply.waitFor({ timeout: 10_000 });
          await page.locator(`[data-message="m${ANSWER_ID}"][data-quoting]`).waitFor({ state: "detached", timeout: 10_000 });
        } finally {
          await context.close();
        }
      }, 120_000);
    }
  }

  test("stands the whole reply and the chosen passages in one row of chips over the box", async () => {
    const { context } = await roomContext({ viewport: { width: 1280, height: 900 } });

    try {
      const page = await openRoom(context);

      // A passage chosen from the answer stands as a chip.
      await drag(page, ANSWER_ID, "power band");
      await page.locator("[data-quote-panel] textarea").fill("A note");
      await page.locator("[data-quote-panel]").getByRole("button", { name: say("room.action.quote_add") }).click();
      await page.locator("[data-quote-chip]").first().waitFor();

      // The whole reply to another message stands beside it as a chip of its own.
      await page.locator(`[data-message="m${LOOKALIKE_ID}"] [data-bubble]`).first().click({ button: "right", force: true });
      await page.getByRole("menuitem", { name: say("room.action.reply") }).click();

      const replyChip = page.locator("[data-quote-chips] [data-reply-bar]");

      await replyChip.waitFor({ timeout: 10_000 });
      expect(await page.locator("[data-quote-chip]").count()).toBe(2);
      expect(await replyChip.innerText()).toContain("member");
      expect(await page.locator("[data-quote-chips]").innerText()).toContain("A note");

      // The reply's x drops only the reply; the passage stays.
      await replyChip.getByRole("button", { name: say("room.action.cancel_reply") }).click();
      await replyChip.waitFor({ state: "detached" });
      expect(await page.locator("[data-quote-chip]").count()).toBe(1);
    } finally {
      await context.close();
    }
  }, 120_000);

  test("stands the quote box inside a short phone's screen", async () => {
    const { context } = await roomContext({ viewport: { width: 320, height: 568 } });

    try {
      const page = await openRoom(context);

      // At this height the day mark holds over the answer's first line, so the passage is taken from the bullet
      // below it rather than from words standing under the mark.
      await drag(page, ANSWER_ID, "engine life gets short");

      const box = await page.locator("[data-quote-panel]").boundingBox();
      const screen = page.viewportSize()!;
      const maxHeight = await page.locator("[data-quote-panel]").evaluate((element) => Number.parseFloat(getComputedStyle(element).maxHeight));

      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(screen.width);
      expect(box!.y).toBeGreaterThanOrEqual(0);
      expect(box!.y + box!.height).toBeLessThanOrEqual(screen.height);
      expect(maxHeight).toBeLessThanOrEqual(screen.height);
    } finally {
      await context.close();
    }
  }, 120_000);
});
