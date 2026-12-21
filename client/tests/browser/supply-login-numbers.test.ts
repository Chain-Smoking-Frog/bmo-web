import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { carryMarks } from "./row-carry";
import { BROWSER_HOOK_MS, fingerOn, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, Locator, Page, Route } from "playwright-core";

// What a reader is told their Claude logins are called (docs/web.md, 「System and organisation」, the supply tab). The agency numbers
// every login it names one past every login the platform holds, so a person's first login can carry a third number;
// the screen numbers the logins of one list from 01, each account's together, and names them in the console's own words.
// A reader's own list is read at their node, the platform's at the platform node, and a new sign-in's box is titled by the
// number the name the agency answered gives the login among the reader's own. The identifiers the agency answers with
// are what the rows are keyed by and what every write carries, unchanged. Read at a desk's width and a phone's. The
// reader's own gateway keys are carried on the keys inside their provider alone, and the logins stand no handle.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "supply-numbers", password: "fixture-password-4412" };
const SIZES = [[1280, 900, false], [412, 915, true]] as const;
const LOGIN = "sign-in-4412";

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

// The console's own name for the login an account counts as its own nth.
const numbered = (n: string) => wording("supply.label.login_numbered", { number: n });

// A login of the reader's own, as the agency answers it: named by the platform's number, held in its own directory.
function login(id: string, name: string, place: number, over: Record<string, unknown> = {}) {
  return {
    id,
    name,
    place,
    enabled: true,
    credentialKind: "directory",
    credentialPath: `/srv/node/data/env/${name}`,
    login: "standing",
    loginEndsAt: null,
    chosen: false,
    restUntil: null,
    userId: 7,
    ...over
  };
}

// The reader's three logins, walked in one order and numbered by another: their runs go out on claude-03 first,
// then claude-07, then claude-05, so the numbers the screen counts are 01, 03 and 02.
const OWN_LOGINS = [login("acct-3", "claude-03", 1), login("acct-7", "claude-07", 2), login("acct-5", "claude-05", 3)];

async function open(page: Page, path: string): Promise<void> {
  const at = cookie.indexOf("=");

  await page.context().addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await page.goto(`${origin}${path}`, { waitUntil: "load" });
}

// Pressed as the reader's hand presses it, once nothing stands over its centre.
async function press(page: Page, target: Locator, phone: boolean): Promise<void> {
  await target.scrollIntoViewIfNeeded();

  const box = (await target.boundingBox())!;
  const centre = [box.x + box.width / 2, box.y + box.height / 2] as const;

  expect(await target.evaluate((element, [x, y]) => element.contains(document.elementFromPoint(x, y)), centre)).toBe(true);

  if (phone) await target.tap();
  else await target.click();
}

