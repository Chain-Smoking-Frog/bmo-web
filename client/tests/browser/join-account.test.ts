import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, Page, Route } from "playwright-core";

// An invited person's account (docs/web.md, 「The join page」): the join page offers the name the invitation was made
// with and takes no account without one. The test console stands no jake hub, so the invitation's own calls are
// answered here. It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands
// up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const TOKEN = "token-3096";
const UNIT = { id: 1, name: "Company A" };

let browser: Browser | null = null;

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

async function standing(page: Page): Promise<void> {
  await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false, null, { timeout: 30_000 });
}

const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

describe.skipIf(!origin || !touchReady())("an invited person's account", () => {
  test("is made only once the person has a name", async () => {
    const context = await browser!.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block", reducedMotion: "reduce" });

    try {
      const page = await context.newPage();
      const accepted: unknown[] = [];

      await page.route(new RegExp(`/api/join/${TOKEN}$`), (route) => json(route, { unit: UNIT, company: UNIT, head: false, fullName: "Person A", expiresAt: Date.now() + 3_600_000, state: "open" }));
      await page.route(new RegExp(`/api/join/${TOKEN}/accept$`), (route) => {
        accepted.push(route.request().postDataJSON());

        return json(route, { user: "9", agent: "u9", credential: "u9.credential", hubUrl: "http://hub.invalid", install: { linux: "install-linux", windows: "install-windows" } }, 201);
      });
      await page.route(new RegExp(`/api/join/${TOKEN}/proof$`), (route) => json(route, { active: false }));
      await page.goto(`${origin}/join/${TOKEN}`, { waitUntil: "load" });
      await standing(page);

      const form = page.locator("#join-form");
      const name = form.locator('input[name="fullName"]');

      await name.waitFor({ timeout: 20_000 });
      expect(await name.inputValue()).toBe("Person A");

      // Emptied, the account is not taken and the field says why.
      await name.fill("  ");
      await form.locator('input[name="name"]').fill("person-a");
      await form.locator('input[name="password"]').fill("a password");
      await page.getByRole("button", { name: wording("join.action.accept"), exact: true }).click();
      await page.getByText(wording("join.error.full_name_empty"), { exact: true }).waitFor({ timeout: 10_000 });
      expect(accepted).toEqual([]);

      // Corrected, it goes with the login and the password.
      await name.fill("Person Ay");
      await page.getByRole("button", { name: wording("join.action.accept"), exact: true }).click();
      await page.getByText(wording("join.message.created").split("\n")[0]!).waitFor({ timeout: 10_000 });
      expect(accepted).toEqual([{ fullName: "Person Ay", name: "person-a", password: "a password" }]);
    } finally {
      await context.close();
    }
  }, 120_000);
});
