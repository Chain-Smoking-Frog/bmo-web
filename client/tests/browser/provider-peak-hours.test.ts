import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, Page } from "playwright-core";

// A provider's peak hours in its settings on the providers tab (docs/web.md, 「System and organisation」, the providers
// tab): added, shown on Korea's clock too, changed and removed after asking, the dialog asking before a change is
// thrown away. Driven by a finger on a phone and by a pointer at a desk's width.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "custom-providers", password: "fixture-password-4303" };
const TAB = "/organization?company=platform&tab=providers";

let browser: Browser | null = null;
let cookie = "";

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const answer = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ACCOUNT) });

  expect(answer.ok).toBe(true);
  cookie = answer.headers.get("set-cookie")!.split(";")[0]!;
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

async function pageAt(width: number, height: number): Promise<Page> {
  const phone = width < 640;
  const context = await browser!.newContext({ viewport: { width, height }, hasTouch: phone, isMobile: phone, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

  const page = await context.newPage();

  await page.goto(`${origin}${TAB}`, { waitUntil: "load" });
  await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false, null, { timeout: 30_000 });
  await page.locator('[data-provider="deepseek"]').waitFor({ timeout: 30_000 });

  return page;
}

// Whether what the locator draws stands inside the window's width.
async function inWidth(page: Page, selector: string): Promise<boolean> {
  return await page.locator(selector).evaluateAll((elements) => elements.every((one) => {
    const box = one.getBoundingClientRect();

    return box.width === 0 || (box.left >= -0.5 && box.right <= window.innerWidth + 0.5);
  }));
}

// Waits until as many dialogs stand, a question among them.
async function dialogs(page: Page, count: number): Promise<void> {
  await page.waitForFunction((wanted) => document.querySelectorAll('[role="dialog"], [role="alertdialog"]').length === wanted, count, { timeout: 10_000 });
}

describe.skipIf(!origin)("a provider's peak hours", () => {
  for (const [width, height] of [[360, 740], [1280, 800]] as const) {
    test(`are added, changed and removed at ${width} wide`, async () => {
      const page = await pageAt(width, height);
      const press = async (selector: ReturnType<Page["locator"]>): Promise<void> => (width < 640 ? await selector.tap() : await selector.click());

      try {
        await press(page.locator('tr:has([data-provider="deepseek"]) [data-row-settings]'));

        const hours = page.locator('[data-peak-hours="deepseek"]');

        await hours.locator("[data-peak-none]").waitFor({ timeout: 10_000 });
        await press(hours.locator("[data-peak-add]"));

        const form = page.locator("[data-peak-form]");
        const dialog = page.getByRole("dialog").filter({ has: form });
        const add = dialog.getByRole("button", { name: wording("common.action.add"), exact: true });

        await form.waitFor({ timeout: 10_000 });
        await expect(add.isDisabled()).resolves.toBe(true);

        await press(dialog.getByRole("button", { name: wording("agents.label.peak_days"), exact: true }));
        await press(page.getByRole("option", { name: wording("usage.label.weekday_mon"), exact: true }));
        await page.keyboard.press("Escape");
        await dialog.getByLabel(wording("agents.label.peak_starts"), { exact: true }).fill("16:00");
        await dialog.getByLabel(wording("agents.label.peak_ends"), { exact: true }).fill("18:00");
        await press(dialog.getByRole("button", { name: wording("agents.label.peak_timezone"), exact: true }));
        await page.keyboard.type("UTC");
        await press(page.getByRole("option", { name: "UTC", exact: true }));
        expect(await inWidth(page, "[data-peak-form] input, [data-peak-form] button")).toBe(true);
        await press(add);
        await form.waitFor({ state: "detached", timeout: 10_000 });

        const row = hours.locator("[data-peak-window]");
        const time = (days: string, starts: string, ends: string) => wording("agents.status.peak_time", { days: wording(days), starts, ends });

        await row.waitFor({ timeout: 10_000 });
        expect(await row.locator("[data-peak-time]").innerText()).toBe(time("usage.label.weekday_mon", "16:00", "18:00"));
        expect(await row.locator("[data-peak-zone]").innerText()).toBe("UTC");
        // Monday 16:00 UTC is Tuesday 01:00 in Korea.
        expect(await row.locator("[data-peak-korean]").innerText()).toBe(wording("agents.status.peak_korean", { time: time("usage.label.weekday_tue", "01:00", "03:00") }));
        expect(await inWidth(page, "[data-peak-window] *")).toBe(true);

        // A form left untouched closes asking nothing.
        await press(row.locator("[data-peak-edit]"));
        await form.waitFor({ timeout: 10_000 });
        await page.keyboard.press("Escape");
        await form.waitFor({ state: "detached", timeout: 10_000 });

        // A change thrown away is asked first, and Back on the question stays with the change kept.
        await press(row.locator("[data-peak-edit]"));
        await form.waitFor({ timeout: 10_000 });
        await dialog.getByLabel(wording("agents.label.peak_ends"), { exact: true }).fill("19:00");
        await page.goBack();
        await dialogs(page, 3);
        await page.goBack();
        await dialogs(page, 2);
        expect(await dialog.getByLabel(wording("agents.label.peak_ends"), { exact: true }).inputValue()).toBe("19:00");
        await press(dialog.getByRole("button", { name: wording("common.action.save"), exact: true }));
        await form.waitFor({ state: "detached", timeout: 10_000 });
        await row.getByText(time("usage.label.weekday_mon", "16:00", "19:00"), { exact: true }).waitFor({ timeout: 10_000 });

        await press(row.locator("[data-peak-delete]"));
        // Asked in the window's own row; Back takes the question away and keeps the window.
        await row.locator("[data-peak-asking]").waitFor({ timeout: 10_000 });
        await page.goBack();
        await row.locator("[data-peak-asking]").waitFor({ state: "detached", timeout: 10_000 });
        await press(row.locator("[data-peak-delete]"));
        expect(await inWidth(page, "[data-peak-asking] *")).toBe(true);
        await press(row.locator("[data-peak-delete-confirm]"));
        await hours.locator("[data-peak-none]").waitFor({ timeout: 10_000 });
      } finally {
        await page.context().close();
      }
    }, 120_000);
  }
});
