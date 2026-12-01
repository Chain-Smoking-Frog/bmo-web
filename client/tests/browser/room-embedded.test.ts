import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, Page } from "playwright-core";

// A room embedded (docs/web.md, 「A room embedded」): a room's page asked with `embed=1` stands bare — its conversation
// and its input, with no sidebar of the shell — inside a frame of the console's own page, and the same page asked
// plainly stands in the shell. A page of another site may frame neither, and the console frames no other page.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "room-head", password: "fixture-password-3051" };
const CHAT = 42;
const PHONE = { width: 360, height: 780 };
const DESK = { width: 1280, height: 900 };
// A test signs in, loads the console and opens a room, each at the dev server's pace.
const TEST_MS = 120_000;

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

async function signedIn(viewport: { width: number; height: number }): Promise<Page> {
  const context = await browser!.newContext({ viewport, hasTouch: viewport.width < 600, isMobile: viewport.width < 600 });
  const [name, value] = cookie.split("=");

  await context.addCookies([{ name: name!, value: value!, url: origin! }]);

  return context.newPage();
}

// A page of the console's own origin that frames `path`, as a bundle's screen does.
async function framing(page: Page, path: string): Promise<void> {
  await page.goto(`${origin}/api/health`);
  await page.setContent(`<iframe id="room" src="${origin}${path}" style="width:100%;height:100vh;border:0"></iframe>`);
}

describe.skipIf(!origin || !touchReady())("a room embedded", () => {
  test("stands bare in a frame of the console's own, with its input and no shell, at a desk's width and a phone's", async () => {
    for (const viewport of [DESK, PHONE]) {
      const page = await signedIn(viewport);

      await framing(page, `/rooms/${CHAT}?embed=1`);

      const room = page.frameLocator("#room");

      await room.locator("textarea").first().waitFor();
      expect(await room.locator("#member, [data-slot='sidebar']").count()).toBe(0);
      await page.close();
    }
  }, TEST_MS);

  test("asked plainly, the room stands in the shell, and only the embedded page may be framed", async () => {
    const page = await signedIn(DESK);
    const plain = await page.goto(`${origin}/rooms/${CHAT}`);

    expect(plain?.headers()["content-security-policy"]).toBe("frame-ancestors 'none'");
    await page.locator("textarea").first().waitFor();

    const embedded = await page.goto(`${origin}/rooms/${CHAT}?embed=1`);

    expect(embedded?.headers()["content-security-policy"]).toBe("frame-ancestors 'self'");
    await page.close();
  }, TEST_MS);
});
