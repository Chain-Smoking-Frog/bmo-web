import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, Page } from "playwright-core";
import type { ArchivedMessage, Judgement } from "../../apps/web/shared/types";

// Copying one message from its menu (docs/web.md, 「What a copy holds」): the message and its own verdicts, the
// answer it drew standing as its word alone, and nothing of any other message's words. It drives the console
// tests/support/browser-console.ts stands up, serving the room's page through the page's own route; the suite
// stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "room-copy", password: "fixture-password-2254" };
const ROOM = 43;
const NOW = Math.floor(Date.now() / 1000);

const asked: ArchivedMessage = {
  chatId: ROOM, messageId: "14319", senderId: 7, senderName: "person-b", sentAt: NOW - 120, text: "the question asked", imagePath: null,
  replyToMessageId: null
};
const answer: ArchivedMessage = {
  chatId: ROOM, messageId: "14320", senderId: 0, senderName: "agent-a", sentAt: NOW - 60, text: "the answer's own words", imagePath: null,
  replyToMessageId: "14319", agent: true
};
const verdicts: Judgement[] = [
  { id: 1, chatId: ROOM, messageId: "14319", stage: "people-search", verdict: "SKIP: no candidates", detail: null, createdAt: NOW - 110 },
  { id: 2, chatId: ROOM, messageId: "14319", stage: "chat", verdict: "REPLY: the answer's own words", detail: "the answer's own words", createdAt: NOW - 61 }
];

let browser: Browser | null = null;
let cookie = "";

// The copy reaches the clipboard only once what its chips read only when opened has been read for it, so the
// clipboard is read once it holds the copied message's own line, never at the moment the menu item is pressed.
async function copiedText(page: Page, messageId: string): Promise<string> {
  const line = `#${messageId}: `;
  const deadline = Date.now() + 20_000;
  let text = "";

  while (!text.includes(line) && Date.now() < deadline) {
    await page.waitForTimeout(100);
    text = await page.evaluate(async () => await navigator.clipboard.readText());
  }

  return text;
}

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

