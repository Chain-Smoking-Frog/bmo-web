import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, Locator, Page, Route } from "playwright-core";

// Two ends of the Claude accounts' supply (docs/web.md, 「System and organisation」, the supply tab). A reader adds their
// own Anthropic API key from the keys group's add, Claude chosen as its provider and one of their own secrets by name: the
// relay is handed the secret's name alone, and the key stands among their keys, not their logins, with its switch and
// its delete, each going to the relay naming the account. The administrator's Claude accounts list says whose each account is,
// the unit's path where a platform account is given to one, and marks one lent; an account's edit box gives it to a
// unit or back to the platform and lends it, and sends each only where it changed. Read at a desk's width and a
// phone's, each press landing on the control it names and nothing running off the side. The relay's own checks are its
// server tests'; here the page's calls are answered as the relay answers them.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "supply-keys", password: "fixture-password-4414" };
const SIZES = [[1280, 900, false], [360, 780, true]] as const;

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

// The reader's own supply, as the account service answers it: one open source and the end of the fall.
const OWN_VIEW = {
  order: ["personal", "stop"],
  sources: [
    { source: "personal", allowed: true, off: false, locked: false },
    { source: "stop", allowed: true, off: false, locked: true }
  ],
  orderLocked: true,
  personalCreditCredits: null,
  usage: [],
  globalRemaining: null,
  personalCredits: null
};

const SECRET = "anthropic-a";

function account(id: string, name: string, over: Record<string, unknown> = {}) {
  return { id, name, place: 1, enabled: true, credentialKind: "directory", credentialPath: `/srv/node/data/env/${name}`, login: "standing", loginEndsAt: null, restUntil: null, userId: null, ...over };
}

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

// One choice of a select, opened from its control.
async function choose(page: Page, select: Locator, option: string, phone: boolean): Promise<void> {
  await press(page, select, phone);

  const offered = page.getByRole("option", { name: option, exact: true });

  await offered.waitFor({ timeout: 10_000 });
  await press(page, offered, phone);
}

