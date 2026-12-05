import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";
import { choosePage, menuPages, pageOpen, sectionsShown } from "./platform-tabs";

import type { Browser, Locator, Page } from "playwright-core";

// The organisation screen's scope tree and settings menu (docs/web.md, 「System and organisation」): the platform, the
// companies with their units and the reader's own stand in one tree beside the settings, chosen by a press; the menu
// holds the same pages in the same order at every scope, a page holding nothing there marked and opened as one line
// with a door to each scope that holds it; the agents' policies stand on their own page. Worked by hand at a desk's
// width and a phone's, every press landing on the control it says. It drives the console
// tests/support/browser-console.ts stands up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ADMINISTRATOR = { name: "qa-admin", password: "fixture-password-3765" };
const RUN = Date.now().toString(36);
const TEST_MS = 120_000;

let browser: Browser | null = null;
let cookie = "";
let company = 0;
let team = 0;

async function administer<T>(path: string, method: string, body?: unknown): Promise<T> {
  const answer = await fetch(`${origin}${path}`, { method, headers: { cookie, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

  expect(answer.ok).toBe(true);

  return (await answer.json()) as T;
}

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ADMINISTRATOR) });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  company = (await administer<{ id: number }>("/api/organization/units", "POST", { name: `scope-${RUN}`, parent: null })).id;
  team = (await administer<{ id: number }>("/api/organization/units", "POST", { name: `scope-team-${RUN}`, parent: company })).id;
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

async function signedIn(viewport: { width: number; height: number }): Promise<Page> {
  const phone = viewport.width < 600;
  const context = await browser!.newContext({ viewport, hasTouch: phone, isMobile: phone, locale: "ko-KR" });
  const [name, value] = cookie.split("=");

  await context.addCookies([{ name: name!, value: value!, url: origin! }]);

  return context.newPage();
}

// A page of the console opened, once the browser has taken it over, so a press lands on a control that answers.
async function visit(page: Page, path: string): Promise<void> {
  await page.goto(`${origin}${path}`, { waitUntil: "load" });
  await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false, null, { timeout: 30_000 });
}

// Pressed as a hand presses it: in view, inside the screen's width, nothing standing over its centre.
async function press(page: Page, control: Locator, phone: boolean): Promise<void> {
  await control.scrollIntoViewIfNeeded();

  const box = (await control.boundingBox())!;

  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);

  const covered = await control.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const top = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);

    return top === null || element === top || element.contains(top) ? null : top.outerHTML.slice(0, 200);
  });

  expect(covered).toBeNull();
  if (phone) await control.tap();
  else await control.click();
}

// The scope tree where the hand reaches it: beside the settings at a desk's width, in its drawer on a phone, opened
// from the first button of the head row.
async function scopeTree(page: Page, phone: boolean): Promise<Locator> {
  const label = wording("organization.label.list");

  if (!phone) return page.locator(`[data-choice-tree][aria-label="${label}"]`).first();

  await press(page, page.locator("[data-organization-head] [data-choice-sidebar-open]").first(), phone);

  const drawer = page.getByRole("dialog").last();

  await drawer.locator(`[data-choice-tree][aria-label="${label}"]`).waitFor({ timeout: 10_000 });

  return drawer;
}

// A scope of the tree chosen by the hand, by its row's key.
async function chooseScope(page: Page, key: string, phone: boolean): Promise<void> {
  const tree = await scopeTree(page, phone);
  const row = tree.locator(`[data-choice-tree-row="${key}"]`);

  await row.waitFor({ timeout: 20_000 });
  await press(page, row, phone);
  if (phone) await page.getByRole("dialog").waitFor({ state: "detached", timeout: 10_000 });
}

describe.skipIf(!origin || !touchReady())("the organisation screen's scope tree and menu", () => {
  for (const viewport of [{ width: 1280, height: 900 }, { width: 360, height: 780 }]) {
    const phone = viewport.width < 600;

    test(`chooses the platform, the reader's own and a unit from one tree, the menu the same at each, ${viewport.width}px wide`, async () => {
      const page = await signedIn(viewport);

      await visit(page, `/organization?company=${company}`);
      await page.locator("[data-organization-head]").waitFor();

      const atCompany = (await menuPages(page)).map((one) => one.name);

      await chooseScope(page, "string:platform", phone);
      await page.waitForURL(/company=platform/);
      expect((await menuPages(page)).map((one) => one.name)).toEqual(atCompany);

      await chooseScope(page, "string:me", phone);
      await page.waitForURL(/company=me/);
      expect((await menuPages(page)).map((one) => one.name)).toEqual(atCompany);
      // The reader's own holds their agents and never the organisation's own pages.
      const own = await menuPages(page);

      expect(own.find((one) => one.name === wording("organization.label.page_agents"))?.held).toBe(true);
      expect(own.find((one) => one.name === wording("settings.label.invites"))?.held).toBe(false);

      await chooseScope(page, `number:${team}`, phone);
      await page.waitForURL(new RegExp(`unit=${team}`));
      expect((await menuPages(page)).map((one) => one.name)).toEqual(atCompany);
      await page.close();
    }, TEST_MS);

    test(`opens a page holding nothing at a scope as one line with doors to where it is held, ${viewport.width}px wide`, async () => {
      const page = await signedIn(viewport);

      await visit(page, `/organization?company=me&tab=memory`);

      const empty = page.locator("[data-organization-elsewhere]");

      await empty.waitFor({ timeout: 20_000 });
      expect(await empty.innerText()).toContain(wording("organization.message.page_elsewhere"));
      await press(page, empty.locator("[data-organization-door='platform']"), phone);
      await page.waitForURL(/company=platform/);
      await page.waitForURL(/tab=memory/);
      expect(await sectionsShown(page)).toEqual(["memory"]);
      await page.close();
    }, TEST_MS);

    test(`stands the agents' policies on their own page, the roles beside them, ${viewport.width}px wide`, async () => {
      const page = await signedIn(viewport);

      await visit(page, `/organization?company=platform`);
      await choosePage(page, wording("organization.label.page_policies"));
      await page.waitForURL(/tab=policies/);
      expect(await pageOpen(page)).toBe(wording("organization.label.page_policies"));
      expect(await sectionsShown(page)).toEqual(["policies", "roles"]);
      await page.close();
    }, TEST_MS);
  }
});
