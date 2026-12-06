import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, BrowserContext } from "playwright-core";

// A member's TODO panel (docs/web.md, the TODO panel's section), worked by hand at a desk's width and a phone's: a
// member who reads no live section reads the items their own supervisors filed — the console's job stand-in labels
// one item with each account — beside the page at a desk's width and in the drawer the title bar's TODO button opens
// at a phone's; an act on that item goes through, and the same act on another account's item answers as absent. It
// drives the console tests/support/browser-console.ts stands up; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const PERSON = { name: "agent-room-person", password: "fixture-password-3962" };
// The number a member's own item stands under in the job stand-in, past every item of the console's board.
const OWN_ITEM_BASE = 900_000;

let browser: Browser | null = null;
let cookie = "";
let account = 0;

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(PERSON) });

  cookie = (login.headers.get("set-cookie") ?? "").split(";")[0] ?? "";

  const board = (await (await fetch(`${origin}/api/todos`, { headers: { cookie } })).json()) as { queue: { id: number }[] };

  account = (board.queue[0]?.id ?? OWN_ITEM_BASE) - OWN_ITEM_BASE;
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
});

async function contextAt(width: number, height: number): Promise<BrowserContext> {
  const phone = width < 600;
  const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

  return context;
}

describe.skipIf(!origin || !touchReady())("a member's TODO panel", () => {
  test("holds the member's own items alone, and an act reaches their own item and no other account's", async () => {
    expect(account).toBeGreaterThan(0);

    const own = await fetch(`${origin}/api/todos`, {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ action: "append", id: OWN_ITEM_BASE + account, note: "More." })
    });

    expect(own.status).not.toBe(404);

    const other = await fetch(`${origin}/api/todos`, {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ action: "append", id: OWN_ITEM_BASE + account + 1, note: "More." })
    });

    expect(other.status).toBe(404);

    // The queue's order stays the live section's readers'.
    const order = await fetch(`${origin}/api/todos`, {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ action: "top", id: OWN_ITEM_BASE + account })
    });

    expect(order.status).toBe(404);
  });

  for (const [width, height] of [[1280, 900], [360, 780]] as const) {
    test(`stands their own item in the side panel of three tabs at ${width}px`, async () => {
      const context = await contextAt(width, height);

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/`, { waitUntil: "load" });

        if (width < 1280) {
          const open = page.getByRole("button", { name: wording("todo.action.open_todo") }).first();

          await open.waitFor({ timeout: 30_000 });
          await open.click();
        }

        // Below a desk's width the panel is the drawer the button opened, and the page's own aside stands hidden.
        const panel = width < 1280 ? page.getByRole("dialog") : page.locator("body");

        await panel.getByText(`Own item of ${account}`).first().waitFor({ timeout: 30_000 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);

        // A member's shell stands the same side panel as the administrator's: notices, TODO and artifacts.
        const tabs = panel.locator(`[aria-label="${wording("side.aria.tabs")}"]`).first().getByRole("tab");

        expect((await tabs.allInnerTexts()).map((one) => one.trim())).toEqual([wording("side.label.notices"), wording("side.label.todo"), wording("side.label.artifacts")]);
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
