import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, Page } from "playwright-core";

// The settings' hearing corrections as a hand works them (docs/web.md, 「Settings」, the hearing section): a row added
// through its form, a form closed with words in it asking first, and a row deleted once asked. It drives the console
// tests/support/browser-console.ts stands up, the corrections' own routes answered by the page, since that console
// stands no voice engine; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ADMINISTRATOR = { name: "settings-hearing", password: "fixture-password-6128" };

let browser: Browser | null = null;
let cookie = "";

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ADMINISTRATOR) });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

// Whether nothing stands over the middle of what a finger presses.
async function reached(page: Page, selector: string): Promise<boolean> {
  return page.locator(selector).first().evaluate((element) => {
    const box = element.getBoundingClientRect();
    const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);

    return top !== null && (top === element || element.contains(top));
  });
}

async function press(page: Page, selector: string): Promise<void> {
  await page.locator(selector).first().scrollIntoViewIfNeeded();
  expect(await reached(page, selector)).toBe(true);
  await page.locator(selector).first().click();
}

describe.skipIf(!origin || !touchReady())("the settings' hearing corrections", () => {
  for (const [width, height, phone] of [[1280, 900, false], [360, 780, true]] as const) {
    test(`adds a row and deletes it once asked, ${width}px wide`, async () => {
      const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, serviceWorkers: "block", reducedMotion: "reduce" });
      const at = cookie.indexOf("=");

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

      const page = await context.newPage();
      // Long words with no space in them, which must break inside the row.
      const long = "a".repeat(64);
      let rows = [{ heard: long, meant: "b".repeat(64), hitCount: 1234 }];

      try {
        await page.route("**/api/hearing-corrections**", async (route) => {
          const request = route.request();

          if (request.method() === "PUT") rows = [...rows, { ...(request.postDataJSON() as { heard: string; meant: string }), hitCount: 0 }];
          if (request.method() === "DELETE") rows = rows.filter((row) => row.heard !== new URL(request.url()).searchParams.get("heard"));
          await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(rows) });
        });
        await page.goto(`${origin}/siren?settings=hearing`, { waitUntil: "load" });

        const row = page.locator("[data-hearing-row]");

        await row.first().waitFor({ timeout: 30_000 });
        expect(await row.first().evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
        await row.first().getByText(wording("hearing.label.hits", { count: "1,234" }), { exact: true }).waitFor();

        await press(page, "[data-hearing-add]");
        await page.locator("[data-hearing-input='heard']").fill("cat");

        // Back with words in the form asks first, and Back on the question keeps the form as it was.
        const asked = page.getByText(wording("common.title.discard_changes"), { exact: true });

        await page.goBack();
        await asked.waitFor();
        await page.goBack();
        await asked.waitFor({ state: "detached" });
        expect(await page.locator("[data-hearing-input='heard']").inputValue()).toBe("cat");

        await page.locator("[data-hearing-input='meant']").fill("cat");
        await page.getByText(wording("hearing.error.same"), { exact: true }).waitFor();
        expect(await page.locator("[data-hearing-save]").isDisabled()).toBe(true);
        await page.locator("[data-hearing-input='meant']").fill("hat");
        await press(page, "[data-hearing-save]");
        await row.nth(1).waitFor({ timeout: 15_000 });
        await page.locator("[data-hearing-input='heard']").waitFor({ state: "detached" });

        await press(page, "[data-hearing-row]:nth-of-type(2) [data-hearing-delete]");
        await page.getByText(wording("hearing.message.delete_confirm"), { exact: true }).waitFor();
        await page.getByRole("button", { name: wording("common.action.delete"), exact: true }).last().click();
        await row.nth(1).waitFor({ state: "detached", timeout: 15_000 });
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
