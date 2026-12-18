import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";

import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser } from "playwright-core";

// The monitor's logs tab on a desk (docs/web.md, 「Monitor's logs tab」): its search shares the tab row with the
// category and the level, where the row leaves it less than a box needs, so it stands as the layer's search button
// that drops the field open at a comfortable width; what is typed there narrows the lines read.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up, and serves
// the log sources and the lines through the page's own routes. Nothing waits on a clock of the test's.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "monitor-logs", password: "fixture-password-3689" };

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

describe.skipIf(!origin || !touchReady())("the monitor logs tab's search on a desk", () => {
  test("stands as a button in the tab row, drops the field open with the focus, and the words narrow the lines read", async () => {
    const context = await browser!.newContext({ viewport: { width: 1_280, height: 800 }, serviceWorkers: "block", reducedMotion: "reduce" });
    const at = cookie.indexOf("=");

    await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
    await context.route("**/api/monitor/log-sources", (route) => route.fulfill({ json: { categories: [] } }));
    const searched = Promise.withResolvers<void>();

    await context.route("**/api/monitor/logs**", (route) => {
      if (new URL(route.request().url()).searchParams.get("q") === "timeout") searched.resolve();

      return route.fulfill({ json: { lines: [], next: null, head: null, gap: false } });
    });

    const page = await context.newPage();

    try {
      await page.goto(`${origin}/monitor?tab=logs`, { waitUntil: "domcontentloaded" });

      const searchName = wording("common.aria.search_named", { name: wording("monitor_logs.aria.list") });
      const button = page.locator(`button[aria-label="${searchName}"]`);

      // The tab row leaves the search less than a box needs, so it stands as the layer's button, with no field beside it.
      await button.waitFor({ timeout: 60_000 });
      expect(await page.locator(`input[aria-label="${wording("monitor_logs.label.search")}"]`).count()).toBe(0);

      await button.click();

      // The field drops open below the button, takes the focus and is wider than the button's place.
      const field = page.locator(`input[aria-label="${searchName}"]`);

      await field.waitFor({ timeout: 20_000 });
      await page.waitForFunction((name: string) => document.activeElement?.getAttribute("aria-label") === name, searchName, { timeout: 20_000 });

      const box = await field.boundingBox();

      expect(box).not.toBeNull();
      expect(box!.width).toBeGreaterThanOrEqual(240);

      // What is typed reaches the address and the read the lines come from.
      await page.keyboard.type("timeout");
      await page.waitForFunction(() => new URL(location.href).searchParams.get("q") === "timeout", undefined, { timeout: 10_000 });
      expect(await field.inputValue()).toBe("timeout");
      await searched.promise;

      await page.keyboard.press("Escape");
    } finally {
      await context.close();
    }
  }, 120_000);
});
