import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, Locator, Page, Route } from "playwright-core";

// A reader's own Anthropic API key (docs/web.md, 「System and organisation」, the supply tab): added from the keys
// group by one of their own secrets' name, which alone the relay is handed, then switched off and removed, each going
// to the relay naming the account. The relay's own checks are its server tests'; here the page's calls are answered as
// the relay answers them. It drives the console given in BMO_CONSOLE_TEST_URL, the one
// tests/support/browser-console.ts stands up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "supply-keys", password: "fixture-password-4414" };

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
    { source: "personal", allowed: true },
    { source: "stop", allowed: true }
  ],
  usage: []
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

// One choice of a select, opened from its control.
async function choose(page: Page, select: Locator, option: string): Promise<void> {
  await select.click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

describe.skipIf(!origin || !touchReady())("a reader's own Anthropic API key", () => {
  test("is added by its secret's name, switched off and removed", async () => {
    const context = await browser!.newContext({ viewport: { width: 1280, height: 900 }, locale: "ko-KR", serviceWorkers: "block", reducedMotion: "reduce" });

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
      await add.click();

      const form = page.getByRole("dialog").filter({ hasText: wording("supply.title.key_add") });

      await form.waitFor({ timeout: 10_000 });
      await choose(page, form.getByLabel(wording("supply.label.road"), { exact: true }), wording("supply.label.road_claude_key"));
      await choose(page, form.getByLabel(wording("supply.label.secret"), { exact: true }), SECRET);
      await form.getByRole("button", { name: wording("common.action.add"), exact: true }).click();

      const row = page.locator("[data-supply-claude-key]");

      await row.waitFor({ timeout: 10_000 });
      expect(sent).toEqual([{ action: "add-account", keyFile: SECRET }]);
      expect(await row.getAttribute("data-supply-key")).toBe(SECRET);

      await page.getByRole("switch", { name: wording("supply.aria.key_switch", { name: SECRET }), exact: true }).click();
      await row.getByText(wording("supply.label.login_off"), { exact: true }).waitFor({ timeout: 10_000 });
      expect(sent.at(-1)).toEqual({ action: "set-account-enabled", account: "acct-4", enabled: false });

      await row.getByRole("button", { name: wording("common.action.delete"), exact: true }).click();

      const asking = page.getByRole("alertdialog").or(page.getByRole("dialog")).filter({ hasText: wording("supply.message.key_delete", { name: SECRET }) });

      await asking.waitFor({ timeout: 10_000 });
      await asking.getByRole("button", { name: wording("common.action.delete"), exact: true }).click();
      await row.waitFor({ state: "detached", timeout: 10_000 });
      expect(sent.at(-1)).toEqual({ action: "remove-account", account: "acct-4" });
    } finally {
      await context.close();
    }
  }, 120_000);
});