// Nothing runs off the side of the screen, however the names are written.
async function fitsTheScreen(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

describe.skipIf(!origin || !touchReady())("a reader's own Claude logins, numbered within their own account", () => {
  for (const [width, height, phone] of SIZES) {
    test(`names each of theirs by its own number and never the platform's, at ${width}px`, async () => {
      const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, locale: "ko-KR", serviceWorkers: "block", reducedMotion: "reduce" });

      try {
        const page = await context.newPage();

        await page.route(/\/api\/supply\/logins$/, (route) => json(route, { active: { provider: "claude-code", account: null, accountName: "", accounts: 3, session: null, week: null }, accounts: OWN_LOGINS }));
        await open(page, "/organization?company=me&tab=supply-credentials");

        // The row carries the identifier it is addressed by, and the words it is read by are the console's own.
        for (const [id, number] of [["acct-3", "01"], ["acct-7", "03"], ["acct-5", "02"]] as const) {
          const row = page.locator(`[data-supply-login="${id}"]`);

          await row.waitFor({ timeout: 30_000 });
          expect(await row.innerText()).toContain(numbered(number));
          expect(await row.innerText()).not.toContain("claude-");
          await expect(row.getByRole("button", { name: wording("common.aria.menu_of", { name: numbered(number) }), exact: true }).count()).resolves.toBe(1);
        }

        // The question asked before one is taken away names it the same way, and throwing it away answers nothing.
        await press(page, page.locator('[data-supply-login="acct-3"]').getByRole("button", { name: wording("common.aria.menu_of", { name: numbered("01") }), exact: true }), phone);
        await press(page, page.getByRole("menuitem", { name: wording("common.action.delete"), exact: true }), phone);

        const asked = page.getByRole("dialog").filter({ hasText: wording("supply.message.login_delete", { name: numbered("01") }) });

        await asked.waitFor({ timeout: 10_000 });
        expect(await asked.innerText()).not.toContain("claude-");
        await press(page, asked.getByRole("button", { name: wording("common.action.cancel"), exact: true }), phone);

        await fitsTheScreen(page);
      } finally {
        await context.close();
      }
    }, 120_000);

    // The agency names a person's own login with their account in front and their own number after; neither is a word
    // the reader is shown, on its row, its controls or the box of a new sign-in, whatever id the login is addressed by.
    test(`names each of theirs the agency named with their account in front by its own number, at ${width}px`, async () => {
      const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, locale: "ko-KR", serviceWorkers: "block", reducedMotion: "reduce" });

      try {
        const page = await context.newPage();
        const own = [login("u7-claude-02", "u7-claude-02", 1), login("claude-04", "u7-claude-01", 2)];

        await page.route(/\/api\/supply\/logins$/, (route) => json(route, { active: { provider: "claude-code", account: null, accountName: "", accounts: 2, session: null, week: null }, accounts: own }));
        await page.route(/\/api\/supply\/signin$/, (route) => json(route, { login: LOGIN, url: "https://example.invalid/authorize", name: "u7-claude-03" }, 201));
        await page.route(new RegExp(`/api/supply/signin/${LOGIN}$`), (route) => route.fulfill({ status: 204 }));
        await open(page, "/organization?company=me&tab=supply-credentials");

        for (const [id, number] of [["u7-claude-02", "02"], ["claude-04", "01"]] as const) {
          const row = page.locator(`[data-supply-login="${id}"]`);

          await row.waitFor({ timeout: 30_000 });
          expect(await row.innerText()).toContain(numbered(number));
          expect(await row.innerText()).not.toMatch(/u7-|claude-/);
          await expect(row.getByRole("button", { name: wording("common.aria.menu_of", { name: numbered(number) }), exact: true }).count()).resolves.toBe(1);
        }

        const add = page.getByRole("button", { name: wording("supply.action.login_add"), exact: true });

        await press(page, add, phone);

        const dialog = page.getByRole("dialog").filter({ hasText: wording("agents.title.sign_in", { name: numbered("03") }) });

        await dialog.waitFor({ timeout: 10_000 });
        expect(await dialog.innerText()).not.toMatch(/u7-|claude-/);
        await press(page, dialog.getByRole("button", { name: wording("common.action.close"), exact: true }).last(), phone);
        await fitsTheScreen(page);
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`titles a new login's box by the number its name gives it among the reader's own, at ${width}px`, async () => {
      const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, locale: "ko-KR", serviceWorkers: "block", reducedMotion: "reduce" });

      try {
        const page = await context.newPage();
        const started: unknown[] = [];

        await page.route(/\/api\/supply\/logins$/, (route) => json(route, { active: { provider: "claude-code", account: null, accountName: "", accounts: 3, session: null, week: null }, accounts: OWN_LOGINS }));
        await page.route(/\/api\/supply\/signin$/, (route) => {
          started.push(route.request().postDataJSON());

          return json(route, { login: LOGIN, url: "https://example.invalid/authorize", name: "claude-09" }, 201);
        });
        await page.route(new RegExp(`/api/supply/signin/${LOGIN}$`), (route) => route.fulfill({ status: 204 }));
        await open(page, "/organization?company=me&tab=supply-credentials");

        const add = page.getByRole("button", { name: wording("supply.action.login_add"), exact: true });

        await add.waitFor({ timeout: 30_000 });
        await press(page, add, phone);

        // The platform's fourth number is the reader's own fourth: their three stand below it.
        const dialog = page.getByRole("dialog").filter({ hasText: wording("agents.title.sign_in", { name: numbered("04") }) });

        await dialog.waitFor({ timeout: 10_000 });
        expect(started).toEqual([{}]);
        expect(await dialog.innerText()).not.toContain("claude-");

        // The box's own close, in its foot beside the corner mark of the same name.
        await press(page, dialog.getByRole("button", { name: wording("common.action.close"), exact: true }).last(), phone);
        await fitsTheScreen(page);
      } finally {
        await context.close();
      }
    }, 120_000);

    // The reader names a login themselves from its menu: the box opens on the name the row shows, sends the account and
    // the name alone, and says in itself that another account of theirs already holds a name instead of sending it.
    test(`renames a login of theirs from its menu, sending the account and the name alone, at ${width}px`, async () => {
      const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, locale: "ko-KR", serviceWorkers: "block", reducedMotion: "reduce" });

      try {
        const page = await context.newPage();
        const own = [login("acct-3", "claude-03", 1), login("acct-7", "work-box", 2), login("acct-k", "key-box", 3, { credentialKind: "api-key", keyFile: "key-secret" }), login("acct-u", "unit-box", 4, { unitId: 4 })];
        const sent: unknown[] = [];

        await page.route(/\/api\/supply\/logins$/, (route) => {
          if (route.request().method() === "POST") {
            const body = route.request().postDataJSON() as { account: string; name: string };

            sent.push(body);
            own.find((one) => one.id === body.account)!.name = body.name;

            return json(route, { ok: true });
          }

          return json(route, { active: { provider: "claude-code", account: null, accountName: "", accounts: own.length, session: null, week: null }, accounts: own });
        });
        await open(page, "/organization?company=me&tab=supply-credentials");

        const row = page.locator('[data-supply-login="acct-3"]');

        await row.waitFor({ timeout: 30_000 });
        await press(page, row.getByRole("button", { name: wording("common.aria.menu_of", { name: numbered("01") }), exact: true }), phone);
        await press(page, page.getByRole("menuitem", { name: wording("supply.action.login_rename"), exact: true }), phone);

        const dialog = page.getByRole("dialog").filter({ hasText: wording("supply.title.login_rename") });
        const field = dialog.locator("[data-supply-login-name]");
        const save = dialog.getByRole("button", { name: wording("common.action.save"), exact: true });

        await field.waitFor({ timeout: 10_000 });
        expect(await field.inputValue()).toBe(numbered("01"));
        expect(await dialog.innerText()).not.toMatch(/claude-|u7-/);
        expect(await save.isDisabled()).toBe(true);

        // A name another login or an API key of theirs holds is told in the box and never sent; a unit's account of the
        // same name is not theirs, so it stands in no one's way.
        for (const taken of ["work-box", "key-box"]) {
          await field.fill(taken);
          await dialog.locator("[data-supply-login-name-taken]").waitFor({ timeout: 10_000 });
          expect(await save.isDisabled()).toBe(true);
        }

        expect(sent).toEqual([]);
        await field.fill("unit-box");
        await dialog.locator("[data-supply-login-name-taken]").waitFor({ state: "detached", timeout: 10_000 });
        await field.fill("  main-box ");
        await press(page, save, phone);
        await dialog.waitFor({ state: "detached", timeout: 10_000 });
        expect(sent).toEqual([{ action: "update-account", account: "acct-3", name: "main-box" }]);
        await expect(row.innerText()).resolves.toContain("main-box");
        await fitsTheScreen(page);
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`numbers the platform's own logins alone on its list, with no number twice, at ${width}px`, async () => {
      const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, locale: "ko-KR", serviceWorkers: "block", reducedMotion: "reduce" });

      try {
        const page = await context.newPage();

        // The platform's own three and one person's one, with the platform's second switched off: it is counted all
        // the same, and the person's one stands on no row and takes no number.
        await page.route(/\/api\/fallback$/, (route) =>
          json(route, {
            active: { provider: "claude-code", account: null, accountName: "", accounts: 4, session: null, week: null },
            accounts: [
              login("acct-a", "claude-01", 1, { userId: null }),
              login("acct-b", "claude-02", 2, { userId: 4 }),
              login("acct-c", "claude-03", 3, { userId: null, enabled: false }),
              login("acct-d", "claude-04", 4, { userId: null })
            ]
          })
        );
        await open(page, "/organization?company=platform&tab=supply-credentials#accounts");

        for (const [id, number] of [["acct-a", "01"], ["acct-c", "02"], ["acct-d", "03"]] as const) {
          const row = page.locator(`[data-account="${id}"]`);

          await row.waitFor({ timeout: 30_000 });
          expect(await row.innerText()).toContain(numbered(number));
        }

        expect(await page.locator('[data-account="acct-b"]').count()).toBe(0);
        await fitsTheScreen(page);
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});

