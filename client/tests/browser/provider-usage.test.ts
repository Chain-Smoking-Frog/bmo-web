import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { moneyText } from "../../apps/web/app/domain/usage";
import { wording } from "../../apps/web/shared/wording";
import { contrast } from "./contrast";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, Locator, Page } from "playwright-core";

// What each Claude account and provider has left (docs/web.md, 「System and organisation」, the supply tab with the platform chosen,
// and 「System and organisation」, the providers tab): no account marked as the one in use and no line naming it, each account on
// its own row with its windows and their bars, an account that is off with none, and a provider's own road with its
// balance and request allowance on the provider's row of the administration screen. The rows stand on shared columns, a bar beside its figure on a
// wide screen and on a line of its own under it on a phone. The console, with the agency's stand-in answering this
// account's reads with two accounts on, one off and a road keeping a balance, is the one given in
// BMO_CONSOLE_TEST_URL, which tests/support/browser-console.ts stands up. The suite stands up no console, so there it
// skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "provider-usage", password: "fixture-password-3768" };
// A desk wide enough that the reading column beside the organisation tree holds a bar beside its figure.
const DESK = { width: 1600, height: 900 };
const PHONE = { width: 360, height: 780 };
const TEST_MS = 120_000;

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

async function opened(viewport: { width: number; height: number }, colorScheme: "light" | "dark" = "light"): Promise<Page> {
  const context = await browser!.newContext({ viewport, colorScheme });
  const [name, value] = cookie.split("=") as [string, string];

  await context.addCookies([{ name, value, url: origin! }]);

  const page = await context.newPage();

  await page.goto(`${origin}/organization?company=platform&tab=supply-credentials`, { waitUntil: "load" });
  await page.locator('[data-account-usage="acct-b"] [data-usage-window]').first().waitFor({ timeout: 30_000 });

  return page;
}

async function box(locator: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  const found = await locator.boundingBox();

  expect(found).not.toBeNull();

  return found!;
}

async function texts(locator: Locator): Promise<string[]> {
  return (await locator.allTextContents()).map((one) => one.replace(/\s+/g, " ").trim());
}

// What every width holds: the figures where they belong and no mark of the account in use.
async function holdsFigures(page: Page): Promise<void> {
  const spent = page.locator('[data-account-usage="acct-a"]');
  const both = page.locator('[data-account-usage="acct-b"]');

  expect(await texts(spent.locator("[data-usage-window] dt"))).toEqual([wording("usage.label.window_weekly")]);
  expect(await texts(spent.locator("[data-usage-window] dd > span").first())).toEqual(["3%"]);
  expect(await texts(both.locator("[data-usage-window] dt"))).toEqual([wording("usage.label.window_session"), wording("usage.label.window_weekly")]);
  expect((await texts(both.locator("[data-usage-window] dd > span:first-of-type"))).slice(0, 2)).toEqual(["75%", "84%"]);
  // Each window says how long is left until it resets.
  for (const reset of await texts(both.locator("[data-usage-window] dd > span:last-child"))) expect(reset.length).toBeGreaterThan(0);
  // An account that is off answers nothing, so it stands no figures.
  await expect(page.locator('[data-account-usage="acct-c"]').count()).resolves.toBe(0);

  // No row is marked as the one in use and no line names it: the account runs go out on carries no badge.
  await expect(page.locator("[data-choice-note]").count()).resolves.toBe(0);
  await expect(page.locator('[data-account="acct-b"] [data-account-marks]').count()).resolves.toBe(0);
  // A login never signed in on the agency's machine says so on its row, never standing as signed in.
  expect(await texts(page.locator('[data-account="acct-d"] [data-account-marks]'))).toEqual([wording("agents.label.login_none")]);

  // An account's figures close its row as far from its bottom edge as its name stands from its top, measured inside
  // the hairlines the list parts its rows with.
  const row = page.locator('[data-account="acct-a"]');
  const account = await box(row);
  const [lineAbove, lineBelow] = await row.evaluate((element) => [getComputedStyle(element).borderTopWidth, getComputedStyle(element).borderBottomWidth].map(parseFloat));
  const name = await box(row.locator("> span:first-child > span:first-child"));
  const figures = await box(page.locator('[data-account-usage="acct-a"] [data-usage-figures]'));
  const above = name.y - (account.y + lineAbove!);
  const below = account.y + account.height - lineBelow! - (figures.y + figures.height);

  expect(Math.abs(above - below)).toBeLessThan(1);

  // Nothing runs past the screen's edge.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

  expect(overflow).toBeLessThanOrEqual(0);
}

