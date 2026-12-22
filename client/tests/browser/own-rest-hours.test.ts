import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, Locator } from "playwright-core";

// A reader's own automatic rest hours under their agents (docs/web.md, 「Settings」, the own-agents section): the
// provider's hours marked as the default, a change saved as the reader's own list, and the way back to the default,
// by a finger on a phone and a pointer at a desk. It drives the console tests/support/browser-console.ts stands up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "own-agents", password: "fixture-password-4114" };

let browser: Browser | null = null;
let cookie = "";

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ACCOUNT) });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

// Whether what the locator draws stands whole across the viewport's width.
async function inWidth(element: Locator): Promise<boolean> {
  return await element.locator("*").evaluateAll((nodes) => nodes.every((node) => {
    const box = node.getBoundingClientRect();

    return box.width === 0 || (box.left >= -0.5 && box.right <= innerWidth + 0.5);
  }));
}

describe.skipIf(!origin || !touchReady())("a reader's automatic rest hours", () => {
  for (const [width, height, phone] of [[360, 740, true], [1280, 800, false]] as const) {
    test(`start at the default, are made their own and put back, ${width}px wide`, async () => {
      const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, locale: "ko-KR", serviceWorkers: "block", reducedMotion: "reduce" });
      const at = cookie.indexOf("=");

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

      try {
        const page = await context.newPage();
        const press = async (control: Locator): Promise<void> => (phone ? await control.tap() : await control.click());

        await page.goto(`${origin}/organization?company=me&tab=rest-hours`, { waitUntil: "load" });

        const provider = page.locator('[data-rest-provider="deepseek"]');
        const rows = provider.locator("[data-peak-window]");
        const mark = provider.locator("[data-rest-default]");
        const counts = async (count: number): Promise<void> => {
          await page.waitForFunction((wanted) => document.querySelectorAll('[data-rest-provider="deepseek"] [data-peak-window]').length === wanted, count, { timeout: 10_000 });
        };

        await rows.first().waitFor({ timeout: 30_000 });
        await counts(2);
        expect(await mark.innerText()).toBe(wording("own_agents.label.rest_default"));
        expect(await provider.locator("[data-rest-back]").count()).toBe(0);
        expect(await inWidth(provider)).toBe(true);

        // The first change starts from the default list.
        await press(rows.first().locator("[data-peak-delete]"));
        await press(provider.locator("[data-peak-delete-confirm]"));
        await counts(1);
        await mark.waitFor({ state: "detached", timeout: 10_000 });

        await press(rows.first().locator("[data-peak-edit]"));

        const form = page.locator("[data-peak-form]");
        const dialog = page.getByRole("dialog").filter({ has: form });

        await form.waitFor({ timeout: 10_000 });
        await dialog.getByLabel(wording("agents.label.peak_ends"), { exact: true }).fill("11:00");
        await press(dialog.getByRole("button", { name: wording("common.action.save"), exact: true }));
        await form.waitFor({ state: "detached", timeout: 10_000 });
        await provider.getByText("06:00~11:00").waitFor({ timeout: 10_000 });
        await counts(1);

        // An emptied list rests at no hour and is still the reader's own.
        await press(rows.first().locator("[data-peak-delete]"));
        await press(provider.locator("[data-peak-delete-confirm]"));
        await provider.locator("[data-peak-none]").waitFor({ timeout: 10_000 });
        expect(await inWidth(provider)).toBe(true);

        await press(provider.locator("[data-peak-add]"));
        await form.waitFor({ timeout: 10_000 });
        await press(dialog.getByRole("button", { name: wording("agents.label.peak_days"), exact: true }));
        await press(page.getByRole("option", { name: wording("usage.label.weekday_mon"), exact: true }));
        await page.keyboard.press("Escape");
        await dialog.getByLabel(wording("agents.label.peak_starts"), { exact: true }).fill("16:00");
        await dialog.getByLabel(wording("agents.label.peak_ends"), { exact: true }).fill("18:00");
        await press(dialog.getByRole("button", { name: wording("agents.label.peak_timezone"), exact: true }));
        await page.keyboard.type("UTC");
        await press(page.getByRole("option", { name: "UTC", exact: true }));
        await press(dialog.getByRole("button", { name: wording("common.action.add"), exact: true }));
        await form.waitFor({ state: "detached", timeout: 10_000 });
        await counts(1);

        await press(provider.locator("[data-rest-back]"));
        await counts(2);
        await mark.waitFor({ timeout: 10_000 });
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
