import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, Locator } from "playwright-core";

// A dialog's head (bmo-ui's SettingsDialog over Nuxt UI's modal; docs/web.md, 「Agent management screen」): the title
// stands the head's padding below the dialog's top edge, and the close stands in the top right corner, as far from
// the top edge as from the right one, its top on the title's first line rather than centred on a title and a
// description of two lines. A supervisor's settings on the reader's own agents, whose title carries a description,
// at a desktop's width and a phone's. It drives the console tests/support/browser-console.ts stands up; the suite
// stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "supervisor-tabs", password: "fixture-password-3378" };
const SCREENS = [
  { width: 1280, height: 800, phone: false },
  { width: 360, height: 780, phone: true }
] as const;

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

async function box(locator: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  const found = await locator.boundingBox();

  expect(found).not.toBeNull();

  return found!;
}

describe.skipIf(!origin || !touchReady())("a dialog's head", () => {
  for (const screen of SCREENS) {
    test(`stands its title below the top padding and its close in the top right corner, at ${screen.width}px`, async () => {
      const context = await browser!.newContext({ viewport: { width: screen.width, height: screen.height }, isMobile: screen.phone, hasTouch: screen.phone, reducedMotion: "reduce" });
      const at = cookie.indexOf("=");

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/organization?company=me&tab=agents`, { waitUntil: "load" });

        const settings = page.getByRole("button", { name: wording("agents.aria.settings_of", { name: "Agent A" }), exact: true });

        await settings.waitFor({ timeout: 20_000 });
        await settings.click();

        const dialog = page.getByRole("dialog");
        const head = dialog.locator("[data-slot=header]");

        await head.locator("[data-slot=description]").waitFor({ timeout: 10_000 });

        const edge = await box(dialog);
        const title = await box(head.locator("[data-slot=title]"));
        const close = await box(head.getByRole("button", { name: wording("common.action.close"), exact: true }));
        const padding = await head.evaluate((element) => Number.parseFloat(getComputedStyle(element).paddingTop));
        const lineHeight = await head.locator("[data-slot=title]").evaluate((element) => Number.parseFloat(getComputedStyle(element).lineHeight));
        const fromTop = close.y - edge.y;
        const fromRight = edge.x + edge.width - (close.x + close.width);

        // The title stands the head's padding, no less, below the dialog's top edge.
        expect(padding).toBeGreaterThanOrEqual(16);
        expect(Math.abs(title.y - edge.y - padding)).toBeLessThanOrEqual(1);
        // The close is as far from the top as from the right, and centred on the title's first line, not on the head.
        expect(Math.abs(fromTop - fromRight)).toBeLessThanOrEqual(1);
        expect(Math.abs(close.y + close.height / 2 - (title.y + lineHeight / 2))).toBeLessThanOrEqual(1);
      } finally {
        await context.close();
      }
    }, 90_000);
  }
});
