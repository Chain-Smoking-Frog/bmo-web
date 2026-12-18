import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { USAGE_ITEMS } from "../support/usage-items";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, Locator, Page } from "playwright-core";

// A person's own usage items in the usage popover (docs/web.md, 「Usage in the title bar」), on a phone, pressed by a
// finger: a member's title bar holds the usage mark too, opening their items alone; every meter stands as what is
// left with its bar, what was used of its limit and when it resets; a failed read keeps its figures and says so; an
// item is added through the dialog and deleted through its menu. The administrator reads their own items under the
// accounts. The console, with the agency's stand-in keeping each reader's items (tests/support/usage-items.ts), is the
// one given in BMO_CONSOLE_TEST_URL; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const MEMBER = { name: "usage-items-member", password: "fixture-password-4663" };
const ADMINISTRATOR = { name: "usage-items", password: "fixture-password-4662" };
const PHONE = { width: 360, height: 780 };
const TEST_MS = 120_000;
// The agency's names for a person's logins and for the platform's, neither of which a reader is ever shown.
const AGENCY_NAME = /u\d+-|claude-\d/;

// The console's own name for the login an account counts as its own nth, as it reads beside its provider's name.
const numbered = (n: string) => wording("supply.label.login_numbered_short", { number: n });
const PROVIDER = "Claude Code";

let browser: Browser | null = null;

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

async function signedIn(account: { name: string; password: string }, path: string, desk = false): Promise<Page> {
  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(account) });

  expect(login.ok).toBe(true);

  const [name, value] = login.headers.get("set-cookie")!.split(";")[0]!.split("=") as [string, string];
  const context = await browser!.newContext(desk ? { viewport: { width: 1440, height: 900 } } : { viewport: PHONE, hasTouch: true, isMobile: true });

  await context.addCookies([{ name, value, url: origin! }]);

  const page = await context.newPage();

  await page.goto(`${origin}${path}`, { waitUntil: "load" });

  return page;
}

async function texts(locator: Locator): Promise<string[]> {
  return (await locator.allTextContents()).map((one) => one.replace(/\s+/g, " ").trim());
}

// A finger's tap, once what it lands on stands still and is the topmost thing at its centre.
async function tap(page: Page, selector: string): Promise<void> {
  const target = page.locator(selector).first();

  await target.waitFor({ timeout: 30_000 });
  await target.tap();
}

// A field written once the dialog opening it has set its start, which a fill made earlier would lose.
async function filled(field: Locator, value: string): Promise<void> {
  for (let tries = 0; tries < 20 && (await field.inputValue()) !== value; tries++) {
    await field.fill(value);
    await field.page().waitForFunction(() => new Promise((done) => requestAnimationFrame(() => done(true))));
  }

  expect(await field.inputValue()).toBe(value);
}

// What the popover holds of the seeded items, whoever reads.
async function holdsItems(page: Page): Promise<void> {
  const groups = page.locator("[data-usage-source]");

  await groups.first().waitFor({ timeout: 30_000 });
  expect(await texts(groups.locator("> div:first-child > p"))).toEqual([USAGE_ITEMS.read, USAGE_ITEMS.failed]);

  const read = groups.nth(0);
  const meters = read.locator("[data-usage-source-meter]");

  expect(await texts(meters.locator("dt"))).toEqual(["Daily", "Requests"]);
  expect(await texts(meters.locator("dd").first())).toEqual([wording("usage.label.source_left", { amount: "38.0M tokens" })]);
  // A bar for each meter that states a limit; the meter at 5% left reads red.
  await expect(meters.locator('[role="progressbar"], [data-slot="root"]').count()).resolves.toBeGreaterThanOrEqual(2);
  expect(await meters.nth(1).locator("dd").first().getAttribute("class")).toContain("text-error");
  expect((await texts(meters.nth(0).locator("dd").nth(1)))[0]).toContain(wording("usage.label.source_used_of", { used: "12.0M", limit: "50.0M tokens" }));
  // When it resets, as how long is left.
  expect((await texts(meters.nth(0).locator("dd").nth(1)))[0]).toContain(wording("usage.label.reset_in", { time: "" }).trim());
  await expect(read.locator("[data-usage-source-status]").count()).resolves.toBe(0);

  // A failed read keeps the last figures and says how long ago it failed.
  const failed = groups.nth(1);

  expect(await texts(failed.locator("[data-usage-source-status]"))).toEqual([wording("usage.status.source_failed", { ago: wording("common.label.minutes", { m: 2 }) })]);
  expect(await texts(failed.locator("[data-usage-source-meter] dd").first())).toEqual([wording("usage.label.source_used", { amount: "70" })]);

  // Nothing runs past the screen's edge.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

  expect(overflow).toBeLessThanOrEqual(0);
}

