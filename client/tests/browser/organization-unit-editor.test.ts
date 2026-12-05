import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, Locator, Page } from "playwright-core";

// The organisation's structure on the organisation page (docs/web.md, 「System and organisation」): its units drawn as one indented
// tree, each with its menu adding a unit under it, renaming, moving and deleting it, and the switch that lets the head
// below edit their own units. Worked by hand at a desk's width and a phone's, each width on a company of its own, and
// every change read back from the account service's answer. It drives the console tests/support/browser-console.ts
// stands up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ADMINISTRATOR = { name: "qa-admin", password: "fixture-password-3765" };
const RUN = Date.now().toString(36);
const TEST_MS = 120_000;
const WIDTHS = [1280, 360] as const;

interface Row {
  id: number;
  name: string;
  parent: number | null;
  open: boolean;
}

let browser: Browser | null = null;
let cookie = "";
const companies = new Map<number, { company: number; team: number; other: number }>();

async function administer<T>(path: string, method: string, body?: unknown): Promise<T> {
  const answer = await fetch(`${origin}${path}`, { method, headers: { cookie, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

  expect(answer.ok).toBe(true);

  return (await answer.json()) as T;
}

async function structure(company: number): Promise<Row[]> {
  return await administer<Row[]>(`/api/organization/companies/${company}/unit-tree`, "GET");
}

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ADMINISTRATOR) });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;

  for (const width of WIDTHS) {
    const company = (await administer<{ id: number }>("/api/organization/units", "POST", { name: `editor-${width}-${RUN}`, parent: null })).id;
    const team = (await administer<{ id: number }>("/api/organization/units", "POST", { name: `editor-team-${width}-${RUN}`, parent: company })).id;
    const other = (await administer<{ id: number }>("/api/organization/units", "POST", { name: `editor-other-${width}-${RUN}`, parent: company })).id;

    companies.set(width, { company, team, other });
  }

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

// The menu of a unit's row opened by the hand, and one of its items chosen.
async function fromMenu(page: Page, unit: number, item: string, phone: boolean): Promise<void> {
  await press(page, page.locator(`[data-unit-tree-row="${unit}"] [data-unit-tree-actions]`), phone);
  await press(page, page.getByRole("menuitem", { name: item }), phone);
}

// A name written into the dialog the menu opened, and saved.
async function named(page: Page, name: string, phone: boolean): Promise<void> {
  const dialog = page.getByRole("dialog").last();
  const field = dialog.locator("[data-unit-tree-name]");

  await field.fill(name);
  await press(page, dialog.getByRole("button", { name: wording("common.action.save") }), phone);
  await dialog.waitFor({ state: "detached", timeout: 10_000 });
}

describe.skipIf(!origin || !touchReady())("the organisation's structure", () => {
  for (const width of WIDTHS) {
    const phone = width < 600;

    test(`adds, renames, moves and deletes a unit from its menu and lets the head below edit, ${width}px wide`, async () => {
      const { company, team, other } = companies.get(width)!;
      const page = await signedIn({ width, height: phone ? 780 : 900 });

      await visit(page, `/organization?company=${company}&tab=unit-tree`);
      await page.locator(`[data-unit-tree-row="${other}"]`).waitFor({ timeout: 20_000 });
      // Nothing of the tree runs past the screen's edge.
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);

      // A unit added under the team.
      const first = `editor-new-${width}-${RUN}`;

      await fromMenu(page, team, wording("organization.action.add_child"), phone);
      await named(page, first, phone);
      await page.locator("[data-unit-tree-row]", { hasText: first }).waitFor({ timeout: 10_000 });

      const added = (await structure(company)).find((row) => row.name === first)!;

      expect(added.parent).toBe(team);

      // Renamed.
      const second = `editor-renamed-${width}-${RUN}`;

      await fromMenu(page, added.id, wording("organization.action.rename"), phone);
      await named(page, second, phone);
      await page.locator(`[data-unit-tree-row="${added.id}"]`, { hasText: second }).waitFor({ timeout: 10_000 });
      expect((await structure(company)).find((row) => row.id === added.id)?.name).toBe(second);

      // Moved under the other unit.
      await fromMenu(page, added.id, wording("organization.action.move_unit"), phone);

      const dialog = page.getByRole("dialog").last();

      await press(page, dialog.locator("[data-unit-tree-parent]"), phone);
      await press(page, page.getByRole("option", { name: `editor-other-${width}-${RUN}` }), phone);
      const moved = page.waitForResponse((answer) => answer.url().endsWith(`/api/organization/units/${added.id}`) && answer.request().method() === "PATCH");

      await press(page, dialog.getByRole("button", { name: wording("organization.action.move_unit"), exact: true }), phone);
      expect((await moved).ok()).toBe(true);
      await dialog.waitFor({ state: "detached", timeout: 10_000 });
      expect((await structure(company)).find((row) => row.id === added.id)?.parent).toBe(other);

      // The head below allowed to edit under the team.
      const opened = page.waitForResponse((answer) => answer.url().endsWith(`/api/organization/units/${team}/tree-edit`) && answer.request().method() === "PUT");

      await press(page, page.locator(`[data-unit-tree-row="${team}"] [data-unit-tree-open]`), phone);
      expect((await opened).ok()).toBe(true);
      expect((await structure(company)).find((row) => row.id === team)?.open).toBe(true);

      // Deleted for good, once its name is typed.
      await fromMenu(page, added.id, wording("removal.action.delete"), phone);

      const removal = page.getByRole("dialog").last();

      await removal.locator("[data-removal-confirm] input, input[data-removal-confirm]").first().fill(second);
      await press(page, removal.locator("[data-removal-run]"), phone);
      await page.locator(`[data-unit-tree-row="${added.id}"]`).waitFor({ state: "detached", timeout: 20_000 });
      expect((await structure(company)).some((row) => row.id === added.id)).toBe(false);
      await page.close();
    }, TEST_MS);
  }
});
