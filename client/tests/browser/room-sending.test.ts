import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser } from "playwright-core";
import type { ArchivedMessage } from "../../apps/web/shared/types";

// Lines sent from the room screen (docs/web.md, the room screen's section on a message being sent): three sends fired
// at once stand as three rows in the order sent, each its one row while the archive carries them before their send
// answers; and the Enter that ends a Korean composition sends nothing. It drives the console
// tests/support/browser-console.ts stands up, serving the room's page through the page's own routes; the suite stands
// up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
// The owner's account, the harness's first, to which the owner's sender is linked: what is archived under that sender
// stands as the reader's own, on the right, for that account alone.
const ACCOUNT = { name: "agent-topbar", password: "fixture-password-1558" };
const ROOM = 43;
// The owner's number, the one the receiver's stand-in names: the owner's words are archived under it.
const OWNER = 42;
// The sender the harness's receiver names as the owner's, which every message the owner sends is archived under.
const OWNER_SENDER = 1;
// A four-pixel checker, a PNG.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAGElEQVR4nGNwaHjwwMEBQjLAWUCSAacMAHBSGAE11lAnAAAAAElFTkSuQmCC", "base64");

const earlier: ArchivedMessage = {
  chatId: ROOM, messageId: "9000", senderId: 7, senderName: "person-b", sentAt: Math.floor(Date.now() / 1000) - 600, text: "said before",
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

describe.skipIf(!origin || !touchReady())("a line being sent", () => {
  test("three sends fired at once stand as three rows from the press on, in the order sent, each its one row for good", async () => {
    const context = await browser!.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block", reducedMotion: "reduce" });
    const at = cookie.indexOf("=");
    const archive: ArchivedMessage[] = [earlier];
    const sent: string[] = [];
    let reads = 0;
    let next = 9100;

    // The receiver files each send's message before it answers the send, and the archive is read while the send is
    // still out; the send then answers with the number it filed.
    async function files(message: Omit<ArchivedMessage, "messageId">): Promise<string> {
      const messageId = String(next++);
      const from = reads;

      archive.push({ ...message, messageId });
      for (let waited = 0; reads === from && waited < 30_000; waited += 100) await Bun.sleep(100);
      await Bun.sleep(300);

      return messageId;
    }

    await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
    await context.route(/\/api\/control$/, (route) => route.fulfill({ json: { reachable: true, ownerChatId: OWNER } }));
    await context.route(new RegExp(`/api/rooms/${ROOM}/messages(\\?|$)`), (route) => {
      const after = new URL(route.request().url()).searchParams.get("after");

      reads += 1;

      return route.fulfill({ json: { messages: archive.filter((one) => after === null || Number(one.messageId) > Number(after)), judgements: [], hasMore: false } });
    });
    await context.route(new RegExp(`/api/rooms/${ROOM}/say$`), async (route) => {
      const text = String((route.request().postDataJSON() as { text?: unknown }).text ?? "");

      sent.push(text);

      const messageId = await files({ chatId: ROOM, senderId: OWNER_SENDER, senderName: "owner", sentAt: Math.floor(Date.now() / 1000), text, imagePath: null, replyToMessageId: null });

      await route.fulfill({ json: { messageId } });
    });
    await context.route(new RegExp(`/api/rooms/${ROOM}/attach$`), async (route) => {
      sent.push("picture");

      const messageId = await files({ chatId: ROOM, senderId: OWNER_SENDER, senderName: "owner", sentAt: Math.floor(Date.now() / 1000), text: "", imagePath: `data/images/${ROOM}/burst.jpg`, replyToMessageId: null });

      await route.fulfill({ json: { sent: [{ name: "b.png", messageId }], failed: [], checking: [] } });
    });
    await context.route(new RegExp(`/api/images/${ROOM}/\\d+$`), (route) => route.fulfill({ body: PNG, contentType: "image/png" }));

    try {
      const page = await context.newPage();

      await page.goto(`${origin}/rooms/${ROOM}`, { waitUntil: "load" });
      await page.locator(`[data-message="m${earlier.messageId}"]`).waitFor({ timeout: 30_000 });

      // Every frame: the rows after the earlier one, each by the element it is drawn in, so a row drawn again in a
      // new element, gone for a frame or out of its order shows.
      await page.evaluate(`(() => {
        window.__burst = [];
        const ids = new WeakMap();
        let made = 0;
        const look = () => {
          const rows = [...document.querySelectorAll("[data-message]")].slice(1);
          const seen = rows.map((row) => { if (!ids.has(row)) ids.set(row, ++made); return ids.get(row); }).join(",");
          const last = window.__burst[window.__burst.length - 1];

          if (last !== seen) window.__burst.push(seen);
          requestAnimationFrame(look);
        };

        requestAnimationFrame(look);
      })()`);

      const box = page.locator("[data-composer-words]").first();

      await box.fill("first of three");
      await box.press("Enter");
      await box.fill("second of three");
      await box.press("Enter");
      await page.locator('input[type="file"]').first().setInputFiles({ name: "b.png", mimeType: "image/png", buffer: PNG });
      await page.locator("[data-picked]").first().waitFor();
      await box.press("Enter");

      for (let waited = 0; sent.length < 3 && waited < 90_000; waited += 200) await Bun.sleep(200);
      expect(sent).toEqual(["first of three", "second of three", "picture"]);
      await page.waitForFunction(() => [...document.querySelectorAll("[data-message]")].every((row) => row.getAttribute("data-message")!.startsWith("m")), undefined, { timeout: 30_000 });
      await page.waitForTimeout(2_500);

      const frames = (await page.evaluate("window.__burst")) as string[];
      // From the frame the third row first stood, the same three elements in the same order, and nothing else.
      const standing = frames.filter((frame) => frame.split(",").length >= 3);

      expect(frames.filter((frame) => frame !== "" && frame.split(",").length > 3)).toEqual([]);
      expect([...new Set(standing)]).toHaveLength(1);
      expect(frames.slice(frames.indexOf(standing[0]!))).toEqual([standing[0]!]);
      expect(await page.locator("[data-message]").evaluateAll((rows) => rows.map((row) => row.textContent?.includes("first of three") ? 1 : row.textContent?.includes("second of three") ? 2 : row.querySelector("img") !== null ? 3 : 0))).toEqual([0, 1, 2, 3]);
    } finally {
      await context.close();
    }
  }, 240_000);

  test("is not sent by the Enter that ends a Korean composition, and is by the Enter after it", async () => {
    const context = await browser!.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block", reducedMotion: "reduce" });
    const at = cookie.indexOf("=");
    const said: string[] = [];

    await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
    await context.route(/\/api\/control$/, (route) => route.fulfill({ json: { reachable: true, ownerChatId: OWNER } }));
    await context.route(new RegExp(`/api/rooms/${ROOM}/messages(\\?|$)`), (route) => route.fulfill({ json: { messages: [earlier], judgements: [], hasMore: false } }));
    await context.route(new RegExp(`/api/rooms/${ROOM}/say$`), (route) => {
      said.push(String((route.request().postDataJSON() as { text?: unknown }).text ?? ""));

      return route.fulfill({ json: { messageId: "9001" } });
    });
    await context.route(new RegExp(`/api/rooms/${ROOM}/answerers$`), (route) => route.fulfill({ json: { default: "", voice: null, agents: [] } }));

    try {
      const page = await context.newPage();

      await page.goto(`${origin}/rooms/${ROOM}`, { waitUntil: "load" });
      await page.locator(`[data-message="m${earlier.messageId}"]`).waitFor({ timeout: 60_000 });

      const box = page.locator("[data-composer-words]").first();

      await box.click();

      const input = await context.newCDPSession(page);
      // A Hangul syllable (U+D55C), built from its code point so no Korean letter stands in the file.
      const syllable = String.fromCodePoint(0xd55c);

      await input.send("Input.imeSetComposition", { text: syllable, selectionStart: 1, selectionEnd: 1 });
      await input.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Process", code: "Enter", windowsVirtualKeyCode: 229 });
      await input.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
      await Bun.sleep(500);
      expect(said).toEqual([]);

      await input.send("Input.insertText", { text: syllable });
      await box.press("Enter");

      for (let waited = 0; said.length === 0 && waited < 30_000; waited += 100) await Bun.sleep(100);
      expect(said).toEqual([syllable]);
    } finally {
      await context.close();
    }
  }, 180_000);
});