describe.skipIf(!origin || !touchReady())("copying a message", () => {
  test("copies the message and its own verdicts, the answer it drew as its word alone", async () => {
    const context = await browser!.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block", reducedMotion: "reduce", permissions: ["clipboard-read", "clipboard-write"] });
    const at = cookie.indexOf("=");

    await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
    await context.route(new RegExp(`/api/rooms/${ROOM}/messages`), (route) => route.fulfill({ json: { messages: [asked, answer], judgements: verdicts, hasMore: false } }));

    try {
      const page = await context.newPage();

      await page.goto(`${origin}/rooms/${ROOM}`, { waitUntil: "load" });

      const message = page.locator(`[data-message="m${asked.messageId}"]`);

      await message.waitFor({ timeout: 20_000 });
      await message.getByText(asked.text).click({ button: "right" });
      await page.getByRole("menuitem", { name: wording("common.action.copy"), exact: true }).click();

      const copied = await copiedText(page, asked.messageId);

      expect(copied).toContain(`#${asked.messageId}: ${asked.text}`);
      expect(copied).toContain("SKIP: no candidates");
      expect(copied).toMatch(/: REPLY$/m);
      expect(copied).not.toContain(answer.text);
    } finally {
      await context.close();
    }
  }, 90_000);

  test("copies an answer with every chip's content: its draft rounds and its tool calls, read for the copy", async () => {
    const context = await browser!.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block", reducedMotion: "reduce", permissions: ["clipboard-read", "clipboard-write"] });
    const at = cookie.indexOf("=");
    const drafted: ArchivedMessage = {
      ...answer,
      messageId: "14321",
      text: "an answer drafted and checked",
      drafts: { round: "round:7", asked: 1, end: "message", reads: [] },
      actions: { agent: "agent-a", runs: ["run-7"], documents: 0, held: 0, tools: 1, brain: 0, records: [] }
    };
    const rows = [
      { id: 1, number: 1, question: "review", kind: "stage", answerChars: 70, changed: false, outcome: "pass", detail: null, ms: 10_939, at: NOW - 50, answer: null, reads: [] },
      { id: 2, number: 2, question: "", kind: "end", answerChars: 0, changed: false, outcome: "message", detail: null, ms: 0, at: NOW - 49, answer: null, reads: [] }
    ];
    const logLine = (id: number, kind: string, fields: Record<string, unknown>) => ({
      id, agent: "agent-a", run: "run-7", chatId: ROOM, at: NOW - 55, kind, name: "bash", tool: { name: "bash", icon: null }, parent: null, ref: "call-7",
      state: null, truncated: false, text: "", patches: [], patchesMore: 0, ...fields
    });

    await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
    await context.route(new RegExp(`/api/rooms/${ROOM}/messages`), (route) => route.fulfill({ json: { messages: [asked, drafted], judgements: verdicts, hasMore: false } }));
    await context.route(new RegExp(`/api/rooms/${ROOM}/drafts`), (route) => route.fulfill({ json: { rows } }));
    await context.route(/\/api\/agents\/agent-a\/log/, (route) =>
      route.fulfill({ json: { lines: [logLine(1, "tool", { text: "ls -la" }), logLine(2, "tool-result", { state: "succeeded", text: "x".repeat(1_234) })], hasMore: false } })
    );

    try {
      const page = await context.newPage();

      await page.goto(`${origin}/rooms/${ROOM}`, { waitUntil: "load" });

      const message = page.locator(`[data-message="m${drafted.messageId}"]`);

      await message.waitFor({ timeout: 20_000 });
      await message.getByText(drafted.text).click({ button: "right" });
      await page.getByRole("menuitem", { name: wording("common.action.copy"), exact: true }).click();

      const copied = await copiedText(page, drafted.messageId);

      expect(copied).toContain(`#${drafted.messageId}: ${drafted.text}`);
      expect(copied).toContain(wording("room.label.chip_drafts"));
      expect(copied).toContain(`review ${wording("room.label.draft_kind_stage")} ${wording("room.label.draft_outcome_pass")}`);
      expect(copied).toContain("10,939ms");
      expect(copied).toContain(wording("room.label.chip_tools"));
      expect(copied).toContain(`bash: ${wording("room.label.copy_result_chars", { n: "1,234" })}`);
      expect(copied).not.toContain(asked.text);
    } finally {
      await context.close();
    }
  }, 90_000);

  // Words chosen by dragging the mouse across a bubble (docs/web.md, 「What a copy holds」): both of the
  // clipboard's forms hold the lines, the list and the code as the bubble draws them, a blank line where it draws
  // one and none where it draws none, and neither carries the code box's language name; the HTML keeps its lines
  // once every style is dropped, as a rich paste drops them. A bubble drawn from markdown and one drawn from its
  // formatting entities are copied alike.
  const markdownText = "first line\nsecond **bold** line\n\n- item one\n- item two\n\n1. numbered\n\n```shell\nls -la\n  echo hi\n```\nafter code";
  const entityText = "line one\nsay bold\n• a\n• b\nls -la\n  echo hi\nend";
  const bubbles = [
    {
      kind: "markdown",
      message: { ...answer, messageId: "14322", text: markdownText },
      words: ".markdown--message",
      // The code box ends its own line and the bubble draws one blank line under it.
      copied: "first line\nsecond bold line\n\n• item one\n• item two\n\n1. numbered\nls -la\n  echo hi\n\nafter code",
      bold: "<b>bold</b>"
    },
    {
      kind: "formatting entities",
      message: {
        ...asked,
        messageId: "14323",
        text: entityText,
        formats: [
          { offset: entityText.indexOf("bold"), length: 4, kind: "bold" as const },
          { offset: entityText.indexOf("ls -la"), length: "ls -la\n  echo hi".length, kind: "pre" as const, language: "shell" }
        ]
      },
      words: ".tg-message",
      copied: entityText,
      bold: "<b>bold</b>"
    }
  ];

  for (const bubble of bubbles) {
    for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
      test(`a mouse selection across a bubble of ${bubble.kind} keeps its formatting, ${viewport.width} wide`, async () => {
        const context = await browser!.newContext({ viewport, serviceWorkers: "block", reducedMotion: "reduce", permissions: ["clipboard-read", "clipboard-write"] });
        const at = cookie.indexOf("=");

        await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
        await context.route(new RegExp(`/api/rooms/${ROOM}/messages`), (route) =>
          route.fulfill({ json: { messages: [bubble.message.messageId === asked.messageId ? answer : asked, bubble.message], judgements: [], hasMore: false } })
        );

        try {
          const page = await context.newPage();

          await page.goto(`${origin}/rooms/${ROOM}`, { waitUntil: "load" });

          const shown = page.locator(`[data-message="m${bubble.message.messageId}"] [data-words] ${bubble.words}`);

          await shown.locator("pre").first().waitFor({ timeout: 20_000 });

          // The drag from the first letter's left edge to the last letter's right edge, as a hand makes it.
          const drag = async (from: string, to: string): Promise<{ text: string; html: string; bareLines: string }> => {
            const ends = await shown.evaluate((element, [first, last]) => {
              const texts: Text[] = [];
              const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);

              for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) texts.push(node as Text);

              const place = (word: string, end: boolean) => {
                const text = texts.find((each) => each.nodeValue!.includes(word))!;
                const offset = text.nodeValue!.indexOf(word) + (end ? word.length - 1 : 0);
                const range = document.createRange();

                range.setStart(text, offset);
                range.setEnd(text, offset + 1);

                const box = range.getBoundingClientRect();

                return { x: end ? box.right - 1 : box.left + 1, y: box.top + box.height / 2 };
              };

              return [place(first!, false), place(last!, true)];
            }, [from, to]);

            // A press inside a standing selection drags it, so every drag starts from no selection.
            await page.evaluate(() => document.getSelection()?.removeAllRanges());
            await page.mouse.move(ends[0]!.x, ends[0]!.y);
            await page.mouse.down();
            await page.mouse.move(ends[1]!.x, ends[1]!.y, { steps: 8 });
            await page.mouse.up();
            await page.keyboard.press("ControlOrMeta+c");

            return await page.evaluate(async () => {
              const [item] = await navigator.clipboard.read();
              const text = await (await item!.getType("text/plain")).text();
              const html = await (await item!.getType("text/html")).text();
              const pasted = document.createElement("div");

              pasted.innerHTML = html;
              pasted.querySelectorAll("*").forEach((each) => each.removeAttribute("style"));
              pasted.style.cssText = "position: fixed; left: -100000px; white-space: normal;";
              document.body.appendChild(pasted);

              const bareLines = pasted.innerText;

              pasted.remove();

              return { text, html, bareLines };
            });
          };

          const whole = await drag(bubble.copied.split("\n")[0]!, bubble.copied.split("\n").at(-1)!);

          expect(whole.text).toBe(bubble.copied);
          expect(whole.bareLines).toBe(bubble.copied);
          expect(whole.html).toContain(bubble.bold);
          expect(whole.html).not.toContain("class=");
          expect(whole.html).not.toContain("<!--");

          const code = await drag("ls -la", "echo hi");

          expect(code.text).toBe("ls -la\n  echo hi");
          expect(code.html).toContain("<pre");
        } finally {
          await context.close();
        }
      }, 90_000);
    }
  }
});
