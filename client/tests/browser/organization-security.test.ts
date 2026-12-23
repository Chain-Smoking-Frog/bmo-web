import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { CONSOLE_LANGUAGE_TAGS, wordsStandWhole } from "./delegation-words";
import { wording } from "../../apps/web/shared/wording";

import type { Browser } from "playwright-core";

// The security tab with the platform chosen (docs/web.md, 「System and organisation」, the security tab): the
// platform's own link sets no word of its own, so its choice reads the pack's word for following above as every link's
// does, never the code the screen keeps, and the list it opens offers that choice beside requiring and not requiring.
// And the row beside it, where what the units below may do with the requirement is chosen: its three words stand whole
// in the closed control and in the list opened at its width, in each of the four languages, at a phone's width and a
// desk's — the platform's own delegation read back as it stood when the row was last left.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ADMINISTRATOR = { name: "second-factor-follow", password: "fixture-password-4711" };
const WIDTHS = [360, 1280] as const;

let browser: Browser | null = null;
let cookie = "";

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const answer = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ADMINISTRATOR) });

  expect(answer.ok).toBe(true);
  cookie = answer.headers.get("set-cookie")!.split(";")[0]!;
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

describe.skipIf(!origin || !touchReady())("the platform's second factor requirement", () => {
  for (const width of WIDTHS) {
    test(`reads following above where the platform sets no word, and offers it among the choices, ${width}px wide`, async () => {
      const phone = width < 600;
      const context = await browser!.newContext({ viewport: { width, height: phone ? 780 : 900 }, isMobile: phone, hasTouch: phone, serviceWorkers: "block", reducedMotion: "reduce", locale: "ko-KR" });
      const at = cookie.indexOf("=");

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

      try {
        const page = await context.newPage();

        expect((await fetch(`${origin}/api/organization/security`, { method: "PUT", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify({ link: "platform", value: null }) })).ok).toBe(true);
        await page.goto(`${origin}/organization?company=platform&tab=security`, { waitUntil: "load" });
        await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false, null, { timeout: 30_000 });

        const choice = page.locator("[data-require-choice]");
        const follow = wording("org_agents.label.choice_inherit");

        await choice.waitFor({ timeout: 20_000 });
        expect((await choice.innerText()).trim()).toBe(follow);

        // Its list, opened where a finger or a pointer lands on it, offers following above with the two words.
        await choice.scrollIntoViewIfNeeded();
        await (phone ? choice.tap() : choice.click());

        const options = page.getByRole("option");

        await options.first().waitFor({ timeout: 10_000 });
        expect((await options.allInnerTexts()).map((one) => one.trim())).toEqual([follow, wording("security.label.require_on"), wording("security.label.require_off")]);
      } finally {
        await context.close();
      }
    }, 120_000);
  }

  for (const width of WIDTHS) {
    for (const { language, locale } of CONSOLE_LANGUAGE_TAGS) {
      test(`the delegation row's three words stand whole in ${language}, ${width}px wide`, async () => {
        const phone = width < 600;
        const context = await browser!.newContext({ viewport: { width, height: phone ? 780 : 900 }, isMobile: phone, hasTouch: phone, serviceWorkers: "block", reducedMotion: "reduce", locale });
        const at = cookie.indexOf("=");

        await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

        try {
          const page = await context.newPage();
          const stood = (await (await fetch(`${origin}/api/organization/security?link=platform`, { headers: { cookie } })).json()) as { delegation: string };

          try {
            await page.goto(`${origin}/organization?company=platform&tab=security`, { waitUntil: "load" });
            await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false, null, { timeout: 30_000 });
            await page.locator("[data-require-delegation]").waitFor({ timeout: 20_000 });

            await wordsStandWhole(page, { selector: "[data-org-security] [data-delegation-select]", phone, language, top: true });
          } finally {
            // The platform's own link stands shared: the row is left as it was found.
            expect((await fetch(`${origin}/api/organization/security`, {
              method: "PUT",
              headers: { cookie, "content-type": "application/json" },
              body: JSON.stringify({ link: "platform", delegation: stood.delegation })
            })).ok).toBe(true);
          }
        } finally {
          await context.close();
        }
      }, 120_000);
    }
  }
});
