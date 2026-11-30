import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, BrowserContext, Page } from "playwright-core";

// The agents screen's two model tabs follow the agency's model resource (docs/web.md, 「Agent management
// screen」): the registered models at `/models`, listed, created, changed and removed there, and the model
// files at `/model-catalogue`, listed, saved and removed there. It drives the console
// tests/support/browser-console.ts stands up; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "agent-topbar", password: "fixture-password-1558" };

let browser: Browser | null = null;
let cookie = "";

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const login = await fetch(`${origin}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(ACCOUNT)
  });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

async function open(viewport: { width: number; height: number }, phone = false): Promise<BrowserContext> {
  const context = await browser!.newContext({ viewport, isMobile: phone, hasTouch: phone, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

  return context;
}

// The section the agents screen was last opened at: the models and the model files share the supply page with the
// other supply sections, so each one's add stands at its own section's head (docs/web.md, 「System and organisation」).
let opened: "models" | "model-files" = "models";

// The agents screen at one of its tabs, read to the end.
async function agents(page: Page, tab: "models" | "model-files", first: string): Promise<void> {
  opened = tab;
  await page.goto(`${origin}/organization?company=platform&tab=${tab}`, { waitUntil: "load" });
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);
  await page.locator(first).waitFor({ timeout: 15_000 });
}

// The table row a cell stands in.
function rowOf(page: Page, selector: string) {
  return page.locator("tr", { has: page.locator(selector) });
}

// What one row says, once it is drawn.
async function rowText(page: Page, selector: string): Promise<string> {
  await rowOf(page, selector).waitFor();

  return await rowOf(page, selector).innerText();
}

// A row's more-menu, opened.
async function openMenu(page: Page, row: string, name: string): Promise<void> {
  await rowOf(page, row).getByRole("button", { name: wording("common.aria.menu_of", { name }) }).click();
  await page.getByRole("menuitem", { name: wording("common.action.edit") }).waitFor();
}

// The open section's add, standing at its section's head at every width.
function sectionAdd(page: Page) {
  return page.locator(`[data-organization-section="${opened}"] [data-section-add]`);
}

async function addFromTabRow(page: Page): Promise<void> {
  await sectionAdd(page).click();
}

// What stands once a save went through: its box gone and nothing asking to throw changes away (docs/web.md,
// 「Forms」), so the texts of every dialog still standing, which is none.
async function standingAfterSave(page: Page): Promise<string[]> {
  await page.getByRole("dialog").first().waitFor({ state: "detached", timeout: 15_000 }).catch(() => undefined);

  return await page.getByRole("dialog").allInnerTexts();
}

// A removal asked first in a dialog, answered with its way through.
async function removeAsked(page: Page): Promise<void> {
  await page.getByRole("menuitem", { name: wording("common.action.delete") }).click();

  const asked = page.getByRole("dialog");

  await asked.getByRole("button", { name: wording("common.action.delete") }).click();
  await asked.waitFor({ state: "detached" });
}

describe.skipIf(!origin || !touchReady())("the agents screen's model sections", () => {
  test("list, create, change and remove a registered model", async () => {
    const context = await open({ width: 1280, height: 900 });

    try {
      const page = await context.newPage();

      await agents(page, "models", '[data-registration="model-a"]');

      // The list as the agency serves it, with what names each registration.
      expect(await rowText(page, '[data-registration="model-a"]')).toContain("model-a-7b");
      expect(await rowText(page, '[data-registration="model-a"]')).toContain(wording("agents.label.used_by_repository", { name: "repo-b" }));
      expect(await rowText(page, '[data-registration="model-b"]')).toContain("model-b-7b");

      // A create, from the tab row's own add button.
      await addFromTabRow(page);

      const add = page.getByRole("dialog");

      await add.getByLabel(wording("common.label.name"), { exact: true }).fill("model-c");
      await add.getByLabel(wording("common.label.model")).fill("model-c-7b");
      await add.getByRole("button", { name: wording("common.action.add") }).click();

      const created = page.locator('[data-registration="model-c"]');

      await created.waitFor();
      expect(await standingAfterSave(page)).toEqual([]);
      expect(await rowText(page, '[data-registration="model-c"]')).toContain("model-c-7b");

      // A change, the name fixed once made.
      await openMenu(page, '[data-registration="model-c"]', "model-c");
      await page.getByRole("menuitem", { name: wording("common.action.edit") }).click();

      const change = page.getByRole("dialog");

      expect(await change.getByLabel(wording("common.label.name"), { exact: true }).inputValue()).toBe("model-c");
      expect(await change.getByLabel(wording("common.label.name"), { exact: true }).isDisabled()).toBe(true);
      await change.getByLabel(wording("common.label.model")).fill("model-c-13b");
      await change.getByRole("button", { name: wording("common.action.save") }).click();
      await rowOf(page, '[data-registration="model-c"]').getByText("model-c-13b").waitFor();
      expect(await standingAfterSave(page)).toEqual([]);

      // A removal, asked first.
      await openMenu(page, '[data-registration="model-c"]', "model-c");
      await removeAsked(page);
      await created.waitFor({ state: "detached" });
    } finally {
      await context.close();
    }
  }, 180_000);

  test("list, create, change and remove a model file", async () => {
    const context = await open({ width: 1280, height: 900 });

    try {
      const page = await context.newPage();

      await agents(page, "model-files", '[data-entry="entry-a"]');

      // The list as the agency serves it.
      expect(await rowText(page, '[data-entry="entry-a"]')).toContain("entry-a.gguf");

      // The tab row's own add button.
      await addFromTabRow(page);

      const add = page.getByRole("dialog");

      await add.getByLabel(wording("common.label.name"), { exact: true }).fill("entry-c");
      await add.getByLabel(wording("agents.label.worker_label"), { exact: true }).fill("Entry C");
      await add.getByLabel(wording("agents.label.model_file"), { exact: true }).fill("entry-c.gguf");
      await add.getByLabel(wording("agents.label.model_bytes")).fill("1000000000");
      await add.getByLabel("SHA-256").first().fill("b".repeat(64));
      await add.getByLabel(wording("agents.label.engine")).fill("engine-a");
      await add.getByRole("button", { name: wording("common.action.add") }).click();

      const created = page.locator('[data-entry="entry-c"]');

      await created.waitFor();
      expect(await standingAfterSave(page)).toEqual([]);
      expect(await rowText(page, '[data-entry="entry-c"]')).toContain("entry-c.gguf");

      await openMenu(page, '[data-entry="entry-c"]', "Entry C");
      await page.getByRole("menuitem", { name: wording("common.action.edit") }).click();

      const change = page.getByRole("dialog");

      await change.getByLabel(wording("agents.label.worker_label")).fill("Entry C changed");
      await change.getByRole("button", { name: wording("common.action.save") }).click();
      await rowOf(page, '[data-entry="entry-c"]').getByText("Entry C changed").waitFor();
      expect(await standingAfterSave(page)).toEqual([]);

      await openMenu(page, '[data-entry="entry-c"]', "Entry C changed");
      await removeAsked(page);
      await created.waitFor({ state: "detached" });
    } finally {
      await context.close();
    }
  }, 180_000);

  test("stands whole on a phone", async () => {
    const context = await open({ width: 390, height: 844 }, true);

    try {
      const page = await context.newPage();

      await agents(page, "models", '[data-registration="model-a"]');

      const measured = await page.evaluate(() => {
        const buttons = [...document.querySelectorAll<HTMLElement>("tr button[aria-haspopup='menu']")];

        return {
          pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          menus: buttons.map((one) => one.getBoundingClientRect()).map((one) => ({ width: one.width, height: one.height })),
          status: [...document.querySelectorAll<HTMLElement>("[data-registration-health]")].map((one) => one.innerText)
        };
      });

      // The page never scrolls sideways, and every row's menu is the shared small square to press.
      expect(measured.pageOverflow).toBeLessThanOrEqual(1);
      expect(measured.menus.filter((one) => one.width < 28 || one.height < 28)).toEqual([]);
      // Whether an engine answers stands in a column of its own, apart from the name.
      expect(measured.status.join("\n")).toContain(wording("agents.label.registry_healthy"));

      // The box a create opens is centred and whole, its buttons inside the visible screen.
      await sectionAdd(page).tap();

      const box = await page.getByRole("dialog").boundingBox();

      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.y).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(390 + 1);
      expect(box!.y + box!.height).toBeLessThanOrEqual(844 + 1);
    } finally {
      await context.close();
    }
  }, 180_000);
});