// The reader's own gateway keys are the layer's sortable list, grouped by provider (docs/web.md, 「Changing an
// order」): with a key's handle focused, Space picks it up, the arrows move it a place and Space sets it down, the
// place it lands written at once. A key moves among its provider's keys alone, so an arrow toward another provider's
// row holds it where it stands, and setting it down there writes nothing. The logins hold no order and no handle,
// since each road names the account it goes out on.
describe.skipIf(!origin || !touchReady())("the reader's own supply rows carried by their handle", () => {
  const KEYS = [
    { id: "key-codex-1", road: "codex", secret: "codex-a", place: 1, enabled: true, refusedAt: null, addedAt: 1_700_000_000 },
    { id: "key-codex-2", road: "codex", secret: "codex-b", place: 2, enabled: true, refusedAt: null, addedAt: 1_700_000_001 },
    { id: "key-deep-1", road: "deepseek", secret: "deepseek-a", place: 1, enabled: true, refusedAt: null, addedAt: 1_700_000_002 },
  ];

  test("carries a key on the keys its handle answers, holds it inside its provider, and gives a login no handle", async () => {
    const context = await browser!.newContext({ viewport: { width: 1280, height: 900 }, locale: "ko-KR", serviceWorkers: "block", reducedMotion: "reduce" });

    try {
      const page = await context.newPage();

      await page.route(/\/api\/supply\/logins$/, (route) => json(route, { active: { provider: "claude-code", account: null, accountName: "", accounts: OWN_LOGINS.length, session: null, week: null }, accounts: OWN_LOGINS }));

      const keys = KEYS.map((one) => ({ ...one }));
      const keyWrites: { id: string; place: number }[] = [];

      await page.route(/\/api\/supply\/personal(\/.*)?$/, async (route) => {
        if (route.request().method() === "PATCH") {
          const body = route.request().postDataJSON() as { place?: number };
          const id = decodeURIComponent(route.request().url().split("/").pop()!);
          const moved = keys.find((one) => one.id === id)!;
          const road = keys.filter((one) => one.road === moved.road);
          const rest = road.filter((one) => one.id !== id);

          rest.splice(Math.min((body.place ?? 1) - 1, rest.length), 0, moved);
          rest.forEach((one, at) => (one.place = at + 1));
          keyWrites.push({ id, place: body.place ?? 1 });
          await json(route, moved);
          return;
        }

        await json(route, keys);
      });

      await open(page, "/organization?company=me&tab=supply-credentials");
      await page.locator("[data-supply-login]").first().waitFor({ timeout: 30_000 });
      await page.locator("[data-supply-key]").first().waitFor({ timeout: 30_000 });

      const handle = (name: string) => page.getByRole("button", { name: wording("common.aria.move_named", { name }), exact: true });
      const rowsStood = (selector: string, attr: string, want: string) => page.waitForFunction(([selector, attr, want]: [string, string, string]) => [...document.querySelectorAll(selector)].map((one) => one.getAttribute(attr)).join(",") === want, [selector, attr, want] as [string, string, string], { timeout: 20_000 });

      const keyList = page.locator("[data-sortable-list]", { has: page.locator("[data-supply-key]") });

      expect(await handle(numbered("01")).count()).toBe(0);

      // The deepseek key stands alone in its provider and last among the rows: picked up, the arrow up toward a codex
      // row holds it where it stands, and set down there it has not moved, so nothing is written.
      await handle("deepseek-a").focus();
      await page.keyboard.press("Space");
      await page.keyboard.press("ArrowUp");
      expect(await carryMarks(keyList, { carried: [2], shifts: [0, 0, 0] })).toEqual({ carried: [2], shifts: [0, 0, 0] });
      await page.keyboard.press("Space");
      expect(await carryMarks(keyList, { carried: [], shifts: [0, 0, 0] })).toEqual({ carried: [], shifts: [0, 0, 0] });
      expect(await page.locator("[data-supply-key]").evaluateAll((rows) => rows.map((row) => row.getAttribute("data-supply-key")!))).toEqual(["codex-a", "codex-b", "deepseek-a"]);
      expect(keyWrites).toEqual([]);

      // Within its provider a key moves like every other row: picked up, down onto its fellow's place and set down,
      // the provider's whole order rewritten by the answer. The one write that lands is this key's alone.
      const keyRead = page.waitForResponse((one) => one.url().endsWith("/api/supply/personal") && one.request().method() === "GET");

      await handle("codex-a").focus();
      await page.keyboard.press("Space");
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Space");
      await keyRead;
      await rowsStood("[data-supply-key]", "data-supply-key", "codex-b,codex-a,deepseek-a");
      expect(keyWrites).toEqual([{ id: "key-codex-1", place: 2 }]);

      await fitsTheScreen(page);
    } finally {
      await context.close();
    }
  }, 120_000);
});
