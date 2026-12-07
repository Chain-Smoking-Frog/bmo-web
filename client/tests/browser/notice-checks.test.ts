import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, Locator, Page } from "playwright-core";
import type { OwnerCheck } from "../../apps/web/shared/types";

// The checks a supervisor left to the owner on items whose work is done, in the side panel's notices tab (docs/web.md,
// 「The side panel」): they stand under their own heading, each its words and its item's number and title, count on
// the tab, and one he marks done leaves at once, the console asking for that item's check alone to be taken off. At a
// desk's width, the panel beside the page, and a phone's, the drawer its top bar opens with its notices tab pressed;
// the phone's width holds every row and its button with nothing reaching past the screen.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up, and serves
// the questions and the checks through the page's own routes.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "notice-checks", password: "fixture-password-5172" };
const WIDTHS = [
  { width: 1280, height: 900, phone: false },
  { width: 360, height: 780, phone: true }
] as const;
// How long a step the page takes on its own is waited for.
const STEP_MS = 30_000;
const CHECKS: OwnerCheck[] = [
  { id: 4695, title: "store detail screen", check: "Look at the values the store injects, one by one." },
  { id: 4693, title: "node install", check: "Run the install line on the machine and see the node come up." }
];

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

// The notices tab as the width draws it: beside the page, its tab pressed, or the drawer the top bar opens — standing
// on the tab as it was left — with its notices tab pressed for the checks. A press made before the page's handlers
// land is lost, so each is asked for again a bounded number of times.
async function noticesTab(page: Page, phone: boolean): Promise<Locator> {
  const checks = page.locator("[data-owner-checks]:visible");

  for (let tries = 0; tries < 3 && !(await checks.isVisible()); tries += 1) {
    if (phone) {
      const opener = page.getByRole("button", { name: wording("todo.action.open_todo") }).first();

      await opener.waitFor({ timeout: STEP_MS });
      if (!(await page.getByRole("dialog").isVisible())) await opener.click();
    }

    const tab = page.getByRole("tab", { name: wording("side.label.notices") }).filter({ visible: true }).first();

    await tab.waitFor({ timeout: STEP_MS });
    await tab.click();

    await checks.waitFor({ timeout: 5_000 }).catch(() => undefined);
  }

  await checks.waitFor({ timeout: STEP_MS });

  return checks;
}

describe("the checks left to the owner in the notices tab", () => {
  for (const viewport of WIDTHS) {
    test(`stand under their heading and leave once marked done at ${viewport.width}px`, async () => {
      if (!origin || !touchReady()) return;

      const context = await browser!.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        isMobile: viewport.phone,
        hasTouch: viewport.phone,
        serviceWorkers: "block",
        reducedMotion: "reduce"
      });
      const at = cookie.indexOf("=");
      const marked: number[] = [];

      await context.addCookies([
        { name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin },
        { name: "console_auto_translate", value: "false", url: origin }
      ]);
      await context.route(/\/api\/questions(\?|$)/, async (route) => {
        if (route.request().method() !== "GET") return await route.continue();
        await route.fulfill({ json: [] });
      });
      await context.route(/\/api\/todos\/checks(\?|$)/, (route) =>
        route.fulfill({ json: CHECKS.filter((check) => !marked.includes(check.id)) })
      );
      await context.route(/\/api\/todos(\?|$)/, async (route) => {
        const body = route.request().postDataJSON() as { action?: string; id?: number } | null;

        if (route.request().method() !== "POST" || body?.action !== "checked") return await route.continue();

        marked.push(body.id!);
        await route.fulfill({ json: { ok: true } });
      });

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/`, { waitUntil: "load" });

        const checks = await noticesTab(page, viewport.phone);

        expect((await checks.getByRole("heading").innerText()).trim()).toBe(wording("side.label.check"));

        const rows = checks.locator("[data-owner-check]");

        expect(await rows.count()).toBe(2);
        expect(await rows.first().innerText()).toContain(CHECKS[0]!.check);
        expect(await rows.first().innerText()).toContain(`#${CHECKS[0]!.id} ${CHECKS[0]!.title}`);

        // Every row and its button stand inside the screen's width; nothing reaches past it.
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);

        const button = rows.first().locator("[data-owner-check-done]");

        // The drawer slides in from the screen's edge, so its button stands inside the screen once it has come to rest.
        await page.waitForFunction(
          (id) => {
            const shown = [...document.querySelectorAll(`[data-owner-check="${id}"] [data-owner-check-done]`)]
              .map((one) => one.getBoundingClientRect())
              .find((box) => box.width > 0);

            return shown !== undefined && shown.left >= 0 && shown.right <= window.innerWidth;
          },
          CHECKS[0]!.id,
          { timeout: STEP_MS }
        );
        expect(await button.getAttribute("aria-label")).toBe(wording("side.aria.check_done", { id: CHECKS[0]!.id }));

        if (viewport.phone) await button.tap();
        else await button.click();

        await page.waitForFunction(
          (id) => document.querySelector(`[data-owner-check="${id}"]`) === null,
          CHECKS[0]!.id,
          { timeout: STEP_MS }
        );

        expect(marked).toEqual([CHECKS[0]!.id]);
        expect(await checks.locator("[data-owner-check]").count()).toBe(1);
        expect(await checks.locator("[data-owner-check]").first().innerText()).toContain(CHECKS[1]!.check);
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
