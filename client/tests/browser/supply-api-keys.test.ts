import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, Route } from "playwright-core";

// The reader's own writes on the logins-and-keys table (docs/web.md, the supply sections): an API key added by one of
// their secrets' names and switched off, a login's name saved from its settings, and the login removed once asked.
// The relay's own checks are its server tests'; here the page's calls are answered as the relay answers them.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "supply-keys", password: "fixture-password-4414" };
const SECRET = "anthropic-a";

const row = (more: Record<string, unknown>) => ({
  reference: "acct-1", kind: "login", provider: "claude-code", name: "claude-01", secret: null, owner: "person", ownerAccount: 7, ownerUnit: null,
  ownerUnitName: null, place: 1, enabled: true, state: "open", until: null, openRequests: null, closed: false, roads: 0, credentialKind: "directory",
  credentialPath: null, workspace: null, via: "own", edits: ["switch", "name", "remove"], ...more
});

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

describe.skipIf(!origin || !touchReady())("a reader's own logins and keys", () => {
  test("adds a key by its secret's name, switches it off, saves a login's name and removes the login", async () => {
    const context = await browser!.newContext({ viewport: { width: 1280, height: 900 }, locale: "ko-KR", serviceWorkers: "block", reducedMotion: "reduce" });
    const at = cookie.indexOf("=");

    await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

    try {
      const page = await context.newPage();
      const sent: unknown[] = [];
      let rows = [row({})];

      await page.route(/\/api\/supply\/credentials\?/, (route) => json(route, { rows, adds: { login: null, key: null } }));
      await page.route(/\/api\/secrets$/, (route) => json(route, { secrets: [{ name: SECRET, bytes: 12, changedAt: 1_700_000_000 }] }));
      await page.route(/\/api\/supply\/logins$/, (route) => {
        const body = route.request().postDataJSON() as Record<string, unknown>;

        sent.push(body);
        if (body.action === "add-account") {
          rows = [...rows, row({ reference: "acct-4", kind: "key", name: "claude-04", secret: body.keyFile, credentialKind: "api-key", edits: ["switch", "secret", "remove"] })];
        }
        if (body.action === "set-account-enabled") rows = rows.map((one) => (one.reference === body.account ? { ...one, enabled: body.enabled as boolean } : one));
        if (body.action === "update-account") rows = rows.map((one) => (one.reference === body.account ? { ...one, name: body.name as string } : one));
        if (body.action === "remove-account") rows = rows.filter((one) => one.reference !== body.account);

        return json(route, { ok: true });
      });
      await page.goto(`${origin}/organization?company=me&tab=supply-credentials`, { waitUntil: "load" });
      await page.locator('[data-supply-row="acct-1"]').waitFor({ timeout: 30_000 });
      await page.getByRole("button", { name: wording("supply.action.credential_add"), exact: true }).click();

      const form = page.getByRole("dialog");

      await form.getByRole("radio", { name: wording("supply.label.kind_api_key") }).click();
      await form.getByLabel(wording("supply.label.secret"), { exact: true }).click();
      await page.getByRole("option", { name: SECRET, exact: true }).click();
      await form.getByRole("button", { name: wording("common.action.add"), exact: true }).click();
      await page.locator('[data-supply-row="acct-4"]').waitFor({ timeout: 10_000 });
      expect(sent).toEqual([{ action: "add-account", keyFile: SECRET }]);

      await page.getByRole("switch", { name: wording("supply.aria.row_switch", { name: SECRET }), exact: true }).click();
      await page.getByRole("switch", { name: wording("supply.aria.row_switch", { name: SECRET }), exact: true, checked: false }).waitFor({ timeout: 10_000 });
      expect(sent.at(-1)).toEqual({ action: "set-account-enabled", account: "acct-4", enabled: false });

      const settings = (name: string) => page.getByRole("button", { name: wording("supply.aria.row_settings", { name }), exact: true });

      await settings(wording("supply.label.login_numbered", { number: "01" })).click();
      await page.locator("[data-supply-row-name]").fill("desk");
      await page.getByRole("dialog").getByRole("button", { name: wording("common.action.save"), exact: true }).click();
      await settings("desk").waitFor({ timeout: 10_000 });
      expect(sent.at(-1)).toEqual({ action: "update-account", account: "acct-1", name: "desk" });

      await settings("desk").click();
      await page.locator("[data-supply-row-remove]").click();

      const asking = page.getByRole("alertdialog").or(page.getByRole("dialog")).filter({ hasText: wording("supply.message.login_delete", { name: "desk" }) });

      await asking.getByRole("button", { name: wording("common.action.delete"), exact: true }).click();
      await page.locator('[data-supply-row="acct-1"]').waitFor({ state: "detached", timeout: 10_000 });
      expect(sent.at(-1)).toEqual({ action: "remove-account", account: "acct-1" });
    } finally {
      await context.close();
    }
  }, 120_000);
});
