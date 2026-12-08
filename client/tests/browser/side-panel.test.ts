import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, BrowserContext, Page } from "playwright-core";
import type { JobQuestion } from "../../apps/web/shared/types";

// The side panel (docs/web.md, 「The side panel」): its tabs stand over the TODO panel, the title bar's notices button
// counts what waits on the owner and opens the panel on the tab as the reader left it — the choice kept across a close
// and an open and a reload — a notice row is what a press on it reaches, and a press on a link to a share page opens
// that page in the artifacts tab instead of leaving the console. Read at 1280 pixels, where the panel stands beside
// the page, and at 360 on a touch screen, where it is the drawer.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "stepper", password: "fixture-password-2206" };
const NOW = Math.floor(Date.now() / 1000);
const QUESTION: JobQuestion = {
  id: 81,
  todoId: 1,
  asker: "job-1",
  answerer: null,
  question: "question-words",
  options: ["way-a", "way-b"],
  recommended: 0,
  recommendation: null,
  why: "Both work.",
  askedAt: NOW - 60,
  dueAt: NOW + 3_600,
  chosen: null,
  answer: null,
  pausedLeft: null,
  settledAt: null,
  settledBy: null
};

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

async function open(width: number, height: number): Promise<BrowserContext> {
  const phone = width < 640;
  const context = await browser!.newContext({ viewport: { width, height }, locale: "en-US", isMobile: phone, hasTouch: phone, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route(/\/api\/questions(\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return await route.continue();

    await route.fulfill({ json: [QUESTION] });
  });

  return context;
}

// Whether a press at the centre of what the selector names lands on it.
async function reached(page: Page, selector: string): Promise<boolean> {
  return await page.evaluate((named) => {
    const target = document.querySelector(named)!;
    const box = target.getBoundingClientRect();
    const hit = document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2);

    return hit !== null && (hit === target || target.contains(hit) || hit.contains(target));
  }, selector);
}

// Whether the app has stood: hydration is done, so a press lands. A loaded machine's development server takes its
// time over the hydration, and one made before its handlers land is lost.
async function stood(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const root: (Element & { __vue_app__?: { $nuxt?: { isHydrating?: boolean } } }) | null = document.querySelector("#__nuxt");

    return root?.__vue_app__?.$nuxt?.isHydrating === false;
  }, undefined, { timeout: 60_000 });
}

const CASES = [
  { width: 1280, height: 900 },
  { width: 360, height: 780 }
];

