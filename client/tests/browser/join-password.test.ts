import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium, devices } from "playwright-core";

import { BROWSER_HOOK_MS, centreOf, fingerOn, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, BrowserContext, Page } from "playwright-core";

// The join page holds the password to the rule every password is, eight characters or more (docs/web.md, 「The join
// page」): a shorter one is said under the password field in the words the password reset says it in and nothing is sent, and a
// longer one takes the invitation. A finger presses the page's own button on a phone and a mouse on a desktop, and
// nothing stands over the button where they press. It drives the console tests/support/browser-console.ts stands up,
// the account service's join routes answered in the browser; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const TOKEN = "join-password-token";
const SUBMIT = 'button[type="submit"][form="join-form"]';

// The invitation and its acceptance as the account service answers them, in the shapes its client names.
const view = {
  company: { id: 1, name: "company-a" },
  unit: { id: 2, name: "unit-a" },
  expiresAt: Date.now() + 3_600_000,
  fullName: "person-a",
  head: false,
  state: "open"
};
const accepted = {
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

// The join page open on a phone or a desktop, with how many acceptances it has sent.
async function joinPage(phone: boolean): Promise<{ context: BrowserContext; page: Page; accepts: () => number }> {
  const context = await browser!.newContext({
    ...(phone ? devices["Pixel 5"] : { viewport: { width: 1280, height: 900 } }),
    serviceWorkers: "block",
    reducedMotion: "reduce"
  });
  let accepts = 0;

  await context.route(new RegExp(`/api/join/${TOKEN}/accept$`), (route) => {
    accepts += 1;

    return route.fulfill({ json: accepted });
  });
  await context.route(new RegExp(`/api/join/${TOKEN}/proof$`), (route) => route.fulfill({ json: { active: false } }));
  await context.route(new RegExp(`/api/join/${TOKEN}$`), (route) => route.fulfill({ json: view }));
  await context.route(/\/api\/desktop\/release$/, (route) => route.fulfill({ json: { release: null } }));

  const page = await context.newPage();

  await page.goto(`${origin}/join/${TOKEN}`, { waitUntil: "load" });
  await page.locator('input[autocomplete="new-password"]').waitFor({ timeout: 20_000 });

  return { context, page, accepts: () => accepts };
}

// The page's own button pressed as a hand presses it: scrolled to, nothing standing over its centre, then a finger's
// tap on a phone and a click on a desktop.
async function pressSubmit(page: Page, phone: boolean): Promise<void> {
  await page.locator(SUBMIT).scrollIntoViewIfNeeded();

  const at = await centreOf(page, SUBMIT);
  const reached = await page.evaluate(
    ([x, y, selector]) => document.elementFromPoint(x as number, y as number)?.closest(selector as string) !== null,
    [at.x, at.y, SUBMIT]
  );

  expect(reached).toBe(true);

  if (phone) await (await fingerOn(page)).tap(at);
  else await page.mouse.click(at.x, at.y);
}

describe.skipIf(!origin || !touchReady())("the join page's password", () => {
  for (const phone of [true, false]) {
    test(`says a password under eight characters under its field and sends nothing ${phone ? "on a phone" : "on a desktop"}`, async () => {
      const { context, page, accepts } = await joinPage(phone);

      try {
        await page.locator('input[autocomplete="username"]').fill("person-a");
        await page.locator('input[autocomplete="new-password"]').fill("seven-7");
        await pressSubmit(page, phone);

        const said = page.getByText(wording("security.error.weak_password"), { exact: true });

        await said.waitFor({ timeout: 10_000 });
        await said.scrollIntoViewIfNeeded();
        expect(await said.isVisible()).toBe(true);
        expect(accepts()).toBe(0);

        await page.locator('input[autocomplete="new-password"]').fill("fixture-password-7741");
        await pressSubmit(page, phone);
        await page.locator("[data-install-copy]").first().waitFor({ timeout: 20_000 });
        expect(accepts()).toBe(1);
      } finally {
        await context.close();
      }
    }, 90_000);
  }
});
