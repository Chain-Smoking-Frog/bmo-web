import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wordingIn } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, Page } from "playwright-core";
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
  text: "The power band becomes very narrow and the torque comes all at once.\n\nThe engine life gets short, so a rebuild is due every few hours.\n\nFuel use climbs and the cooling grows heavy.",
  imagePath: null, replyToMessageId: null, agent: true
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

// Where words of a message stand on the screen: the start of their first line and the end of their last.
async function spanOf(page: Page, messageId: string, words: string): Promise<{ from: { x: number; y: number }; to: { x: number; y: number } }> {
  return await page.evaluate(
    ([id, wanted]) => {
      const root = document.querySelector(`[data-message="m${id}"] div[data-words]`)!;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);

      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        const at = node.nodeValue!.indexOf(wanted!);

        if (at < 0) continue;

        const range = document.createRange();

        range.setStart(node, at);
        range.setEnd(node, at + wanted!.length);

        const rects = [...range.getClientRects()];
        const first = rects[0]!;
        const last = rects[rects.length - 1]!;

        return { from: { x: first.left + 1, y: first.top + first.height / 2 }, to: { x: last.right - 1, y: last.top + last.height / 2 } };
      }

      throw new Error(`no ${wanted}`);
    },
    [messageId, words] as const
  );
}

// The words dragged across with the mouse, as a reader chooses them.
async function drag(page: Page, messageId: string, words: string): Promise<void> {
  const span = await spanOf(page, messageId, words);

  await page.mouse.move(span.from.x, span.from.y);
  await page.mouse.down();
  await page.mouse.move((span.from.x + span.to.x) / 2, span.to.y, { steps: 4 });
  await page.mouse.move(span.to.x, span.to.y, { steps: 4 });
  await page.mouse.up();
  await page.locator("[data-quote-panel]").waitFor();
}

async function marks(page: Page): Promise<number> {
  return await page.evaluate(() => CSS.highlights.get("bmo-quote")?.size ?? 0);
}

async function waitMarks(page: Page, count: number): Promise<void> {
  for (let waited = 0; (await marks(page)) !== count && waited < 10_000; waited += 100) await Bun.sleep(100);
  expect(await marks(page)).toBe(count);
}