describe.skipIf(!origin || !touchReady())("the side panel", () => {
  for (const one of CASES) {
    test(`counts what waits and shows a share page in its artifacts tab, ${one.width}px wide`, async () => {
      const context = await open(one.width, one.height);

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/`, { waitUntil: "load" });

        // The app has stood once hydration is done: a loaded machine's development server takes its time over it,
        // and a press made before its handlers land is lost.
        await stood(page);

        // Beside the page, the count stands on the folded panel's strip, not in the title bar: the panel is folded
        // first, and the strip's notices icon is the button counted, reached and pressed; below the width the
        // title bar's one button is it.
        if (one.width >= 1280) {
          const fold = page.getByRole("button", { name: "Close panel" }).first();

          await fold.waitFor({ state: "visible", timeout: 20_000 });
          await fold.click();
        }

        const bell = one.width >= 1280 ? '[data-side-strip-tab="notices"]' : "[data-notice-count]";
        const bellButton = page.locator(bell).first();

        await bellButton.waitFor({ state: "visible", timeout: 20_000 });
        await page.waitForFunction((named) => document.querySelector(named)?.getAttribute("aria-label")?.endsWith("· 1") ?? false, bell, { timeout: 20_000 });
        expect(await reached(page, bell)).toBe(true);

        await bellButton.click();

        // The drawer opens on the tab as it was left — TODO until another is chosen — so its notices tab is pressed
        // for the row; beside the page the strip's own press opened on the notices already.
        if (one.width < 1280) {
          await page.locator('[role="tab"]:visible', { hasText: "Notices" }).last().click();
        }

        // The question's words stand in the bar over the page as well, so the row is the panel's question carrying
        // them, waited for as such: taken before the panel draws its list, the words alone are the bar's.
        const row = page.locator("[data-owner-question]", { has: page.getByText("question-words", { exact: true }) }).last();

        await row.waitFor({ state: "visible", timeout: 20_000 });
        await row.evaluate((node) => node.setAttribute("data-notice-row", ""));
        // The drawer slides in on a phone; the row is pressed once it stands still.
        await page.waitForFunction(() => {
          const row = document.querySelector("[data-notice-row]")!;
          const box = row.getBoundingClientRect();
          const hit = document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2);

          return hit !== null && row.contains(hit);
        }, null, { timeout: 20_000 });
        expect(await reached(page, "[data-notice-row]")).toBe(true);

        // The tab shown, read off the tab that says it is selected among the side panel's.
        const shown = async (): Promise<string> =>
          await page.evaluate(() =>
            [...document.querySelectorAll('[role="tab"][aria-selected="true"]')]
              .map((tab) => tab.textContent ?? "")
              .filter((text) => /Notices|TODO|Artifacts/.test(text))
              .join("|")
          );

        expect(await shown()).toContain("Notices");

        // The TODO tab lays its search in the row of its buttons, on one centre line.
        await page.locator('[role="tab"]:visible', { hasText: "TODO" }).last().click();

        await page.waitForFunction(() => document.querySelector('[data-search-row] input') !== null, null, { timeout: 20_000 });

        const centres = await page.evaluate(() =>
          [...document.querySelectorAll("[data-search-row]")]
            .filter((row) => (row as HTMLElement).offsetParent !== null)
            .map((row) => {
              const input = row.querySelector("input")!.getBoundingClientRect();
              const button = row.querySelector("button:last-of-type")!.getBoundingClientRect();

              return Math.abs((input.top + input.bottom) / 2 - (button.top + button.bottom) / 2);
            })
        );

        expect(centres.length).toBe(1);
        expect(centres[0]!).toBeLessThan(2);

        await page.locator('[role="tab"]:visible', { hasText: "Notices" }).last().click();

        // A link to a share page, pressed anywhere in the console, opens in the artifacts tab.
        await page.evaluate((base) => {
          const link = document.createElement("a");

          link.href = `${base}/some-unit/share/abc123`;
          link.textContent = "share-link";
          link.dataset.testShare = "";
          link.style.position = "fixed";
          link.style.left = "8px";
          link.style.top = "50%";
          link.style.zIndex = "100000";
          document.body.append(link);
        }, origin!);
        // On a phone the drawer stands over the conversation: it is closed first, as a finger would close it, and the
        // press on the link opens it again on the artifacts tab.
        if (one.width < 640) {
          await page.keyboard.press("Escape");
          await page.locator('[role="dialog"][data-state="open"]').waitFor({ state: "detached", timeout: 20_000 });
        }

        // The link is the test's own, laid over the page: a press is dispatched on it, as a link in a message would
        // receive one.
        await page.locator("[data-test-share]").dispatchEvent("click", { button: 0 });

        const frame = page.locator('iframe[title="share-link"]').last();

        await frame.waitFor({ state: "attached", timeout: 20_000 });
        expect(await frame.getAttribute("src")).toBe(`${origin}/some-unit/share/abc123`);
        expect(await shown()).toContain("Artifacts");
        expect(page.url()).not.toContain("/share/");

        // The head's copy button puts the page's address on the clipboard and the island says so.
        await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(origin!).origin });

        const copy = page.locator('button[aria-label="Copy address"]:visible').last();

        expect(await copy.evaluate((button) => button.getBoundingClientRect().height)).toBeGreaterThanOrEqual(24);
        await copy.click();
        await page.getByText("Address copied.").first().waitFor({ state: "visible", timeout: 20_000 });
        expect(await page.evaluate(async () => await navigator.clipboard.readText())).toBe(`${origin}/some-unit/share/abc123`);

        // The head's new-tab link opens the page in a tab of its own, the console left as it stood.
        const [opened] = await Promise.all([
          context.waitForEvent("page", { timeout: 20_000 }),
          page.locator('a[aria-label="Open in a new tab"]:visible').last().click()
        ]);

        expect(opened.url()).toBe(`${origin}/some-unit/share/abc123`);
        expect(page.url()).not.toContain("/share/");
        expect(await shown()).toContain("Artifacts");
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`keeps the chosen tab across a close and an open and a reload, ${one.width}px wide`, async () => {
      const context = await open(one.width, one.height);

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/`, { waitUntil: "load" });
        await stood(page);

        // The tab standing selected among the side panel's, read off what the browser draws, waited for until it
        // stands — a reloaded page puts the choice back once the app has mounted.
        const shown = async (wanted: string): Promise<void> => {
          await page.waitForFunction(
            (name) =>
              [...document.querySelectorAll('[role="tab"][aria-selected="true"]')]
                .map((tab) => tab.textContent ?? "")
                .filter((text) => /Notices|TODO|Artifacts/.test(text))
                .join("|")
                .includes(name),
            wanted,
            { timeout: 20_000 }
          );
        };

        // The drawer's button, pressed once the app has stood and the stubbed question's count stands on it: a press
        // made before the page's handlers land is lost.
        const pressBell = async (): Promise<void> => {
          const bell = page.locator("[data-notice-count]").first();

          await bell.waitFor({ state: "visible", timeout: 20_000 });
          await page.waitForFunction(
            () => document.querySelector("[data-notice-count]")?.getAttribute("aria-label")?.endsWith("· 1") ?? false,
            null,
            { timeout: 20_000 }
          );
          await bell.click();
        };

        // Below a desk's width the panel is the drawer and stands closed at first; beside the page it stands open.
        if (one.width < 1280) {
          await pressBell();
          await page.locator('[role="dialog"][data-state="open"]').waitFor({ state: "visible", timeout: 20_000 });
        }

        // The reader chooses TODO, with a question waiting on him: the count stands on the button, never on the tab.
        const todoTab = page.locator('[role="tab"]:visible', { hasText: "TODO" }).last();

        await todoTab.waitFor({ state: "visible", timeout: 20_000 });
        await todoTab.click();
        await shown("TODO");

        if (one.width < 1280) {
          // Closing is by Escape; opening again is by the same button, which stands it on the tab as it was left —
          // TODO, not the notices the count would once have chosen.
          await page.keyboard.press("Escape");
          await page.locator('[role="dialog"][data-state="open"]').waitFor({ state: "detached", timeout: 20_000 });

          await pressBell();
          await page.locator('[role="dialog"][data-state="open"]').waitFor({ state: "visible", timeout: 20_000 });
          await shown("TODO");
        } else {
          // Closing is by folding the panel away; opening again is by the strip's TODO icon, and the panel stands
          // unfolded on that tab.
          await page.getByRole("button", { name: "Close panel" }).first().click();
          await page.locator("[data-side-strip]").waitFor({ state: "visible", timeout: 20_000 });

          await page.locator('[data-side-strip-tab="todo"]').click();
          await page.locator("[data-side-strip]").waitFor({ state: "detached", timeout: 20_000 });
          await shown("TODO");
        }

        // The choice is kept in the browser: notices chosen and the page reloaded, the panel stands on notices.
        await page.locator('[role="tab"]:visible', { hasText: "Notices" }).last().click();
        await shown("Notices");

        await page.reload({ waitUntil: "load" });

        if (one.width >= 1280) {
          await shown("Notices");
        } else {
          await pressBell();
          await page.locator('[role="dialog"][data-state="open"]').waitFor({ state: "visible", timeout: 20_000 });
          await shown("Notices");
        }
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
