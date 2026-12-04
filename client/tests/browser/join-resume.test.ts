import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium, devices } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, BrowserContext, Page } from "playwright-core";

// The join page of an invitation already used (docs/web.md, 「The join page」): while the account it made waits for
// its machine, the page opens on that account's connection, the line saying it waits and the install lines a finger
// reaches by scrolling, so a person who left before connecting carries on; once the account is enabled, the page says
// the account is ready and offers the login a finger reaches, and shows nothing to connect. It drives the console tests/support/browser-console.ts stands
// up, the account service's join routes answered in the browser; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const TOKEN = "join-resume-token";

// The invitation and its waiting account's connection as the account service answers them, in the shapes its client
// names.
const view = {
  company: { id: 1, name: "company-a" },
  unit: { id: 2, name: "unit-a" },
  expiresAt: Date.now() + 3_600_000,
  fullName: "person-a",
  head: false,
  state: "used"
};
const connection = {
  agent: "machine-a",
  credential: "credential-a",
  hubUrl: "https://hub.example.test",
  user: "person-a",
  install: { linux: "curl -fsSL https://hub.example.test/install.sh | sh -s -- linux-line", windows: "irm https://hub.example.test/install.ps1 | iex # windows-line" }
};

let browser: Browser | null = null;

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

// The join page of the used invitation, on a phone or a desktop, its account waiting for its machine or enabled.
async function usedPage(phone: boolean, waiting: boolean): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser!.newContext({
    ...(phone ? devices["Pixel 5"] : { viewport: { width: 1280, height: 900 } }),
    serviceWorkers: "block",
    reducedMotion: "reduce"
  });

  await context.route(new RegExp(`/api/join/${TOKEN}/connection$`), (route) =>
    waiting
      ? route.fulfill({ json: connection })
      : // As the console's relay answers the account service's refusal: its words and the code beside them.
        route.fulfill({ status: 409, json: { statusCode: 409, statusMessage: "Conflict", message: wording("join.error.account_active"), data: { code: "account-active", field: null } } })
  );
  await context.route(new RegExp(`/api/join/${TOKEN}/proof$`), (route) => route.fulfill({ json: { active: false } }));
  await context.route(new RegExp(`/api/join/${TOKEN}$`), (route) => route.fulfill({ json: view }));
  // No desktop release, so the page chooses jake's command and its install lines stand.
  await context.route(/\/api\/desktop\/release$/, (route) => route.fulfill({ json: { release: null } }));

  const page = await context.newPage();

  await page.goto(`${origin}/join/${TOKEN}`, { waitUntil: "load" });

  return { context, page };
}

describe.skipIf(!origin || !touchReady())("the join page of a used invitation", () => {
  for (const phone of [true, false]) {
    const where = phone ? "on a phone" : "on a desktop";

    test(`opens on the waiting account's connection ${where}`, async () => {
      const { context, page } = await usedPage(phone, true);

      try {
        const line = page.locator("[data-join-connect-line]");

        await line.waitFor({ timeout: 20_000 });
        expect(await line.innerText()).toBe(wording("join.message.resumed"));

        // The install lines stand below, reached by scrolling where the screen is short.
        const install = page.locator("[data-install-copy]").first();

        await install.scrollIntoViewIfNeeded();
        expect(await install.isVisible()).toBe(true);
        expect(await page.getByText(wording("join.message.used"), { exact: true }).count()).toBe(0);
        expect(await page.locator('input[autocomplete="new-password"]').count()).toBe(0);
      } finally {
        await context.close();
      }
    }, 90_000);

    test(`says the account is ready and offers its login once it is enabled ${where}`, async () => {
      const { context, page } = await usedPage(phone, false);

      try {
        await page.getByText(wording("join.message.joined").split("\n")[0]!, { exact: false }).waitFor({ timeout: 20_000 });
        expect(await page.getByText(wording("join.message.used"), { exact: true }).count()).toBe(0);
        expect(await page.locator("[data-join-connect-line]").count()).toBe(0);
        expect(await page.locator("[data-install-copy]").count()).toBe(0);

        // The login stands in reach, nothing over it, and pressing it goes to the sign-in.
        const login = page.locator("[data-join-login]");

        await login.scrollIntoViewIfNeeded();

        const box = (await login.boundingBox())!;
        const reached = await login.evaluate((element, [x, y]) => element.contains(document.elementFromPoint(x, y)), [box.x + box.width / 2, box.y + box.height / 2] as const);

        expect(reached).toBe(true);
        if (phone) await login.tap();
        else await login.click();
        await page.waitForURL((address) => address.pathname.endsWith("/login"), { timeout: 20_000 });
      } finally {
        await context.close();
      }
    }, 90_000);
  }
});
