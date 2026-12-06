import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, Locator, Page } from "playwright-core";

// The organisation screen's scope bar (docs/web.md, 「System and organisation」): the reader's own and the platform
// chosen by their press, and the organisation button opening the organisation dialog, whose search narrows the tree and whose press on a unit chooses it,
// the bar then naming it; each choice a step that stands in the address. Worked by hand at a desk's width and a phone's,
// every press landing on the control it says. It drives the console tests/support/browser-console.ts stands up.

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

describe.skipIf(!origin || !touchReady())("the organisation screen's scope bar", () => {
  for (const viewport of [{ width: 1280, height: 900 }, { width: 360, height: 780 }]) {
    const phone = viewport.width < 600;

    test(`chooses the reader's own, the platform and a unit from its dialog, ${viewport.width}px wide`, async () => {
      const page = await signedIn(viewport);

      await page.goto(`${origin}/organization`, { waitUntil: "load" });

      const bar = page.locator("[data-organization-scope]");

      await bar.waitFor();
      // The screen settles on its first organisation before a hand presses anything.
      await page.waitForURL(/company=/);
      await page.locator("[data-organization-head]").waitFor();
      // No organisation tree stands beside the settings any more.
      expect(await page.locator("[data-organization-picker]").count()).toBe(0);

      await press(page, bar.locator("[data-organization-scope-node='me']"), phone);
      await page.waitForURL(/company=me/);
      await press(page, bar.locator("[data-organization-scope-node='platform']"), phone);
      await page.waitForURL(/company=platform/);

      await press(page, bar.locator("[data-organization-scope-node='organization']"), phone);

      const dialog = page.getByRole("dialog", { name: wording("organization.title.choose") });

      await dialog.waitFor();
      await dialog.locator("[data-organization-picker-search]").fill(`scope-team-${RUN}`);
      await press(page, dialog.locator(`[data-organization-picker-node='${team}']`), phone);
      await dialog.waitFor({ state: "hidden" });
      await page.waitForURL(new RegExp(`unit=${team}`));
      expect(await bar.locator("[data-organization-scope-node='organization']").innerText()).toContain(`scope-team-${RUN}`);
      await page.close();
    }, TEST_MS);
  }
});
