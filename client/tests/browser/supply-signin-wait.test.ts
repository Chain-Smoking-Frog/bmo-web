import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, Locator, Page, Route } from "playwright-core";

// A reader's own Claude sign-in while their server space is still being prepared (docs/web.md, 「Settings」, the supply
// section): the box opens saying so beside a spinner, the start is asked again on its own until the space answers, and
// the sign-in goes on in the box with nothing pressed again; closing the box meanwhile ends the wait and asks nothing
// more. Read at a desk's width and a phone's, each press landing on the control it names. The page's calls are answered
// as the relay answers them, its refusal carrying the agency's code.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "supply-signin", password: "fixture-password-4411" };
const SIZES = [[1280, 900, false], [412, 915, true]] as const;
const LOGIN = "sign-in-wait-4411";
const PREPARING = { statusCode: 409, statusMessage: "Conflict", message: wording("supply.error.node_setting_up"), data: { code: "node-not-ready", field: null } };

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

const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

// Pressed as the reader's hand presses it, once nothing stands over its centre.
async function press(page: Page, target: Locator, phone: boolean): Promise<void> {
  await target.scrollIntoViewIfNeeded();

  const box = (await target.boundingBox())!;
  const centre = [box.x + box.width / 2, box.y + box.height / 2] as const;

  expect(await target.evaluate((element, [x, y]) => element.contains(document.elementFromPoint(x, y)), centre)).toBe(true);

  if (phone) await target.tap();
  else await target.click();
}

// The supply tab open with the reader's own logins listed and the sign-in's start answered by `start`.
async function supplyPage(width: number, height: number, phone: boolean, start: (route: Route) => Promise<void>): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, locale: "ko-KR", serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

  const page = await context.newPage();

  await page.route(/\/api\/supply\/logins$/, (route) => json(route, { active: { provider: "claude-code", account: null, accountName: "", accounts: 0, session: null, week: null }, accounts: [] }));
  await page.route(/\/api\/supply\/signin$/, start);
  await page.route(new RegExp(`/api/supply/signin/${LOGIN}$`), (route) => route.fulfill({ status: 204 }));
  await page.goto(`${origin}/organization?company=me&tab=supply-credentials`, { waitUntil: "load" });

  return { page, close: () => context.close() };
}

describe.skipIf(!origin || !touchReady())("a reader's own Claude sign-in while their server space is prepared", () => {
  for (const [width, height, phone] of SIZES) {
    test(`waits beside a spinner and goes on once the space answers, nothing pressed again, at ${width}px`, async () => {
      let asks = 0;
      const { page, close } = await supplyPage(width, height, phone, (route) => {
        asks += 1;

        return asks <= 2 ? json(route, PREPARING, 409) : json(route, { login: LOGIN, url: "https://example.invalid/authorize", name: "claude-05" }, 201);
      });

      try {
        const add = page.getByRole("button", { name: wording("supply.action.login_add"), exact: true });

        await add.waitFor({ timeout: 30_000 });
        await press(page, add, phone);

        const dialog = page.getByRole("dialog");
        const waiting = dialog.locator("[data-sign-in-space-preparing]");

        await waiting.waitFor({ timeout: 10_000 });
        expect(await waiting.innerText()).toBe(wording("supply.status.space_preparing"));
        expect(await dialog.getByRole("alert").count()).toBe(0);

        // The sign-in goes on by itself once the space answers.
        await dialog.locator("[data-sign-in-code]").waitFor({ timeout: 30_000 });
        expect(asks).toBe(3);
        expect(await waiting.count()).toBe(0);
        expect(await dialog.getByRole("link", { name: wording("agents.action.open_sign_in") }).count()).toBe(1);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      } finally {
        await close();
      }
    }, 120_000);

    test(`a sign-in opened on the wait after one finished with a code holds no change once pressed, at ${width}px`, async () => {
      let asks = 0;
      let land = (): void => {};
      const landed = new Promise<void>((resolve) => {
        land = resolve;
      });
      const { page, close } = await supplyPage(width, height, phone, async (route) => {
        asks += 1;

        if (asks === 1) return json(route, { login: LOGIN, url: "https://example.invalid/authorize", name: "claude-05" }, 201);
        if (asks === 2) return json(route, PREPARING, 409);

        await landed;
        await json(route, { login: LOGIN, url: "https://example.invalid/authorize", name: "claude-06" }, 201).catch(() => undefined);
      });

      try {
        await page.route(new RegExp(`/api/supply/signin/${LOGIN}/code$`), (route) => route.fulfill({ status: 204 }));

        const add = page.getByRole("button", { name: wording("supply.action.login_add"), exact: true });

        await add.waitFor({ timeout: 30_000 });
        await press(page, add, phone);

        const dialog = page.getByRole("dialog");
        const code = dialog.locator("[data-sign-in-code]");

        await code.fill("abc#state");
        await press(page, dialog.getByRole("button", { name: wording("agents.action.sign_in_finish"), exact: true }), phone);
        await dialog.waitFor({ state: "detached", timeout: 10_000 });

        // The next sign-in opens on the wait; it is pressed in, and the space answers.
        await press(page, add, phone);

        const waiting = dialog.locator("[data-sign-in-space-preparing]");

        await waiting.waitFor({ timeout: 10_000 });
        await press(page, waiting, phone);
        land();
        await code.waitFor({ timeout: 30_000 });
        expect(await code.inputValue()).toBe("");
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "detached", timeout: 10_000 });
        expect(await page.getByRole("button", { name: wording("common.action.discard"), exact: true }).count()).toBe(0);
      } finally {
        await close();
      }
    }, 120_000);

    test(`ends the wait when the box is closed, asking nothing more, at ${width}px`, async () => {
      let asks = 0;
      const { page, close } = await supplyPage(width, height, phone, (route) => {
        asks += 1;

        return json(route, PREPARING, 409);
      });

      try {
        const add = page.getByRole("button", { name: wording("supply.action.login_add"), exact: true });

        await add.waitFor({ timeout: 30_000 });
        await press(page, add, phone);

        const dialog = page.getByRole("dialog");

        await dialog.locator("[data-sign-in-space-preparing]").waitFor({ timeout: 10_000 });
        // The footer's close, the box's own way out beside its corner mark.
        await press(page, dialog.getByRole("button", { name: wording("common.action.close"), exact: true }).last(), phone);
        await dialog.waitFor({ state: "detached", timeout: 10_000 });

        const asked = asks;

        await page.waitForTimeout(7_000);
        expect(asks).toBe(asked);
      } finally {
        await close();
      }
    }, 120_000);
  }
});
