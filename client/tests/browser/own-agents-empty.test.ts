import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser } from "playwright-core";

// The reader's own node with no agent at all (docs/web.md, 「System and organisation」, the agents page with the reader's
// own node chosen), read at a desk's width and a phone's: the table stands empty and says so in the pack's words, inside
// the screen's width. It drives the console tests/support/browser-console.ts stands up, whose agency stand-in supplies
// this reader no agent; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "own-agents-none", password: "fixture-password-4116" };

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

describe.skipIf(!origin || !touchReady())("the reader's own node with no agent", () => {
  for (const [width, height] of [
    [1280, 900],
    [360, 780]
  ] as const) {
    test(`says its table is empty at ${width}px`, async () => {
      const phone = width < 600;
      const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, locale: "ko-KR", serviceWorkers: "block", reducedMotion: "reduce" });
      const at = cookie.indexOf("=");

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

      const page = await context.newPage();

      try {
        await page.goto(`${origin}/organization?company=me&tab=agents`, { waitUntil: "load" });

        const empty = page.locator("[data-own-agents-list] [data-own-agents-empty]");

        await empty.waitFor({ state: "visible", timeout: 15_000 });
        await expect(empty.textContent()).resolves.toBe(wording("own_agents.label.no_agents"));
        await expect(page.locator("[data-own-agents-table]").count()).resolves.toBe(0);

        const box = (await empty.boundingBox())!;

        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      } finally {
        await context.close();
      }
    }, 60_000);
  }
});
