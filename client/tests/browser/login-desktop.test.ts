import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, BrowserContext, Locator, Page } from "playwright-core";

// The login screen in the desktop app's window (docs/web.md, 「Access」, the login screen): no code anywhere, the app
// told nobody is signed in, and the sign-in kept and carrying the code of the pairing the app holds open, none from an
// app too old to offer one; asked for another account, the account signed in signed out first; connecting this PC again, asked first, calling the app's reconnect, and an app too old to offer it
// said so; the server change, the address changed through the app; and none of it in a browser. The app's bridge is stood in before the console's first script, answering as the app does and
// keeping every call. Read at a desk's width and a phone's, each press landing on what it names.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const SIZES = [[1280, 900, false], [412, 915, true]] as const;
const CODE = "K7PQ-M3XZ";
const SERVER = "https://console.example.test/bmo/";
const OTHER = { name: "login-other", password: "fixture-password-4712" };

let browser: Browser | null = null;
// The bodies of the sign-ins the screen sent, in order.
const signIns: Record<string, unknown>[] = [];

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

// The login screen, signed out unless `cookie` holds a session, in a browser, or in the app where `bridge` stands: the
// app offering its pairing and the reconnect, or neither, as an older app does. Every sign-in is kept and refused, so
// the screen stays.
async function loginPage(
  width: number,
  height: number,
  phone: boolean,
  bridge: { pairing: boolean; reconnects: boolean } | null,
  opened: { path: string; cookie: string | null } = { path: "/login", cookie: null }
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, locale: "ko-KR", serviceWorkers: "block", reducedMotion: "reduce" });

  if (opened.cookie !== null) {
    const at = opened.cookie.indexOf("=");

    await context.addCookies([{ name: opened.cookie.slice(0, at), value: opened.cookie.slice(at + 1), url: origin! }]);
  }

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
                case "desktop_pairing":
                  if (!pairing) throw "Command desktop_pairing not found";
                  return { pairing: code };
                case "desktop_session":
                  if (!pairing) throw "Command desktop_session not found";
                  return { pairing: null };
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

  await page.route(/\/api\/auth\/login$/, async (route) => {
    signIns.push(route.request().postDataJSON() as Record<string, unknown>);
    await route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ statusCode: 401, message: wording("app.error.wrong_credentials") }) });
  });
  await page.goto(`${origin}${opened.path}`, { waitUntil: "load" });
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
    test(`signs in with the app's pairing, shows no code, and connects this PC again once asked, at ${width}px`, async () => {
      const { context, page } = await loginPage(width, height, phone, { pairing: true, reconnects: true });

      try {
        await page.locator("[data-login-desktop]").waitFor({ timeout: 15_000 });
        // The app is told nobody is signed in, so it attaches the PC as nobody's node.
        await page.waitForFunction(() => ((window as Window & { __testCalls?: [string, unknown][] }).__testCalls ?? []).some(([command, args]) => command === "desktop_session" && (args as { account?: unknown } | null)?.account === null), null, { timeout: 10_000 });
        expect(await page.locator("body").innerText()).not.toContain(CODE);

        signIns.length = 0;
        await page.locator('input[autocomplete="username"]').fill("tester");
        await page.locator('input[autocomplete="current-password"]').fill("fixture-password-1");
        await press(page, page.getByRole("button", { name: wording("app.action.login"), exact: true }), phone);
        await page.getByText(wording("app.error.wrong_credentials"), { exact: true }).waitFor({ timeout: 10_000 });
        // In the app the login is kept, so a start the app's update makes keeps the PC attached.
        expect(signIns).toEqual([{ name: "tester", password: "fixture-password-1", remember: true, desktopPairing: CODE }]);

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

        // An app with no pairing to offer signs in as a browser does.
        signIns.length = 0;
        await page.locator('input[autocomplete="username"]').fill("tester");
        await page.locator('input[autocomplete="current-password"]').fill("fixture-password-1");
        await press(page, page.getByRole("button", { name: wording("app.action.login"), exact: true }), phone);
        await page.getByText(wording("app.error.wrong_credentials"), { exact: true }).waitFor({ timeout: 10_000 });
        expect(signIns).toEqual([{ name: "tester", password: "fixture-password-1", remember: true }]);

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

  test("asked for another account, signs the account signed in out and stands for the next one", async () => {
    const answer = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(OTHER) });

    expect(answer.ok).toBe(true);

    const cookie = answer.headers.get("set-cookie")!.split(";")[0]!;
    const { context, page } = await loginPage(412, 915, true, { pairing: true, reconnects: true }, { path: "/login?account=other&to=%2Fsettings", cookie });

    try {
      await page.waitForURL((url) => url.pathname.endsWith("/login") && !url.searchParams.has("account"), { timeout: 15_000 });
      expect(new URL(page.url()).searchParams.get("to")).toBe("/settings");
      // The app is told nobody is signed in, and the session is gone from the server.
      await page.waitForFunction(() => ((window as Window & { __testCalls?: [string, unknown][] }).__testCalls ?? []).some(([command, args]) => command === "desktop_session" && (args as { account?: unknown } | null)?.account === null), null, { timeout: 10_000 });
      expect((await page.request.get(`${origin}/api/auth/me`)).status()).toBe(401);
      await page.locator('input[autocomplete="username"]').waitFor();
    } finally {
      await context.close();
    }
  }, 60_000);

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