describe.skipIf(!origin || !touchReady())("quoting passages of an agent's answer", () => {
  for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    test(`piles passages up as chips, marks them, and sends them as one message at ${viewport.width}px`, async () => {
      const context = await browser!.newContext({ viewport, serviceWorkers: "block", reducedMotion: "reduce" });
      const at = cookie.indexOf("=");
      const archive: ArchivedMessage[] = [answer];
      const sends: { text: string; replyTo?: string }[] = [];
      const edits: string[] = [];
      let next = 9400;

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
      await context.route(/\/api\/control$/, (route) => route.fulfill({ json: { reachable: true, ownerChatId: OWNER } }));
      await context.route(new RegExp(`/api/rooms/${ROOM}/messages(\\?|$)`), (route) => {
        const after = new URL(route.request().url()).searchParams.get("after");

        return route.fulfill({ json: { messages: archive.filter((one) => after === null || Number(one.messageId) > Number(after)), judgements: [], hasMore: false } });
      });
      await context.route(new RegExp(`/api/rooms/${ROOM}/say$`), async (route) => {
        const body = route.request().postDataJSON() as { text: string; replyTo?: string };
        const messageId = String(next++);

        sends.push(body);
        archive.push({ chatId: ROOM, messageId, senderId: OWNER_SENDER, senderName: "owner", sentAt: Math.floor(Date.now() / 1000), text: body.text, imagePath: null, replyToMessageId: body.replyTo ?? null });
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

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/rooms/${ROOM}`, { waitUntil: "load" });
        await page.locator(`[data-message="m${ANSWER_ID}"] div[data-words]`).getByText("power band", { exact: false }).waitFor({ timeout: 30_000 });

        // The first passage: the box stands beside it inside the screen, and its words go on the chip.
        await drag(page, ANSWER_ID, "power band becomes very narrow");

        const panel = await page.locator("[data-quote-panel]").boundingBox();

        expect(panel!.x).toBeGreaterThanOrEqual(0);
        expect(panel!.x + panel!.width).toBeLessThanOrEqual(viewport.width);
        expect(panel!.y + panel!.height).toBeLessThanOrEqual(viewport.height);

        const add = page.locator("[data-quote-panel]").getByRole("button", { name: say("room.quote.add") });

        expect((await add.boundingBox())!.height).toBeGreaterThanOrEqual(28);
        await page.locator("[data-quote-panel] textarea").fill("How to widen it?");
        await add.click();
        await page.locator("[data-quote-chip]").first().waitFor();
        await waitMarks(page, 1);

        // A second and a third; the third taken out again by its x.
        await drag(page, ANSWER_ID, "engine life gets short");
        await page.locator("[data-quote-panel] textarea").fill("How to make it last?");
        await page.locator("[data-quote-panel] textarea").press("Enter");
        await drag(page, ANSWER_ID, "cooling grows heavy");
        await page.locator("[data-quote-panel]").getByRole("button", { name: say("room.quote.add") }).click();
        await waitMarks(page, 3);
        expect(await page.locator("[data-quote-chip]").count()).toBe(3);
        await page.locator("[data-quote-chip]").nth(2).getByRole("button", { name: say("room.quote.remove_chip") }).click();
        await waitMarks(page, 2);
        expect(await page.locator("[data-quote-chip]").allInnerTexts()).toEqual(["How to widen it?", "How to make it last?"]);

        // Pointing at the first mark shows its words; they are changed there and the chip follows.
        const mark = await spanOf(page, ANSWER_ID, "band becomes");

        await page.mouse.move(mark.from.x + 4, mark.from.y);
        await page.locator("[data-quote-note]").getByText("How to widen it?").waitFor();
        await page.locator("[data-quote-note]").getByRole("button", { name: say("room.quote.edit") }).click();
        await page.locator("[data-quote-panel] textarea").fill("How to widen the band?");
        await page.locator("[data-quote-panel]").getByRole("button", { name: say("common.action.save") }).click();
        expect(await page.locator("[data-quote-chip]").first().innerText()).toBe("How to widen the band?");

        // The send: one message, the words first, each passage under the line naming the answer, as a reply to it.
        const box = page.locator("form textarea").first();

        await box.fill("Two questions");
        await box.press("Enter");
        await page.locator(`[data-message="m9400"] [data-passage-quote]`).nth(1).waitFor({ timeout: 30_000 });
        expect(sends.length).toBe(1);
        expect(sends[0]!.replyTo).toBe(ANSWER_ID);
        expect(sends[0]!.text.startsWith("Two questions\n\n")).toBe(true);
        expect(sends[0]!.text.match(new RegExp(`#${ANSWER_ID}`, "gu"))?.length).toBe(2);
        expect(sends[0]!.text).toContain("power band becomes very narrow");
        expect(sends[0]!.text).toContain("How to widen the band?");
        expect(sends[0]!.text).toContain("How to make it last?");
        expect(sends[0]!.text).not.toContain("cooling grows heavy");
        expect(await page.locator("[data-quote-chip]").count()).toBe(0);
        // The passages the sent message carries stay marked.
        await waitMarks(page, 2);

        // A sent passage's words changed from its mark edit the message.
        const sentMark = await spanOf(page, ANSWER_ID, "life gets");

        await page.mouse.move(sentMark.from.x + 4, sentMark.from.y);
        await page.locator("[data-quote-note]").getByText("How to make it last?").waitFor();
        await page.locator("[data-quote-note]").getByRole("button", { name: say("room.quote.edit") }).click();
        await page.locator("[data-quote-panel] textarea").fill("Rebuild interval?");
        await page.locator("[data-quote-panel] textarea").press("Enter");

        for (let waited = 0; edits.length === 0 && waited < 10_000; waited += 100) await Bun.sleep(100);
        expect(edits[0]).toContain("Rebuild interval?");
        expect(edits[0]).toContain("How to widen the band?");
        expect(edits[0]).not.toContain("How to make it last?");

        // The reply by Ctrl+Enter: the one passage goes at once as a reply.
        await page.mouse.move(1, 1);
        await drag(page, ANSWER_ID, "Fuel use climbs");
        await page.keyboard.press("Control+Enter");

        for (let waited = 0; sends.length < 2 && waited < 10_000; waited += 100) await Bun.sleep(100);
        expect(sends[1]!.replyTo).toBe(ANSWER_ID);
        expect(sends[1]!.text.match(/^> /gmu)?.length).toBe(1);
        expect(sends[1]!.text).toContain("Fuel use climbs");
      } finally {
        await context.close();
      }
    }, 180_000);
  }
});
