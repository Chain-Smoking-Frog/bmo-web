import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { PASTE_ENTRY_CHARS } from "../../apps/web/shared/config";
import { wordingIn } from "../../apps/web/shared/wording";

import type { Browser, BrowserContext, Locator, Page } from "playwright-core";
import type { ArchivedMessage } from "../../apps/web/shared/types";

// A long paste in the room's box stands as a chip in the words: made by the paste, dragged to another place in
// the words, taken out by its button, Backspace or Delete, and sent as a fenced block where it stood. The console is
// the one in BMO_CONSOLE_TEST_URL; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const WRITER = { name: "room-writer", password: "fixture-password-2401" };
const READER = { name: "room-reader", password: "fixture-password-2402" };
const ROOM = 43;
const EARLIER: ArchivedMessage = {
  chatId: ROOM, messageId: "9500", senderId: 7, senderName: "person-b", sentAt: Math.floor(Date.now() / 1000) - 600,
  text: "said before", imagePath: null, replyToMessageId: null
};

const PASTED_LINES = Array.from({ length: 30 }, (_, at) => `pasted line ${at + 1} of the long text`);
const PASTED: ArchivedMessage = {
  chatId: ROOM, messageId: "9600", senderId: 7, senderName: "person-b", sentAt: Math.floor(Date.now() / 1000) - 300,
  text: `before\n\`\`\`paste\n${PASTED_LINES.join("\n")}\n\`\`\``, imagePath: null, replyToMessageId: null
};
const say = wordingIn("ko");

let browser: Browser | null = null;

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