describe.skipIf(!origin || !touchReady())("a person's own usage items", () => {
  test("a member's mark opens their own login's figures and their items, which they add and delete by finger", async () => {
    const page = await signedIn(MEMBER, "/rooms");

    // An item a run stopped short left behind is taken first, so the console reads as it was seeded.
    for (const item of (await (await page.request.get(`${origin}/api/usage-sources`)).json()) as { id: number; name: string }[]) {
      if (item.name === USAGE_ITEMS.added) await page.request.delete(`${origin}/api/usage-sources/${item.id}`);
    }

    await tap(page, "[data-usage-mark]");
    await holdsItems(page);
    // A member reads the figures of their own logins alone, as the agency answers a person: no account of the
    // platform's, and no other person's. Each stands under the console's own name for it, its number among theirs,
    // and never under the name or the id the agency keeps it by.
    await expect(page.locator("[data-usage-figures]").count()).resolves.toBe(2);

    const panel = await page.locator('[role="dialog"]').innerText();

    expect(panel).toContain(numbered("01"));
    expect(panel).toContain(numbered("02"));
    expect(panel).not.toMatch(AGENCY_NAME);

    // Added through the dialog: it stands at once, not read yet.
    await tap(page, "[data-usage-source-add]");
    await filled(page.locator("[data-usage-source-name]"), USAGE_ITEMS.added);
    await filled(page.locator("[data-usage-source-url]"), "https://usage.example.com/c");
    await tap(page, "[data-usage-source-save]");

    const added = page.locator("[data-usage-source]").filter({ hasText: USAGE_ITEMS.added });

    await added.waitFor({ timeout: 30_000 });
    expect(await texts(added.locator("[data-usage-source-status]"))).toEqual([wording("usage.status.source_unread")]);

    // Deleted through its menu, after the question.
    await tap(page, `[data-usage-source]:has-text("${USAGE_ITEMS.added}") [data-usage-source-menu]`);
    await tap(page, `[role="menuitem"]:has-text("${wording("common.action.delete")}")`);
    await tap(page, `[role="dialog"] button:has-text("${wording("common.action.delete")}")`);
    await added.waitFor({ state: "detached", timeout: 30_000 });
    await expect(page.locator("[data-usage-source]").count()).resolves.toBe(2);

    await page.context().close();
  }, TEST_MS);

  // Their logins being two, the bar names the one its windows are of, by its number among theirs, and so does the hint
  // of the mark once the bar is too short to name it; neither ever says the name or the id the agency keeps it by.
  test("a member's title bar names their own login by its number and stands its windows at a desk's width", async () => {
    const page = await signedIn(MEMBER, "/rooms", true);

    try {
      const mark = page.locator("[data-usage-mark]").first();

      await page.waitForFunction(() => /60%[\s\S]*30%/.test(document.querySelector("[data-usage-mark]")?.textContent ?? ""), null, { timeout: 30_000 });
      expect(await mark.innerText()).toContain(numbered("01"));
      expect(await mark.innerText()).not.toMatch(AGENCY_NAME);

      await page.setViewportSize({ width: 700, height: 900 });
      await mark.hover();

      const hint = page.getByText(wording("usage.title.remaining_of", { name: `${PROVIDER} · ${numbered("01")}` })).first();

      await hint.waitFor({ timeout: 10_000 });
      expect(await page.locator("body").innerText()).not.toMatch(AGENCY_NAME);
    } finally {
      await page.context().close();
    }
  }, TEST_MS);

  test("the administrator reads their own items under the accounts", async () => {
    const page = await signedIn(ADMINISTRATOR, "/");

    await tap(page, `[data-title-bar-actions] button[aria-label="${wording("usage.title.remaining")}"]`);
    await holdsItems(page);

    // The items stand under the accounts' heading, in the same panel.
    const accounts = await page.getByText(wording("usage.label.claude_accounts")).first().boundingBox();
    const items = await page.locator("[data-usage-sources]").boundingBox();

    expect(accounts).not.toBeNull();
    expect(items!.y).toBeGreaterThan(accounts!.y);

    await page.context().close();
  }, TEST_MS);
});
