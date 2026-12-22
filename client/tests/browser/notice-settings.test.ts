import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { figureWords } from "../../apps/web/app/domain/figure-box";
import { NOTICE_SETTINGS, NOTICE_UNITS } from "../../apps/web/shared/notice-settings";
import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, Locator, Page } from "playwright-core";
import type { NoticeSettingField, NoticeSettingsView } from "../../apps/web/shared/notice-settings";

// The queue notices' spans and sizes on the platform's deploys and notices page (docs/web.md, 「System and
// organisation」): a row each with its unit, a box showing what the agency holds in force, saved as it is left, emptied
// to return to its default, the most waiting items standing empty with its no-limit placeholder at its default, and the
// agency's refusal said in the refused row alone while its box keeps what was written. The console, with the agency's
// stand-in, is the one given in BMO_CONSOLE_TEST_URL, which tests/support/browser-console.ts stands up; the
// stand-in's defaults and leasts are the agency's. The suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "notice-settings", password: "fixture-password-4519" };
const PHONE = { width: 360, height: 780 };
const TEST_MS = 120_000;

let browser: Browser | null = null;
let cookie = "";

async function held(): Promise<NoticeSettingsView> {
  return (await (await fetch(`${origin}/api/notice-settings`, { headers: { cookie } })).json()) as NoticeSettingsView;
}

// The harness stands across runs, so each run starts from the agency's defaults.
async function returnToDefaults(): Promise<void> {
  for (const { field } of NOTICE_SETTINGS) {
    const put = await fetch(`${origin}/api/notice-settings`, {
      method: "PUT",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ field, value: null })
    });

    expect(put.ok).toBe(true);
  }
}

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ACCOUNT) });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  if (cookie !== "") await returnToDefaults();
  await browser?.close();
}, BROWSER_HOOK_MS);

async function opened(tab: "operations" | "job-notices", viewport: { width: number; height: number }): Promise<Page> {
  await returnToDefaults();

  const context = await browser!.newContext({ viewport });
  const [name, value] = cookie.split("=") as [string, string];

  await context.addCookies([{ name, value, url: origin! }]);

  const page = await context.newPage();

  await page.goto(`${origin}/organization?company=platform&tab=${tab}`, { waitUntil: "load" });
  await boxOf(page, tab === "operations" ? "deployJournalLines" : "standingMostItems").waitFor({ timeout: 30_000 });

  return page;
}

function rowOf(page: Page, field: NoticeSettingField) {
  return page.locator(`[data-notice-settings] [data-notice-setting="${field}"]`);
}

function boxOf(page: Page, field: NoticeSettingField) {
  return rowOf(page, field).locator("input[data-notice-setting-box]");
}

// A row's box written over and left by Enter, the save it sends answered.
async function written(page: Page, field: NoticeSettingField, words: string): Promise<void> {
  const saved = page.waitForResponse((response) => response.url().endsWith("/api/notice-settings") && response.request().method() === "PUT");

  await boxOf(page, field).fill(words);
  await boxOf(page, field).press("Enter");
  await saved;
}

// What a box shows once the console has written the agency's answer back into it, which follows the response.
async function shows(box: Locator, words: string): Promise<void> {
  const handle = await box.elementHandle();

  await box.page().waitForFunction(([input, expected]) => (input as HTMLInputElement).value === expected, [handle, words] as const, { timeout: 10_000 });
}

describe.skipIf(!origin || !touchReady())("the queue notices' settings on the deploys and notices page", () => {
  test("show each row with its unit and figure in force, save one row alone, say its refusal there and return it to its default", async () => {
    const page = await opened("job-notices", { width: 1280, height: 900 });

    try {
      const defaults = await held();

      for (const setting of NOTICE_SETTINGS.filter((one) => one.part === "job")) {
        const row = rowOf(page, setting.field);

        await expect(row.getByText(wording(setting.label), { exact: true }).isVisible()).resolves.toBe(true);
        await expect(row.locator("[data-notice-setting-unit]").textContent()).resolves.toBe(wording(NOTICE_UNITS[setting.unit]));
        await shows(boxOf(page, setting.field), figureWords(defaults[setting.field]));
      }
      await expect(boxOf(page, "standingMostItems").getAttribute("placeholder")).resolves.toBe(wording("agents.label.notice_no_limit"));

      await written(page, "waitRaiseSeconds", "7200");
      expect(await held()).toEqual({ ...defaults, waitRaiseSeconds: 7200 });
      await shows(boxOf(page, "waitRaiseSeconds"), "7,200");

      // A figure below the setting's least is refused in its own row alone, the box keeping it.
      await written(page, "noticeOweGraceSeconds", "30");
      const refusals = page.locator("[data-notice-settings] [data-notice-setting-refusal]");

      await rowOf(page, "noticeOweGraceSeconds").locator("[data-notice-setting-refusal]").waitFor({ timeout: 10_000 });
      await expect(refusals.count()).resolves.toBe(1);
      await expect(refusals.textContent()).resolves.toBe(wording("agents.error.notice_setting_refused"));
      await shows(boxOf(page, "noticeOweGraceSeconds"), "30");

      await written(page, "standingMostItems", "8");
      await written(page, "standingMostItems", "");
      await written(page, "waitRaiseSeconds", "");
      expect(await held()).toEqual(defaults);
      await shows(boxOf(page, "standingMostItems"), "");
      await shows(boxOf(page, "waitRaiseSeconds"), figureWords(defaults.waitRaiseSeconds));
    } finally {
      await page.context().close();
    }
  }, TEST_MS);

  test("keep the rows and their boxes within the screen's width on a phone", async () => {
    const page = await opened("operations", PHONE);

    try {
      for (const target of [page.locator("[data-notice-settings]"), boxOf(page, "deployJournalLines")]) {
        await target.scrollIntoViewIfNeeded();

        const box = await target.boundingBox();

        expect(box).not.toBeNull();
        expect(box!.x).toBeGreaterThanOrEqual(0);
        expect(box!.x + box!.width).toBeLessThanOrEqual(PHONE.width);
      }
    } finally {
      await page.context().close();
    }
  }, TEST_MS);
});
