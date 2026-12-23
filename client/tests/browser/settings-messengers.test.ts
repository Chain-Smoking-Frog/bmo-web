import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, Page } from "playwright-core";

// The settings' messengers section (docs/web.md, 「Settings」, the messengers section): a row's dialog sets the reader's
// own sign-in on a chat service and takes it away again, and a credential the reader supplies is asked masked and never
// read back. It drives the console tests/support/browser-console.ts stands up; the suite stands up no console, so there
// it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
// An account with a user of the account service, whose messenger accounts are its own.
const ACCOUNT = { name: "pictures", password: "fixture-password-2262" };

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

describe.skipIf(!origin || !touchReady())("the settings' messengers section", () => {
  // A page of the settings at the messengers section, signed in.
  async function opened() {
    const context = await browser!.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block", reducedMotion: "reduce" });
    const at = cookie.indexOf("=");

    await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

    const page = await context.newPage();

    await page.goto(`${origin}/siren?settings=messengers`, { waitUntil: "load" });

    return { context, page };
  }

  // The row's dialog opened, and the way of the account chosen in it by its place in the list.
  async function editing(page: Page, service: string, way: number) {
    const row = page.locator(`[data-messenger='${service}']`);

    await row.locator("[data-messenger-edit]").waitFor({ timeout: 30_000 });
    await row.locator("[data-messenger-edit]").click();

    const form = page.locator("[data-messenger-form]");

    await form.waitFor({ timeout: 15_000 });
    await form.locator("[data-messenger-mode]").click();
    await page.getByRole("option").nth(way).click();

    return { row, form };
  }

  test("sets one's own sign-in on a chat service, reads it back and takes it away", async () => {
    const { context, page } = await opened();

    try {
      const { row, form } = await editing(page, "chat-a", 1);

      await form.locator("[data-messenger-handle]").fill("tester");
      await page.locator("[data-messenger-save]").click();
      await form.waitFor({ state: "detached", timeout: 15_000 });
      await row.getByText("tester").waitFor({ timeout: 15_000 });

      // Read back on a fresh open, as it stands on the account service.
      await page.goto(`${origin}/siren?settings=messengers`, { waitUntil: "load" });
      await row.getByText("tester").waitFor({ timeout: 30_000 });

      const again = await editing(page, "chat-a", 0);

      await page.locator("[data-messenger-save]").click();
      await again.form.waitFor({ state: "detached", timeout: 15_000 });
      await row.getByText(wording("messengers.label.mode_none"), { exact: true }).waitFor({ timeout: 15_000 });
    } finally {
      await context.close();
    }
  }, 120_000);

  test("asks a service's own credential as a secret and never reads it back", async () => {
    const { context, page } = await opened();

    try {
      const { form } = await editing(page, "chat-b", 1);
      const field = form.locator("[data-messenger-sign-in='token']");

      await field.waitFor({ timeout: 15_000 });
      expect(await field.getAttribute("type")).toBe("password");

      // One field typed alone is kept, since a service may ask a value later.
      await field.fill("tester-token");
      await page.locator("[data-messenger-save]").click();
      await form.waitFor({ state: "detached", timeout: 15_000 });

      // Opened again on a fresh page, the value is not read back.
      await page.goto(`${origin}/siren?settings=messengers`, { waitUntil: "load" });

      const again = await editing(page, "chat-b", 1);
      const held = again.form.locator("[data-messenger-sign-in='token']");

      await held.waitFor({ timeout: 15_000 });
      expect(await held.inputValue()).toBe("");

      // Then the account is taken away, and the secret stays the reader's own.
      await page.getByRole("button", { name: wording("common.action.cancel"), exact: true }).first().click();
      await again.form.waitFor({ state: "detached", timeout: 10_000 });

      const away = await editing(page, "chat-b", 0);

      await page.locator("[data-messenger-save]").click();
      await away.form.waitFor({ state: "detached", timeout: 15_000 });
    } finally {
      await context.close();
    }
  }, 120_000);
});
