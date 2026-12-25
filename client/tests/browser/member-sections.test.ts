import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, BrowserContext, Page } from "playwright-core";

// A member opens each of the console's own screens whose section they read, in the member's shell, and an address
// they may not open takes them to the first screen they may (docs/web.md, 「Access」). Its two members are the test console's own, each with the
// sections tests/support/browser-console.ts writes for them.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const DOCUMENTS_READER = { name: "documents-reader", password: "fixture-password-2880" };
const SECTION_READER = { name: "section-reader", password: "fixture-password-2881" };
// The console's own screens the section reader reads, one section each.
const SCREENS = ["/db", "/documents", "/organization", "/monitor"];
// The member's shell, by the sidebar it stands.
const MEMBER_SHELL = "#console-sidebar-member";

let browser: Browser | null = null;
const cookies = new Map<string, string>();

async function login(account: { name: string; password: string }): Promise<string> {
  const answer = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(account) });

  expect(answer.ok).toBe(true);

  return answer.headers.get("set-cookie")!.split(";")[0]!;
}

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  cookies.set(DOCUMENTS_READER.name, await login(DOCUMENTS_READER));
  cookies.set(SECTION_READER.name, await login(SECTION_READER));
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

async function contextFor(account: string): Promise<BrowserContext> {
  const context = await browser!.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block", reducedMotion: "reduce" });
  const cookie = cookies.get(account)!;
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

  return context;
}

// An address opened as a page drawn on the server: the status it was answered with and the path it ended on once
// the console's app took the page over.
async function opened(page: Page, address: string): Promise<{ status: number | null; path: string }> {
  const answer = await page.goto(`${origin}${address}`, { waitUntil: "load" });

  await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false, null, { timeout: 30_000 });

  return { status: answer?.status() ?? null, path: new URL(page.url()).pathname.replace(/^\/console/, "") };
}

describe.skipIf(!origin || !touchReady())("a member's own console screens", () => {
  test("each of the console's own screens opens to a member who reads its section, in the member's shell", async () => {
    const context = await contextFor(SECTION_READER.name);

    try {
      const page = await context.newPage();

      for (const screen of SCREENS) {
        expect({ screen, ...(await opened(page, screen)) }).toEqual({ screen, status: 200, path: screen });
        expect({ screen, shell: await page.locator(MEMBER_SHELL).count() }).toEqual({ screen, shell: 1 });
      }
    } finally {
      await context.close();
    }
  }, 180_000);

  test("an address a member may not open leads to the first screen they may", async () => {
    const context = await contextFor(DOCUMENTS_READER.name);

    try {
      const page = await context.newPage();

      // A screen of a section they do not read, and the administrator's home.
      expect(await opened(page, "/db")).toEqual({ status: 200, path: "/documents" });
      expect(await opened(page, "/")).toEqual({ status: 200, path: "/documents" });
    } finally {
      await context.close();
    }
  }, 120_000);
});
