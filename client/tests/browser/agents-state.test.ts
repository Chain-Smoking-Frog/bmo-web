import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser } from "playwright-core";

// Where the old live address leads and what the roles tab counts (docs/web.md, 「Monitor screen」 and 「Agent management
// screen」): the old live address lands on the reader's own agents, and the roles tab counts the slots a reservation
// keeps. It drives the console tests/support/browser-console.ts stands up, whose agency keeps one worker slot by a
// reservation; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "agents-state", password: "fixture-password-3049" };

let browser: Browser | null = null;
let cookie = "";

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const login = await fetch(`${origin}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(ACCOUNT)
  });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

describe.skipIf(!origin || !touchReady())("what each agent is doing now", () => {
  test("is reached from the old live address on the reader's own agents, and the roles tab counts a reserved slot", async () => {
    const context = await browser!.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block", reducedMotion: "reduce" });
    const at = cookie.indexOf("=");

    await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

    try {
      const page = await context.newPage();

      await page.goto(`${origin}/live`, { waitUntil: "load" });
      await page.waitForURL(/\/organization\?company=me&tab=agents$/, { timeout: 15_000 });
      await page.locator("[data-own-agents]").waitFor({ timeout: 15_000 });

      // The roles tab counts the slot the worker's reservation keeps.
      await page.goto(`${origin}/organization?company=platform&tab=roles`, { waitUntil: "load" });
      await page.locator("#setting-role-worker").waitFor({ timeout: 15_000 });
      await page.locator("[data-settings-table] tbody tr").filter({ hasText: wording("agents.label.role_reserved", { n: "1" }) }).first().waitFor({ timeout: 15_000 });
    } finally {
      await context.close();
    }
  }, 120_000);
});