async function fitsTheScreen(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

describe.skipIf(!origin || !touchReady())("a reader's own Anthropic API key", () => {
  for (const [width, height, phone] of SIZES) {
    test(`is added by its secret's name, stands among the keys, and is switched and removed, at ${width}px`, async () => {
      const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, locale: "ko-KR", serviceWorkers: "block", reducedMotion: "reduce" });

      try {
        const page = await context.newPage();
        const sent: unknown[] = [];
        let accounts: Record<string, unknown>[] = [account("acct-1", "claude-01", { userId: 7 })];

        await page.route(/\/api\/supply\/me$/, (route) => json(route, OWN_VIEW));
        await page.route(/\/api\/supply\/personal$/, (route) => json(route, []));
        await page.route(/\/api\/supply\/local-ai$/, (route) => json(route, { items: [], allowed: true }));
        await page.route(/\/api\/secrets$/, (route) => json(route, { secrets: [{ name: SECRET, bytes: 12, changedAt: 1_700_000_000 }] }));
        await page.route(/\/api\/supply\/logins$/, (route) => {
          if (route.request().method() !== "POST") return json(route, { active: null, accounts });

          const body = route.request().postDataJSON() as Record<string, unknown>;

          sent.push(body);
          if (body.action === "add-account") {
            accounts = [...accounts, account("acct-4", "claude-04", { credentialKind: "api-key", credentialPath: "", keyFile: body.keyFile, login: "none", userId: 7 })];
          }
          if (body.action === "set-account-enabled") accounts = accounts.map((one) => (one.id === body.account ? { ...one, enabled: body.enabled } : one));
          if (body.action === "remove-account") accounts = accounts.filter((one) => one.id !== body.account);

          return json(route, { ok: true });
        });
        await open(page, "/organization?company=me&tab=supply-credentials");

        const add = page.getByRole("button", { name: wording("supply.action.key_add"), exact: true });

        await add.waitFor({ timeout: 30_000 });
        await press(page, add, phone);

        const form = page.getByRole("dialog").filter({ hasText: wording("supply.title.key_add") });

        await form.waitFor({ timeout: 10_000 });
        await choose(page, form.getByLabel(wording("supply.label.road"), { exact: true }), wording("supply.label.road_claude_key"), phone);
        await choose(page, form.getByLabel(wording("supply.label.secret"), { exact: true }), SECRET, phone);
        await press(page, form.getByRole("button", { name: wording("common.action.add"), exact: true }), phone);

        const row = page.locator("[data-supply-claude-key]");

        await row.waitFor({ timeout: 10_000 });
        expect(sent).toEqual([{ action: "add-account", keyFile: SECRET }]);
        expect(await row.getAttribute("data-supply-key")).toBe(SECRET);
        expect(await row.getByText(wording("supply.label.usable"), { exact: true }).count()).toBe(1);
        // The key stands among the keys alone: the logins hold the one login, numbered as before.
        expect(await page.locator("[data-supply-login]").count()).toBe(1);
        await fitsTheScreen(page);

        await press(page, page.getByRole("switch", { name: wording("supply.aria.key_switch", { name: SECRET }), exact: true }), phone);
        await row.getByText(wording("supply.label.login_off"), { exact: true }).waitFor({ timeout: 10_000 });
        expect(sent.at(-1)).toEqual({ action: "set-account-enabled", account: "acct-4", enabled: false });

        await press(page, row.getByRole("button", { name: wording("common.action.delete"), exact: true }), phone);

        const asking = page.getByRole("alertdialog").or(page.getByRole("dialog")).filter({ hasText: wording("supply.message.key_delete", { name: SECRET }) });

        await asking.waitFor({ timeout: 10_000 });
        await press(page, asking.getByRole("button", { name: wording("common.action.delete"), exact: true }), phone);
        await row.waitFor({ state: "detached", timeout: 10_000 });
        expect(sent.at(-1)).toEqual({ action: "remove-account", account: "acct-4" });
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});

describe.skipIf(!origin || !touchReady())("the platform's Claude accounts given to a unit and lent", () => {
  for (const [width, height, phone] of SIZES) {
    test(`say whose each is, and send a unit and a lending only where they changed, at ${width}px`, async () => {
      const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, locale: "ko-KR", serviceWorkers: "block", reducedMotion: "reduce" });

      try {
        const page = await context.newPage();
        const sent: Record<string, unknown>[] = [];
        const unit = { id: 12, name: "Team B", parent: 10, members: [], heads: [] };
        const company = { id: 10, name: "Company A", parent: null, members: [], heads: [] };
        const given = `${company.name} › ${unit.name}`;
        const accounts = [account("acct-a", "claude-01", { unitId: unit.id, lendable: true }), account("acct-b", "claude-02", { lendable: false })];

        await page.route(/\/api\/organization\/units$/, (route) => json(route, [company, unit]));
        await page.route(/\/api\/fallback$/, (route) => {
          if (route.request().method() !== "POST") return json(route, { active: null, accounts });

          sent.push(route.request().postDataJSON() as Record<string, unknown>);

          return json(route, { ok: true });
        });
        await open(page, "/organization?company=platform&tab=supply-credentials");

        const lent = page.locator("[data-account='acct-a']");
        const shared = page.locator("[data-account='acct-b']");

        await lent.locator("[data-account-owner]").filter({ hasText: wording("supply.label.owner_unit_named", { name: given }) }).waitFor({ timeout: 30_000 });
        expect(await lent.locator("[data-account-lent]").innerText()).toBe(wording("agents.label.account_lent"));
        expect(await shared.locator("[data-account-owner]").innerText()).toBe(wording("supply.label.owner_shared"));
        expect(await shared.locator("[data-account-lent]").count()).toBe(0);
        await fitsTheScreen(page);

        // The shared account given to the unit and lent: both travel.
        const numbered = (n: string) => wording("supply.label.login_numbered", { number: n });

        await press(page, shared.getByRole("button", { name: wording("common.aria.menu_of", { name: numbered("02") }), exact: true }), phone);
        await press(page, page.getByRole("menuitem", { name: wording("common.action.edit"), exact: true }), phone);

        let box = page.getByRole("dialog").filter({ hasText: numbered("02") });

        await box.waitFor({ timeout: 10_000 });

        const lend = box.getByRole("switch", { name: wording("agents.label.account_lendable"), exact: true });
        const save = box.getByRole("button", { name: wording("common.action.save"), exact: true });

        // Lent and taken back is no change: the box has nothing to save.
        await press(page, lend, phone);
        expect(await save.isEnabled()).toBe(true);
        await press(page, lend, phone);
        expect(await save.isEnabled()).toBe(false);

        await choose(page, box.locator("[data-account-unit]"), given, phone);
        await press(page, lend, phone);
        await fitsTheScreen(page);
        await press(page, save, phone);
        await box.waitFor({ state: "hidden", timeout: 10_000 });
        expect(sent.at(-1)).toMatchObject({ action: "update-account", account: "acct-b", unitId: unit.id, lendable: true });

        // The unit's account given back, its lending left as it stands: the unit goes as none, the lending not at all.
        await press(page, lent.getByRole("button", { name: wording("common.aria.menu_of", { name: numbered("01") }), exact: true }), phone);
        await press(page, page.getByRole("menuitem", { name: wording("common.action.edit"), exact: true }), phone);

        box = page.getByRole("dialog").filter({ hasText: numbered("01") });
        await box.waitFor({ timeout: 10_000 });
        expect(await box.getByRole("switch", { name: wording("agents.label.account_lendable"), exact: true }).getAttribute("aria-checked")).toBe("true");
        await choose(page, box.locator("[data-account-unit]"), wording("supply.label.owner_shared"), phone);
        await press(page, box.getByRole("button", { name: wording("common.action.save"), exact: true }), phone);
        await box.waitFor({ state: "hidden", timeout: 10_000 });
        expect(sent.at(-1)).toMatchObject({ action: "update-account", account: "acct-a", unitId: null });
        expect(sent.at(-1)).not.toHaveProperty("lendable");
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
