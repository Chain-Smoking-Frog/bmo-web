import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, BrowserContext, Page } from "playwright-core";
import type { JobQuestion } from "../../apps/web/shared/types";

// The side panel (docs/web.md, 「The side panel」): its tabs stand over the TODO panel, the title bar's notices button
// counts what waits on the owner and opens the panel on its notices, a notice row is what a press on it reaches, and a
// press on a link to a share page opens that page in the artifacts tab instead of leaving the console. Read at 1280
// pixels, where the panel stands beside the page, and at 360 on a touch screen, where it is the drawer.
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

const CASES = [
  { width: 1280, height: 900 },
  { width: 360, height: 780 }
];

describe.skipIf(!origin || !touchReady())("the side panel", () => {
  for (const one of CASES) {
    test(`counts what waits, opens on its notices and shows a share page in its artifacts tab, ${one.width}px wide`, async () => {
      const context = await open(one.width, one.height);

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/`, { waitUntil: "load" });

        // Beside the page, the count stands on the folded panel's strip, not in the title bar: the panel is folded first.
        if (one.width >= 1280) {
          const fold = page.getByRole("button", { name: "Close panel" }).first();

          await fold.waitFor({ state: "visible", timeout: 20_000 });
          await fold.click();
        }

        const bell = page.locator("[data-notice-count]").first();

        await bell.waitFor({ state: "visible", timeout: 20_000 });
        await page.waitForFunction(() => document.querySelector("[data-notice-count]")?.getAttribute("aria-label")?.endsWith("· 1") ?? false, null, { timeout: 20_000 });
        expect(await reached(page, "[data-notice-count]")).toBe(true);

        await bell.click();

        const row = page.getByText("question-words", { exact: true }).last();

        await row.waitFor({ state: "visible", timeout: 20_000 });
        await row.evaluate((node) => node.closest("button")?.setAttribute("data-notice-row", ""));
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
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