// A page standing in a member's login, with the room's message page served as a fixture and every line sent
// gathered into `said`.
async function roomOf(
  account: { name: string; password: string },
  said: string[],
  viewport: { width: number; height: number } = { width: 1280, height: 900 }
): Promise<BrowserContext> {
  const login = await fetch(`${origin}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(account)
  });

  expect(login.ok).toBe(true);

  const cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  const at = cookie.indexOf("=");
  const context = await browser!.newContext({ viewport, serviceWorkers: "block", reducedMotion: "reduce", permissions: ["clipboard-read", "clipboard-write"] });

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route(/\/api\/control$/, (route) => route.fulfill({ json: { reachable: true, ownerChatId: 42 } }));
  await context.route(new RegExp(`/api/rooms/${ROOM}/messages(\\?|$)`), (route) =>
    route.fulfill({ json: { messages: [EARLIER, PASTED], judgements: [], hasMore: false } })
  );
  await context.route(new RegExp(`/api/rooms/${ROOM}/say$`), (route) => {
    said.push(String((route.request().postDataJSON() as { text?: unknown }).text ?? ""));

    return route.fulfill({ json: { messageId: "9501" } });
  });
  await context.route(new RegExp(`/api/rooms/${ROOM}/answerers$`), (route) =>
    route.fulfill({ json: { default: "", voice: null, agents: [] } })
  );

  return context;
}

async function open(context: BrowserContext): Promise<{ page: Page; box: Locator }> {
  const page = await context.newPage();

  await page.goto(`${origin}/rooms/${ROOM}`, { waitUntil: "load" });
  await page.locator(`[data-message="m${EARLIER.messageId}"]`).waitFor({ timeout: 60_000 });

  return { page, box: page.locator("[data-composer-words]").first() };
}

const LONG = `first line of the paste\n${"word ".repeat(PASTE_ENTRY_CHARS / 5)}`.trimEnd();

async function paste(box: Locator, text: string): Promise<void> {
  await box.evaluate((element, words) => {
    const data = new DataTransfer();

    data.setData("text/plain", words);
    element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, text);
}

async function waitSaid(said: string[]): Promise<void> {
  for (let waited = 0; said.length === 0 && waited < 30_000; waited += 100) await Bun.sleep(100);
}

describe.skipIf(!origin || !touchReady())("a long paste in a room's box", () => {
  test("becomes a chip with no words of its own, short text stays words, and the send carries a fenced block", async () => {
    const said: string[] = [];
    const context = await roomOf(WRITER, said);

    try {
      const { page, box } = await open(context);

      await box.waitFor({ timeout: 60_000 });
      await box.click();
      await box.pressSequentially("short ");
      await paste(box, "a few words");
      expect(await page.locator("[data-paste-chip]").count()).toBe(0);
      expect(await box.innerText()).toContain("short a few words");

      await paste(box, LONG);
      expect(await page.locator("[data-paste-chip]").count()).toBe(1);
      expect(await box.innerText()).not.toContain("\uE000");

      await box.press("Enter");
      await waitSaid(said);

      expect(said).toEqual([`short a few words\n\`\`\`paste\n${LONG}\n\`\`\``]);
    } finally {
      await context.close();
    }
  }, 180_000);

  test("is dragged to another place in the words", async () => {
    const said: string[] = [];
    const context = await roomOf(WRITER, said);

    try {
      const { page, box } = await open(context);

      await box.waitFor({ timeout: 60_000 });
      await box.click();
      await box.pressSequentially("first second");
      await paste(box, LONG);
      await page.locator("[data-paste-chip]").dragTo(box, { targetPosition: { x: 2, y: 8 } });
      await box.press("Enter");
      await waitSaid(said);

      expect(said).toEqual([`\`\`\`paste\n${LONG}\n\`\`\`\nfirst second`]);
    } finally {
      await context.close();
    }
  }, 180_000);

  test("goes with Backspace, with Delete and with its button", async () => {
    const said: string[] = [];
    const context = await roomOf(WRITER, said);

    try {
      const { page, box } = await open(context);
      const chips = page.locator("[data-paste-chip]");

      await box.waitFor({ timeout: 60_000 });
      await box.click();
      await paste(box, LONG);
      await box.press("Backspace");
      expect(await chips.count()).toBe(0);

      await paste(box, LONG);
      await box.press("ArrowLeft");
      await box.press("Delete");
      expect(await chips.count()).toBe(0);

      await paste(box, LONG);
      await chips.locator("button").click();
      expect(await chips.count()).toBe(0);
      expect(said).toEqual([]);
    } finally {
      await context.close();
    }
  }, 180_000);

  test("keeps backticks, rules and short pasted text as typed words", async () => {
    const said: string[] = [];
    const context = await roomOf(WRITER, said);

    try {
      const { box } = await open(context);

      await box.waitFor({ timeout: 60_000 });
      await box.click();
      await box.pressSequentially("--- `a` ");
      await box.press("Control+e");
      await box.pressSequentially("b");
      await box.pressSequentially(" ");
      await paste(box, "x `c` y");
      await box.press("Enter");
      await waitSaid(said);

      expect(said).toEqual(["--- `a` b x `c` y"]);
    } finally {
      await context.close();
    }
  }, 180_000);

  test("is not sent by the Enter that ends a Korean composition, and is by the Enter after it", async () => {
    const said: string[] = [];
    const context = await roomOf(WRITER, said);

    try {
      const { page, box } = await open(context);

      await box.waitFor({ timeout: 60_000 });
      await box.click();

      const input = await context.newCDPSession(page);

      // A Hangul syllable (U+D55C), built from its code point so no Korean letter stands in the file
      const syllable = String.fromCodePoint(0xd55c);
      await input.send("Input.imeSetComposition", { text: syllable, selectionStart: 1, selectionEnd: 1 });
      await input.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Process", code: "Enter", windowsVirtualKeyCode: 229 });
      await input.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
      await Bun.sleep(500);
      expect(said).toEqual([]);

      await input.send("Input.insertText", { text: syllable });
      await box.press("Enter");
      await waitSaid(said);

      expect(said).toEqual([syllable]);
    } finally {
      await context.close();
    }
  }, 180_000);

  test("stands in the bubble at three lines, opens whole in a dialog that scrolls, and is copied and quoted from there", async () => {
    const said: string[] = [];
    const context = await roomOf(WRITER, said);

    try {
      const { page } = await open(context);
      const bubble = page.locator(`[data-message="m${PASTED.messageId}"] .tg-quote--closed`);

      await bubble.waitFor({ timeout: 60_000 });

      const closed = await bubble.evaluate((element) => ({
        shown: element.clientHeight,
        held: element.scrollHeight,
        line: Number.parseFloat(getComputedStyle(element).lineHeight),
        // The clip leaves 0.3em over the three lines.
        spare: Number.parseFloat(getComputedStyle(element).fontSize) * 0.3
      }));

      expect(closed.held).toBeGreaterThan(closed.shown);
      expect(closed.shown).toBeLessThanOrEqual(closed.line * 3 + closed.spare + 1);
      expect(closed.shown).toBeGreaterThan(closed.line * 2);

      await bubble.click();

      const sheet = page.locator("[data-paste-sheet]");

      await sheet.waitFor();
      expect(await sheet.innerText()).toContain(PASTED_LINES.at(-1)!);
      expect(await sheet.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);
      await sheet.evaluate((element) => {
        element.scrollTop = element.scrollHeight;
      });
      expect(await sheet.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
      await sheet.evaluate((element) => {
        element.scrollTop = 0;
      });

      const select = async (): Promise<void> => {
        const span = await sheet.evaluate((element, wanted) => {
          const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);

          for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
            const at = node.nodeValue!.indexOf(wanted);

            if (at < 0) continue;

            const range = document.createRange();

            range.setStart(node, at);
            range.setEnd(node, at + wanted.length);

            const rect = range.getBoundingClientRect();

            return { x1: rect.left + 1, x2: rect.right - 1, y: rect.top + rect.height / 2 };
          }

          throw new Error(`no ${wanted}`);
        }, PASTED_LINES[1]!);

        await page.mouse.move(span.x1, span.y);
        await page.mouse.down();
        await page.mouse.move(span.x2, span.y, { steps: 6 });
        await page.mouse.up();
        await page.locator("[data-quote-menu]").waitFor();
      };

      await select();
      expect((await page.evaluate(() => getSelection()?.toString() ?? "")).trim()).toBe(PASTED_LINES[1]!);
      await page.locator("[data-quote-menu]").getByRole("button", { name: say("common.action.copy") }).click();
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(PASTED_LINES[1]!);

      await select();
      await page.locator("[data-quote-menu]").getByRole("button", { name: say("room.action.quote") }).click();
      await page.locator("[data-quote-panel]").waitFor();
      expect(await sheet.isVisible()).toBe(true);
    } finally {
      await context.close();
    }
  }, 180_000);
});
