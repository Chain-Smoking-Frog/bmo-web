import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, Locator, Page } from "playwright-core";
import type { HeldItem } from "../../apps/web/shared/types";

// The held items in the side panel's notices tab (docs/web.md, 「The side panel」): they stand under their own heading
// after the questions and the checks, each its number and title as a link that opens the item's job window, its
// reason, and the moments its hold waits for, each a link to the item waited on and marked once it came or can no
// longer come. The tab counts a held item once every moment it waits for has ended. At a desk's width, the panel
// beside the page, and a phone's, the drawer its top bar opens with its notices tab pressed; the phone's width holds
// every row with nothing reaching past the screen.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up, and serves
// the questions, the checks and the held items through the page's own routes.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "notice-held", password: "fixture-password-5173" };
const WIDTHS = [
  { width: 1280, height: 900, phone: false },
  { width: 360, height: 780, phone: true }
] as const;
// How long a step the page takes on its own is waited for.
const STEP_MS = 30_000;
const HELD: HeldItem[] = [
  { id: 4756, title: "second follow-up", reason: "do it once #4745 goes live", kind: "follow", waits: [{ item: 4745, until: "live", outcome: null }] },
  {
    id: 4755,
    title: "first follow-up",
    reason: "do it once #4745 goes live",
    kind: "check",
    waits: [
      { item: 4745, until: "live", outcome: "met" },
      { item: 4744, until: "done", outcome: "unreachable" }
    ]
  },
  { id: 4700, title: "set aside", reason: "the owner set it aside", kind: null, waits: [] }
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

// The notices tab as the width draws it: beside the page, its tab pressed, or the drawer the top bar opens with its
// notices tab pressed. A press made before the page's handlers land is lost, so each is asked for again a bounded
// number of times.
async function noticesTab(page: Page, phone: boolean): Promise<Locator> {
  const held = page.locator("[data-held-items]:visible");

  for (let tries = 0; tries < 3 && !(await held.isVisible()); tries += 1) {
    const tab = page.getByRole("tab", { name: wording("side.label.notices") }).filter({ visible: true }).first();

    if (phone && !(await tab.isVisible())) {
      const opener = page.getByRole("button", { name: wording("todo.action.open_todo") }).first();

      await opener.waitFor({ timeout: STEP_MS });
      await opener.click();
    }

    await tab.waitFor({ timeout: STEP_MS });
    await tab.click();

    await held.waitFor({ timeout: 5_000 }).catch(() => undefined);
  }

  await held.waitFor({ timeout: STEP_MS });

  return held;
}

describe("the held items in the notices tab", () => {
  for (const viewport of WIDTHS) {
    test(`stand under their heading with why each is held and what it waits for at ${viewport.width}px`, async () => {
      if (!origin || !touchReady()) return;

      const context = await browser!.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        isMobile: viewport.phone,
        hasTouch: viewport.phone,
        serviceWorkers: "block",
        reducedMotion: "reduce"
      });
      const at = cookie.indexOf("=");

      await context.addCookies([
        { name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin },
        { name: "console_auto_translate", value: "false", url: origin }
      ]);
      await context.route(/\/api\/questions(\?|$)/, async (route) => {
        if (route.request().method() !== "GET") return await route.continue();
        await route.fulfill({ json: [] });
      });
      await context.route(/\/api\/todos\/checks(\?|$)/, (route) => route.fulfill({ json: [] }));
      await context.route(/\/api\/todos\/held(\?|$)/, (route) => route.fulfill({ json: HELD }));

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/`, { waitUntil: "load" });

        const held = await noticesTab(page, viewport.phone);

        expect((await held.getByRole("heading").innerText()).trim()).toBe(wording("side.label.held"));
        expect(await held.locator("[data-held-item]").count()).toBe(3);

        // An item whose every moment came, or can no longer come, waits on a decision: it alone is counted.
        const tab = page.getByRole("tab", { name: wording("side.label.notices") }).filter({ visible: true }).first();

        expect((await tab.innerText()).replace(wording("side.label.notices"), "").trim()).toBe("1");

        const waiting = held.locator('[data-held-item="4756"]');

        expect((await waiting.locator("[data-notice-item]").innerText()).trim()).toBe("#4756 second follow-up");
        expect((await waiting.locator("[data-held-reason]").innerText()).trim()).toBe("do it once #4745 goes live");
        expect((await waiting.locator('[data-held-wait="4745"]').innerText()).trim()).toBe(wording("side.label.wait_live", { id: 4745 }));

        const ended = held.locator('[data-held-item="4755"]');

        expect((await ended.locator('[data-held-wait="4745"]').innerText()).trim()).toBe(
          `${wording("side.label.wait_live", { id: 4745 })} · ${wording("side.label.wait_met")}`
        );
        expect((await ended.locator('[data-held-wait="4744"]').innerText()).trim()).toBe(
          `${wording("side.label.wait_done", { id: 4744 })} · ${wording("side.label.wait_unreachable")}`
        );
        expect(await held.locator('[data-held-item="4700"] [data-held-waits]').innerText()).toContain(wording("side.label.held_waits_none"));

        // Each moment carries its standing as a mark too, beside its words.
        expect(await held.locator("[data-held-wait]").evaluateAll((links) => links.map((one) => one.getAttribute("data-held-outcome")))).toEqual([
          "waiting",
          "met",
          "unreachable"
        ]);
        expect(await held.locator("[data-held-wait] svg, [data-held-wait] .iconify, [data-held-wait] [class*='i-material-symbols']").count()).toBe(3);

        // A moment's link answers a pointer: its colour under the pointer differs from its colour at rest.
        if (!viewport.phone) {
          const colour = () => ended.locator('[data-held-wait="4745"]').evaluate((one) => getComputedStyle(one).color);
          const rest = await colour();

          await ended.locator('[data-held-wait="4745"]').hover();
          await page.waitForFunction(
            ([at]) => getComputedStyle(document.querySelector(`[data-held-item="4755"] [data-held-wait="4745"]`)!).color !== at,
            [rest],
            { timeout: STEP_MS }
          );
          await page.mouse.move(0, 0);
        }

        // Every row stands inside the screen's width once the drawer has come to rest; nothing reaches past it.
        await page.waitForFunction(
          () => {
            const shown = [...document.querySelectorAll("[data-held-item] [data-held-waits]")]
              .map((one) => one.getBoundingClientRect())
              .filter((box) => box.width > 0);

            return shown.length > 0 && shown.every((box) => box.left >= 0 && box.right <= window.innerWidth);
          },
          null,
          { timeout: STEP_MS }
        );
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);

        // A moment's link opens the item waited on, the panel turned to TODO for it.
        const link = ended.locator('[data-held-wait="4745"]');

        if (viewport.phone) await link.tap();
        else await link.click();

        await page.waitForURL((url) => url.searchParams.get("todo") === "4745", { timeout: STEP_MS });
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
