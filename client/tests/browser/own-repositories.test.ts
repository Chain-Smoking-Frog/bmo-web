import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, Locator, Page } from "playwright-core";

// The reader's own repositories (docs/web.md, 「Settings」, the own repositories), worked by hand at a desk's width and a phone's:
// at a member's own node the repositories page lists the repositories of their account, and its add, open while the
// chain lets them, adds one in their name, which then stands in the list. Every press lands on the control it says.
// A reader the repositories table and the supervisors list stand for finds each page holding one list at their own
// node: the table in place of the own list, and their own agents table in place of the supervisors list.
// It drives the console tests/support/browser-console.ts stands up; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "own-repositories", password: "fixture-password-4139" };
// An administrator, for whom every agent section stands (tests/browser/own-agents-empty.test.ts signs in with it too,
// reading alone).
const ADMINISTRATOR = { name: "own-agents-none", password: "fixture-password-4116" };
const TEST_MS = 120_000;

let browser: Browser | null = null;
let cookie = "";
let administratorCookie = "";

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ACCOUNT) });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;

  const administrator = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ADMINISTRATOR) });

  expect(administrator.ok).toBe(true);
  administratorCookie = administrator.headers.get("set-cookie")!.split(";")[0]!;
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

async function signedIn(viewport: { width: number; height: number }, as = cookie): Promise<Page> {
  const phone = viewport.width < 600;
  const context = await browser!.newContext({ viewport, hasTouch: phone, isMobile: phone });
  const [name, value] = as.split("=");

  await context.addCookies([{ name: name!, value: value!, url: origin! }]);

  return context.newPage();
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

describe.skipIf(!origin || !touchReady())("the reader's own repositories", () => {
  for (const viewport of [{ width: 1280, height: 900 }, { width: 360, height: 780 }]) {
    const phone = viewport.width < 600;

    test(`a repository of the reader's own is added and stands in the list, ${viewport.width}px wide`, async () => {
      const page = await signedIn(viewport);
      const name = `mine-${viewport.width}`;

      await page.goto(`${origin}/organization?company=me&tab=own-repositories`, { waitUntil: "load" });

      const group = page.locator("[data-own-repositories]");

      await group.waitFor();
      await press(page, page.locator("[data-own-repository-add]"), phone);
      await page.locator("[data-own-repository-name]").fill(name);
      await page.locator("[data-own-repository-path]").fill(`/srv/checkouts/${name}`);
      await press(page, page.locator("button[form='own-repository-form']"), phone);
      await page.locator(`[data-own-repository="${name}"]`).waitFor();
      await page.close();
    }, TEST_MS);

    test(`each page at the administrator's own node holds one list of its rows, ${viewport.width}px wide`, async () => {
      const page = await signedIn(viewport, administratorCookie);
      const sections = () => page.locator("[data-organization-section]").evaluateAll((all) => all.map((one) => one.getAttribute("data-organization-section")));

      // The address naming the own list opens the table's page in its place once who reads is known.
      await page.goto(`${origin}/organization?company=me&tab=own-repositories`, { waitUntil: "load" });
      await page.waitForURL((url) => url.searchParams.get("tab") === "repositories", { timeout: 20_000 });
      await page.locator('[data-organization-section="repositories"]').waitFor();
      expect(await sections()).toEqual(["repositories"]);
      expect(await page.locator("[data-own-repositories]").count()).toBe(0);

      await page.goto(`${origin}/organization?company=me&tab=supervisors`, { waitUntil: "load" });
      await page.locator("[data-own-agents]").waitFor();
      expect(await sections()).toEqual(["agents"]);
      expect(await page.locator("[data-supervisors-table]").count()).toBe(0);
      await page.close();
    }, TEST_MS);
  }
});
