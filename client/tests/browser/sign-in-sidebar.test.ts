import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { SCREENS } from "../../apps/web/app/domain/screens";
import { wording } from "../../apps/web/shared/wording";
import { HARNESS_SCREEN_UNITS } from "../support/harness-screens";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, BrowserContext, Locator, Page } from "playwright-core";

// What a tab knows of its reader belongs to the login it was read for (docs/web.md, 「Access」): a login made on the
// login screen, with no new page drawn for it, finds the administrator's screens in the sidebar, and a tab signed out
// and signed in again as a member finds none of them, with no reload. The list of screens a login reads is held back
// until the shell the login leads to stands, as a deployment's answers late while it asks every unit. It drives the
// console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ADMINISTRATOR = { name: "sign-in-admin", password: "fixture-password-5201" };
const MEMBER = { name: "sign-in-member", password: "fixture-password-5202" };
const ADMINISTRATOR_SCREENS = SCREENS.filter((screen) => screen.administrator === true && screen.brought !== true).map((screen) => wording(screen.label));

let browser: Browser | null = null;

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

// A tab with nobody signed in, and the way to hold its reads of the list of screens back and let them go.
interface Tab {
  context: BrowserContext;
  hold: () => void;
  release: () => void;
}

async function freshTab(): Promise<Tab> {
  const context = await browser!.newContext({ viewport: { width: 1280, height: 800 }, locale: "ko-KR", serviceWorkers: "block", reducedMotion: "reduce" });
  let gate: Promise<void> = Promise.resolve();
  let release = () => {};

  await context.route(/\/api\/console-bundles(\?.*)?$/, async (route) => {
    await gate;
    await route.continue();
  });

  return {
    context,
    hold: () => {
      gate = new Promise((done) => (release = done));
    },
    release: () => release()
  };
}

async function standing(page: Page): Promise<void> {
  await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false, null, { timeout: 30_000 });
}

// The login screen: the name and the password typed, the login pressed, and the screen left.
async function signIn(page: Page, account: { name: string; password: string }): Promise<void> {
  await page.locator('input[autocomplete="username"]').fill(account.name);
  await page.locator('input[type="password"]').fill(account.password);
  await page.locator('button[type="submit"]').first().click();
  await page.waitForURL((url) => !url.pathname.endsWith("/login"), { timeout: 20_000 });
}

// A sign-in into a shell: the list of screens the login reads is held back until the sidebar it leads to stands, and
// let go then.
async function signInToShell(page: Page, tab: Tab, account: { name: string; password: string }): Promise<void> {
  tab.hold();
  await signIn(page, account);
  await page.locator("[id^='console-sidebar-']").first().waitFor({ timeout: 20_000 });
  tab.release();
}

// The sidebar once the list of screens has come: the store every reader keeps and a screen a unit brings stand in it.
async function listed(page: Page): Promise<Locator> {
  const sidebar = page.locator("[id^='console-sidebar-']").first();

  for (const name of [wording("screens.label.catalogue"), HARNESS_SCREEN_UNITS[0]!]) {
    await sidebar.getByRole("link", { name, exact: true }).waitFor({ timeout: 20_000 });
  }

  return sidebar;
}

describe.skipIf(!origin || !touchReady())("the sidebar after a sign-in", () => {
  test("a login and the next one in the same tab find their own screens with no reload", async () => {
    const tab = await freshTab();

    try {
      const page = await tab.context.newPage();
      let reloads = 0;

      await page.goto(`${origin}/login`, { waitUntil: "load" });
      await standing(page);
      page.on("load", () => (reloads += 1));

      await signInToShell(page, tab, ADMINISTRATOR);

      const first = await listed(page);

      expect(ADMINISTRATOR_SCREENS.length).toBeGreaterThan(0);
      for (const name of ADMINISTRATOR_SCREENS) await first.getByRole("link", { name, exact: true }).waitFor({ timeout: 20_000 });

      await first.getByRole("button", { name: ADMINISTRATOR.name }).last().click();
      await page.getByRole("menuitem", { name: wording("app.action.logout") }).click();
      await page.waitForURL((url) => url.pathname.endsWith("/login"), { timeout: 20_000 });
      await signInToShell(page, tab, MEMBER);

      const second = await listed(page);

      for (const name of ADMINISTRATOR_SCREENS) expect(await second.getByRole("link", { name, exact: true }).count()).toBe(0);
      expect(reloads).toBe(0);
    } finally {
      await tab.context.close();
    }
  }, 180_000);
});
