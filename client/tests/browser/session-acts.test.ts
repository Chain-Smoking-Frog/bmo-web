import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, BrowserContext, Page } from "playwright-core";

// A supervisor's session handed over and reset from the room's menu (docs/web.md, 「A supervisor's session handed over
// or reset」), in the record room the harness's receiver stands: the room's record stays as it was; and any other room
// offers the clearing of its record alone, asked first. It drives the console tests/support/browser-console.ts stands up,
// whose receiver and agency stand-ins answer the handover and the reset only where they carry what the console owes
// them; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "session-acts", password: "fixture-password-4115" };
const RECORD_CHAT = -9_000_000_000_099;
// A room that is no supervisor's default room, which the reader governs.
const OTHER_CHAT = 46;

let browser: Browser | null = null;
let cookie = "";

async function signIn(account: { name: string; password: string }): Promise<string> {
  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(account) });

  expect(login.ok).toBe(true);

  return login.headers.get("set-cookie")!.split(";")[0]!;
}

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  cookie = await signIn(ACCOUNT);
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

// The room's messages as the console's server answers them, by their ids and words.
async function messages(page: Page): Promise<string> {
  const answer = await page.request.get(`${origin}/api/rooms/${RECORD_CHAT}/messages?limit=50`);

  expect(answer.ok()).toBe(true);

  return await answer.text();
}

async function signedIn(): Promise<BrowserContext> {
  const context = await browser!.newContext({ viewport: { width: 1280, height: 900 }, locale: "ko-KR", serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

  return context;
}

describe.skipIf(!origin || !touchReady())("a supervisor's session from the room's menu", () => {
  test("is handed over with a reason and reset, the room's record staying", async () => {
    const context = await signedIn();

    try {
      const page = await context.newPage();

      await page.goto(`${origin}/rooms/${RECORD_CHAT}`, { waitUntil: "load" });
      await page.locator("[data-message]").first().waitFor({ timeout: 30_000 });

      const before = await messages(page);
      const menu = page.locator("[data-room-menu]").first();
      const confirm = page.locator("[data-agent-session-confirm]");

      await menu.click();
      await page.getByRole("menuitem", { name: wording("agent_session.action.handoff") }).click();

      const dialog = page.locator("[data-agent-session-dialog][data-kind='handoff']");

      await dialog.waitFor({ timeout: 10_000 });
      expect(await confirm.isDisabled()).toBe(true);
      await dialog.locator("[data-agent-session-reason]").fill("a clean start");
      await confirm.click();
      await dialog.waitFor({ state: "detached", timeout: 10_000 });
      await page.getByText(wording("agent_session.message.handoff_asked"), { exact: true }).first().waitFor({ timeout: 10_000 });

      await menu.click();
      await page.getByRole("menuitem", { name: wording("agent_session.action.reset") }).click();

      const reset = page.locator("[data-agent-session-dialog][data-kind='reset']");

      await reset.waitFor({ timeout: 10_000 });
      await confirm.click();
      await reset.waitFor({ state: "detached", timeout: 10_000 });
      await page.getByText(wording("agent_session.message.reset_asked"), { exact: true }).first().waitFor({ timeout: 10_000 });

      expect(await messages(page)).toBe(before);
    } finally {
      await context.close();
    }
  }, 90_000);

  test("is offered in a default room alone, and any other room's record is cleared once asked", async () => {
    const context = await signedIn();

    try {
      const page = await context.newPage();
      const names = async (): Promise<string[]> => (await page.getByRole("menuitem").allTextContents()).map((text) => text.trim());
      const menu = page.locator("[data-room-menu]").first();

      await page.goto(`${origin}/rooms/${RECORD_CHAT}`, { waitUntil: "load" });
      await page.locator("[data-message]").first().waitFor({ timeout: 30_000 });
      await menu.click();
      await page.getByRole("menuitem", { name: wording("agent_session.action.handoff") }).waitFor({ timeout: 10_000 });
      expect(await names()).not.toContain(wording("room.action.clear_record"));

      await page.goto(`${origin}/rooms/${OTHER_CHAT}`, { waitUntil: "load" });
      await page.locator("[data-message]").first().waitFor({ timeout: 30_000 });
      await menu.click();

      const clear = page.getByRole("menuitem", { name: wording("room.action.clear_record") });

      await clear.waitFor({ timeout: 10_000 });
      expect(await names()).not.toContain(wording("agent_session.action.handoff"));
      expect(await names()).not.toContain(wording("agent_session.action.reset"));
      await clear.click();
      await page.getByRole("dialog").getByRole("button", { name: wording("room.action.clear_record") }).click();
      await page.getByText(wording("room.message.cleared"), { exact: true }).first().waitFor({ timeout: 10_000 });
    } finally {
      await context.close();
    }
  }, 90_000);
});