// What the providers tab holds: a provider whose figures are its accounts' stands none of its own, and a road's balance
// and allowance stand on its row.
async function providersHold(page: Page): Promise<void> {
  await page.goto(`${origin}/organization?company=platform&tab=providers`, { waitUntil: "load" });
  await page.locator('tr:has([data-provider="deepseek"]) [data-provider-usage="road:deepseek"]').waitFor({ timeout: 30_000 });

  await expect(page.locator('tr:has([data-provider="claude-code"]) [data-provider-usage]').count()).resolves.toBe(0);

  const road = page.locator('tr:has([data-provider="deepseek"]) [data-provider-usage="road:deepseek"]');

  expect(await texts(road.locator("[data-usage-balance] dd > span").first())).toEqual([moneyText({ amount: 12.5, currency: "USD", seenAt: 0, requests: null })]);
  expect(await texts(road.locator("[data-usage-requests] dt"))).toEqual([wording("usage.label.requests_free_models")]);
  expect(await texts(road.locator("[data-usage-requests] dd > span"))).toEqual([wording("usage.label.requests_left", { left: "988", limit: "1,000" })]);
}

// The bars of one group start on one line and the figures end on one line.
async function sharesColumns(page: Page): Promise<void> {
  const rows = page.locator('[data-account-usage="acct-b"] [data-usage-window]');
  const bars = await Promise.all([0, 1].map((at) => box(rows.nth(at).locator('[data-slot="root"]').first())));
  const shares = await Promise.all([0, 1].map((at) => box(rows.nth(at).locator("dd > span").first())));

  expect(Math.abs(bars[0]!.x - bars[1]!.x)).toBeLessThan(1);
  expect(Math.abs(shares[0]!.x + shares[0]!.width - (shares[1]!.x + shares[1]!.width))).toBeLessThan(1);
}

// Every word of the figures reads at 4.5:1 or better on the tab's ground, in the light theme and the dark one.
async function readable(page: Page): Promise<void> {
  const read = await contrast(page, "[data-usage-figures] dt, [data-usage-figures] dd > span");

  expect(read.length).toBeGreaterThan(5);
  for (const one of read) expect({ text: one.text, readable: one.ratio >= 4.5 }).toEqual({ text: one.text, readable: true });
}

describe.skipIf(!origin || !touchReady())("what the platform's supply and the providers tab say each account and provider has left", () => {
  test("on a desk, each bar beside its figure on the row's own line", async () => {
    const page = await opened(DESK);

    try {
      await holdsFigures(page);
      await sharesColumns(page);
      await readable(page);

      const row = page.locator('[data-account-usage="acct-b"] [data-usage-window]').first();
      const bar = await box(row.locator('[data-slot="root"]').first());
      const share = await box(row.locator("dd > span").first());

      expect(bar.x + bar.width).toBeLessThanOrEqual(share.x);
      expect(Math.abs(bar.y + bar.height / 2 - (share.y + share.height / 2))).toBeLessThan(4);

      // The hour a window turns over at is in the shared tooltip on how long is left of it.
      await row.locator("dd > span").last().hover();
      const clock = wording("usage.label.reset_at", { month: "1", date: "1", weekday: "W", hour: "0", minute: "0" });
      const shape = new RegExp(`^${clock.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/1|W|0/g, ".+")}$`);

      expect((await page.getByRole("tooltip").first().textContent())?.trim()).toMatch(shape);
      await providersHold(page);
    } finally {
      await page.context().close();
    }
  }, TEST_MS);

  test("on a phone, each bar on a line of its own under its figure", async () => {
    const page = await opened(PHONE, "dark");

    try {
      await holdsFigures(page);
      await sharesColumns(page);
      await readable(page);

      const row = page.locator('[data-account-usage="acct-b"] [data-usage-window]').first();
      const bar = await box(row.locator('[data-slot="root"]').first());
      const share = await box(row.locator("dd > span").first());

      expect(bar.y).toBeGreaterThanOrEqual(share.y + share.height);

      // The title bar's panel stands the same figures, each bar under its row, inside the panel's width.
      await page.getByRole("button", { name: wording("usage.title.remaining"), exact: true }).first().click();

      const panel = page.locator("[data-usage-figures]").filter({ has: page.locator("[data-usage-window]") }).last();

      await panel.waitFor({ timeout: 10_000 });

      const panelRow = panel.locator("[data-usage-window]").first();
      const panelBar = await box(panelRow.locator('[data-slot="root"]').first());
      const panelShare = await box(panelRow.locator("dd > span").first());

      expect(panelBar.y).toBeGreaterThanOrEqual(panelShare.y + panelShare.height);
      await expect(panel.evaluate((element) => element.scrollWidth - element.clientWidth)).resolves.toBeLessThanOrEqual(0);
      expect(panelBar.x + panelBar.width).toBeLessThanOrEqual(PHONE.width);
      await providersHold(page);
    } finally {
      await page.context().close();
    }
  }, TEST_MS);
});

