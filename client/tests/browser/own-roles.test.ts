import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, Locator, Page } from "playwright-core";

// The reader's own roles on the roles tab at their own node (docs/web.md, 「Settings」, the own-roles section), worked
// by hand at a desk's width and a phone's: a supplied role written over, switched off and put back, the role their
// jobs run on left on, and a role of their own added and deleted. It drives the console
// tests/support/browser-console.ts stands up; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
// An administrator, and a member who administers nothing.
const ACCOUNTS = [
  { name: "own-agents", password: "fixture-password-4114" },
  { name: "own-repositories", password: "fixture-password-4139" }
];
const TEST_MS = 120_000;

let browser: Browser | null = null;
const cookies = new Map<string, string>();

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  for (const account of ACCOUNTS) {
    const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(account) });

    expect(login.ok).toBe(true);
    cookies.set(account.name, login.headers.get("set-cookie")!.split(";")[0]!);
  }
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

// Pressed as a hand presses it: in view, inside the screen's width, nothing standing over its centre.
async function press(page: Page, control: Locator, phone: boolean): Promise<void> {
  // A closing sheet takes the presses until it has gone.
  await page.waitForFunction(() => !document.documentElement.hasAttribute("data-sheet-closing"), null, { timeout: 5_000 });
  await control.scrollIntoViewIfNeeded();

  const box = (await control.boundingBox())!;

  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);

  const covered = await control.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const top = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);

    return top === null || element === top || element.contains(top) ? null : top.outerHTML.slice(0, 200);
  });

  expect(covered).toBeNull();
  if (phone) await control.tap();
  else await control.click();
}

const sideways = (page: Page): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

describe.skipIf(!origin || !touchReady())("the reader's own roles", () => {
  for (const [account, viewport] of ACCOUNTS.flatMap((one) => [{ width: 1280, height: 900 }, { width: 360, height: 780 }].map((size) => [one.name, size] as const))) {
    const phone = viewport.width < 600;

    test(`a supplied role is written over, switched off and put back, and an own role added and deleted, by ${account} ${viewport.width}px wide`, async () => {
      const context = await browser!.newContext({ viewport, hasTouch: phone, isMobile: phone, locale: "ko-KR", serviceWorkers: "block", reducedMotion: "reduce" });
      const cookie = cookies.get(account)!;
      const at = cookie.indexOf("=");

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/organization?company=me&tab=supplied-roles`, { waitUntil: "load" });

        const seeker = page.locator(':is(tr, li):has([data-own-supplied-role="seeker"])');
        const dialog = page.getByRole("dialog").filter({ has: page.locator("[data-own-role-save]") });

        await seeker.waitFor({ timeout: 30_000 });
        expect(await page.locator(':is(tr, li):has([data-own-supplied-role="worker"]) [data-own-role-off]').isDisabled()).toBe(true);
        expect(await sideways(page)).toBe(0);

        // Written over: only the prompt is taken as the reader's own, and the row says so.
        await press(page, seeker.locator("[data-row-settings]"), phone);
        const prompt = dialog.locator('[data-own-role-field="prompt"]');
        const promptTab = dialog.getByRole("tab", { name: wording("common.label.tab_prompt"), exact: true });

        await press(page, promptTab, phone);
        expect(await prompt.locator("textarea").isDisabled()).toBe(true);
        // Untouched, it offers no save and closes without asking.
        expect(await dialog.locator("[data-own-role-save]").isDisabled()).toBe(true);
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "detached" });
        await press(page, seeker.locator("[data-row-settings]"), phone);
        await press(page, promptTab, phone);
        await press(page, prompt.getByRole("switch"), phone);
        await prompt.locator("textarea").fill("Search the notes first.");
        // Changed, closing it asks first, and staying keeps what was written.
        const discard = page.getByRole("button", { name: wording("common.action.discard"), exact: true });

        await page.keyboard.press("Escape");
        await discard.waitFor({ timeout: 10_000 });
        await page.keyboard.press("Escape");
        await discard.waitFor({ state: "detached", timeout: 10_000 });
        expect(await prompt.locator("textarea").inputValue()).toBe("Search the notes first.");
        await press(page, dialog.locator("[data-own-role-save]"), phone);
        await dialog.waitFor({ state: "detached" });
        await seeker.getByText(wording("own_roles.label.overwritten", { fields: wording("agents.label.role_prompt") })).waitFor();

        // Switched off, then put back as supplied after the question.
        const off = seeker.locator("[data-own-role-off]");

        await press(page, off, phone);
        await page.waitForFunction(() => document.querySelector(':is(tr, li):has([data-own-supplied-role="seeker"]) [data-own-role-off]')?.getAttribute("aria-checked") === "false");
        await press(page, seeker.locator("[data-own-role-back]"), phone);
        await press(page, page.getByRole("dialog").getByRole("button", { name: wording("own_roles.action.back"), exact: true }), phone);
        await page.waitForFunction(() => document.querySelector<HTMLButtonElement>(':is(tr, li):has([data-own-supplied-role="seeker"]) [data-own-role-back]')?.disabled === true);
        await page.waitForFunction(() => document.querySelector(':is(tr, li):has([data-own-supplied-role="seeker"]) [data-own-role-off]')?.getAttribute("aria-checked") === "true");

        // A role of their own, added from the tab row and deleted after the question.
        await page.goto(`${origin}/organization?company=me&tab=own-roles`, { waitUntil: "load" });
        const name = `notes-${viewport.width}`;
        const made = page.locator(`:is(tr, li):has([data-own-made-role^="${name}-u"])`);

        await press(page, page.locator("[data-tab-add]"), phone);
        await dialog.locator("[data-own-role-name]").fill(name);
        await press(page, dialog.locator("[data-own-role-save]"), phone);
        await made.waitFor();
        expect(await sideways(page)).toBe(0);
        await press(page, made.locator("[data-own-role-remove]"), phone);
        await press(page, page.getByRole("dialog").getByRole("button", { name: wording("common.action.delete"), exact: true }), phone);
        await made.waitFor({ state: "detached" });
      } finally {
        await context.close();
      }
    }, TEST_MS);
  }
});
