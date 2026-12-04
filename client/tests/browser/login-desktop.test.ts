import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, BrowserContext, Locator, Page } from "playwright-core";

// The login screen in the desktop app's window (docs/web.md, 「Access」, the login screen): this PC's connection code
// read off the window's title where the app pairs, large; connecting this PC again, asked first, calling the app's
// reconnect, and an app too old to offer it said so; the server change, the address changed through the app; and none
// of it in a browser. The app's bridge is stood in before the console's first script, answering as the app does and
// keeping every call. Read at a desk's width and a phone's, each press landing on what it names.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const SIZES = [[1280, 900, false], [412, 915, true]] as const;
const CODE = "K7PQ-M3XZ";
const SERVER = "https://console.example.test/bmo/";

let browser: Browser | null = null;

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

// The login screen signed out, in a browser, or in the app where `bridge` stands: the app pairing under the code or
// connected with none, and offering the reconnect or not, as an older app does.
async function loginPage(width: number, height: number, phone: boolean, bridge: { pairing: boolean; reconnects: boolean } | null): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, locale: "ko-KR", serviceWorkers: "block", reducedMotion: "reduce" });

  if (bridge !== null) {
    await context.addInitScript(
      ([pairing, reconnects, code, server]) => {
        const calls: [string, unknown][] = [];
        let consoleUrl: string = server;
        const view = () => ({ switches: [], updateChannel: "preview", consoleUrl, version: "1.0.0-beta.4", unreadable: null, windowControls: "console" });

        Object.assign(window, {
          __testCalls: calls,
          __TAURI_INTERNALS__: {
            invoke: async (command: string, args?: { setting?: string; value?: string }) => {
              calls.push([command, args ?? null]);
              switch (command) {
                case "settings":
                  return view();
                case "plugin:window|title":
                  return pairing ? `Connection code ${code} · BMO` : "BMO";
                case "reconnect":
                  if (!reconnects) throw "Command reconnect not found";
                  return null;
                case "change_setting":
                  if (args?.setting === "consoleUrl") consoleUrl = String(args.value);
                  return view();
                default:
                  return null;
              }
            }
          }
        });
      },
      [bridge.pairing, bridge.reconnects, CODE, SERVER] as const
    );
  }

  const page = await context.newPage();

  await page.goto(`${origin}/login`, { waitUntil: "load" });
  await page.locator('input[autocomplete="username"]').waitFor({ timeout: 30_000 });

  return { context, page };
}

const calls = async (page: Page): Promise<[string, unknown][]> => await page.evaluate(() => (window as Window & { __testCalls?: [string, unknown][] }).__testCalls ?? []);

// Pressed as the reader's hand presses it, once nothing stands over its centre.
async function press(page: Page, target: Locator, phone: boolean): Promise<void> {
  await target.scrollIntoViewIfNeeded();

  const box = (await target.boundingBox())!;
  const centre = [box.x + box.width / 2, box.y + box.height / 2] as const;

  expect(await target.evaluate((element, [x, y]) => element.contains(document.elementFromPoint(x, y)), centre)).toBe(true);

  if (phone) await target.tap();
  else await target.click();
}

describe.skipIf(!origin || !touchReady())("the login screen in the desktop app's window", () => {
  for (const [width, height, phone] of SIZES) {
    test(`shows this PC's code large and connects this PC again once asked, at ${width}px`, async () => {
      const { context, page } = await loginPage(width, height, phone, { pairing: true, reconnects: true });

      try {
        const code = page.locator("[data-login-pc-code-value]");

        await code.waitFor({ timeout: 15_000 });
        expect(await code.innerText()).toBe(CODE);
        expect(await page.getByText(wording("desktop.message.pc_code"), { exact: true }).count()).toBe(1);

        await press(page, page.locator("[data-login-reconnect]"), phone);

        const asked = page.getByRole("dialog");

        await asked.getByText(wording("desktop.message.reconnect_ask"), { exact: true }).waitFor({ timeout: 10_000 });
        await press(page, asked.getByRole("button", { name: wording("desktop.action.reconnect"), exact: true }), phone);
        await page.waitForFunction(() => ((window as Window & { __testCalls?: [string, unknown][] }).__testCalls ?? []).some(([command]) => command === "reconnect"), null, { timeout: 10_000 });
        expect(await page.locator("[data-login-desktop-failure]").count()).toBe(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      } finally {
        await context.close();
      }
    }, 90_000);

    test(`says an app too old to connect again so, and changes the server through the app, at ${width}px`, async () => {
      const { context, page } = await loginPage(width, height, phone, { pairing: false, reconnects: false });

      try {
        await page.locator("[data-login-desktop]").waitFor({ timeout: 15_000 });
        expect(await page.locator("[data-login-pc-code]").count()).toBe(0);

        await press(page, page.locator("[data-login-reconnect]"), phone);
        await press(page, page.getByRole("dialog").getByRole("button", { name: wording("desktop.action.reconnect"), exact: true }), phone);
        await page.locator("[data-login-desktop-failure]").getByText(wording("desktop.error.reconnect_unsupported"), { exact: true }).waitFor({ timeout: 10_000 });
        // The question gone from over the page, as a hand waits for it to go before pressing on.
        await page.getByRole("dialog").waitFor({ state: "detached", timeout: 10_000 });

        await press(page, page.locator("[data-login-server]"), phone);

        const address = page.locator("[data-login-server-address]");

        await address.waitFor({ timeout: 10_000 });
        expect(await address.inputValue()).toBe(SERVER);
        await address.fill("https://other.example.test/bmo/");
        await press(page, page.locator("[data-login-server-change]"), phone);
        await page.waitForFunction(
          () => ((window as Window & { __testCalls?: [string, unknown][] }).__testCalls ?? []).some(([command, args]) => command === "change_setting" && (args as { value?: string } | null)?.value === "https://other.example.test/bmo/"),
          null,
          { timeout: 10_000 }
        );
        expect((await calls(page)).filter(([command]) => command === "change_setting").length).toBe(1);
      } finally {
        await context.close();
      }
    }, 90_000);
  }

  test("draws none of it in a browser", async () => {
    const { context, page } = await loginPage(1280, 900, false, null);

    try {
      await page.waitForTimeout(1_500);
      expect(await page.locator("[data-login-desktop]").count()).toBe(0);
    } finally {
      await context.close();
    }
  }, 60_000);
});