// A provider's key and workspace in its settings on the providers tab (docs/web.md, the providers tab): the key typed
// once and sent to the platform's secret vault under the file the provider reads, the field emptied and nothing read
// back, the provider's row turning from no key to a key held, and that for a provider taking no workspace as well; the
// workspace chosen as an id, sent to the agency, and set back to the default; at a desk's width and a phone's, each
// control reached and pressed as a finger does.
describe.skipIf(!origin || !touchReady())("a provider's key and workspace on the providers tab", () => {
  for (const viewport of [DESK, PHONE]) {
    test(`are saved each on its own, ${viewport.width}px wide`, async () => {
      const page = await opened(viewport);
      const context = page.context();
      const sent: { path: string; body: Record<string, unknown> }[] = [];
      const kept = new Set<string>();
      let workspace: string | null = null;
      const view = (name: string, keyFile: string, takesWorkspace: boolean) => ({
        name, label: name === "anthropic" ? "Anthropic API" : "Engine X", enabled: true, registered: false, lines: ["worker"],
        reason: kept.has(keyFile) ? null : "no key", reasonEnglish: null,
        foldRatioDefault: 0.5, keyFile, takesWorkspace, workspace: takesWorkspace ? workspace : null, peakHours: [], ownersEngine: false, takesAdvisor: true, advisorWords: []
      });
      const anthropic = () => view("anthropic", "anthropic-api-key", true);

      // The tab reads every provider in the one form, a built-in one carrying no addresses and no models of its own.
      await context.route(/\/api\/provider-forms$/, (route) => route.fulfill({
        json: [
          { ...anthropic(), builtIn: true, road: "anthropic", protocol: null, addresses: null, models: null },
          { ...view("engine-x", "engine-x.key", false), builtIn: true, road: "engine-x", protocol: null, addresses: null, models: null }
        ]
      }));
      await context.route(/\/api\/providers\/anthropic$/, async (route) => {
        const body = route.request().postDataJSON() as Record<string, unknown>;

        sent.push({ path: "provider", body });
        workspace = (body.workspace as string | null) ?? null;

        return await route.fulfill({ json: anthropic() });
      });
      await context.route(/\/api\/secrets$/, async (route) => {
        if (route.request().method() !== "POST") return await route.fulfill({ json: { secrets: [...kept].map((name) => ({ name, changedAt: 1_700_000_000_000 })) } });

        const body = route.request().postDataJSON() as Record<string, unknown>;

        sent.push({ path: "secret", body });
        kept.add(body.name as string);

        return await route.fulfill({ json: { name: body.name } });
      });

      try {
        await page.goto(`${origin}/organization?company=platform&tab=providers`, { waitUntil: "load" });

        // Neither provider's key stands yet, and the table says so.
        const row = (name: string) => page.locator(`[data-provider-key-cell="${name}"]`);

        await row("anthropic").locator('[data-provider-key-status="missing"]').waitFor({ timeout: 30_000 });
        await row("engine-x").locator('[data-provider-key-status="missing"]').waitFor({ timeout: 30_000 });

        // The key and the workspace stand in the provider's settings, opened from its row's settings button.
        const settings = page.locator('tr:has([data-provider="anthropic"]) [data-row-settings]');

        await settings.waitFor({ timeout: 30_000 });
        await settings.click();

        const dialog = page.locator('[data-provider-settings="anthropic"]');
        const form = page.locator('[data-provider-workspace="anthropic"]');

        await dialog.waitFor({ timeout: 30_000 });
        await form.scrollIntoViewIfNeeded();

        // The save stands beside the key's box on its line, and the field's line under both.
        const placed = await dialog.evaluate((root) => {
          const input = root.querySelector("[data-provider-key-input]")!.getBoundingClientRect();
          const button = root.querySelector("[data-provider-key-save]")!.getBoundingClientRect();
          const help = root.querySelector("[data-provider-key] [data-slot=help]")!.getBoundingClientRect();

          return { top: Math.abs(button.top - input.top), beside: button.left >= input.right, under: Math.round(help.top - Math.max(input.bottom, button.bottom)) };
        });

        expect(placed.top).toBeLessThanOrEqual(1);
        expect(placed.beside).toBe(true);
        expect(placed.under).toBe(8);

        // The key, typed and saved, goes to the secret vault under the provider's key file, and the field empties; the
        // settings and the provider's row turn to a key held.
        await dialog.locator("[data-provider-key-input]").fill("sk-ant-example");
        await dialog.locator("[data-provider-key-save]").click();
        await dialog.locator("[data-provider-key-saved]").waitFor({ timeout: 10_000 });
        expect(sent[0]).toEqual({ path: "secret", body: { name: "anthropic-api-key", value: "sk-ant-example", replace: true } });
        expect(await dialog.locator("[data-provider-key-input]").inputValue()).toBe("");
        await dialog.locator('[data-provider-key-status="held"]').waitFor({ timeout: 10_000 });
        await row("anthropic").locator('[data-provider-key-status="held"]').waitFor({ timeout: 10_000 });
        expect(await row("engine-x").locator('[data-provider-key-status="missing"]').count()).toBe(1);

        // A workspace's id chosen and saved goes to the agency; the default saved takes it away.
        await form.getByRole("radio", { name: wording("agents.label.workspace_id") }).click();
        await form.locator("[data-provider-workspace-id]").fill("wrkspc_01Example");
        await form.locator("[data-provider-workspace-save]").click();
        await page.waitForFunction(() => true);
        await form.locator("[data-provider-workspace-save]").and(page.locator(":disabled")).waitFor({ timeout: 10_000 });
        expect(sent[1]).toEqual({ path: "provider", body: { workspace: "wrkspc_01Example" } });

        await form.getByRole("radio", { name: wording("agents.label.workspace_default") }).click();
        await form.locator("[data-provider-workspace-save]").click();
        await form.locator("[data-provider-workspace-save]").and(page.locator(":disabled")).waitFor({ timeout: 10_000 });
        expect(sent[2]).toEqual({ path: "provider", body: { workspace: null } });
        expect(await form.locator("[data-provider-workspace-id]").count()).toBe(0);

        // A provider taking no workspace sets its key in place as well, and carries no workspace form.
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "detached", timeout: 10_000 });
        await page.locator('tr:has([data-provider="engine-x"]) [data-row-settings]').click();

        const plain = page.locator('[data-provider-settings="engine-x"]');

        await plain.locator("[data-provider-key-input]").fill("sk-engine-example");
        await plain.locator("[data-provider-key-save]").click();
        await plain.locator("[data-provider-key-saved]").waitFor({ timeout: 10_000 });
        expect(sent[3]).toEqual({ path: "secret", body: { name: "engine-x.key", value: "sk-engine-example", replace: true } });
        expect(await plain.locator("[data-provider-workspace]").count()).toBe(0);
        await row("engine-x").locator('[data-provider-key-status="held"]').waitFor({ timeout: 10_000 });
      } finally {
        await context.close();
      }
    }, TEST_MS);
  }
});
