import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, Page } from "playwright-core";

// A custom provider on the platform's providers tab (docs/web.md, 「System and organisation」, the providers tab): added from
// the tab row's add in one form, standing after the built-in providers with its badge, its address and its most and
// the models it lists, its most changed alone, a refused address said under the addresses with the form kept open,
// its addresses standing on the registered model it lists, and removed after asking. A built-in provider keeps no
// menu. Read at a desk's width and on a phone.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "custom-providers", password: "fixture-password-4303" };
const TAB = "/organization?company=platform&tab=providers";
// The providers share the supply page with the other supply sections, so their add stands at their own section's
// head (docs/web.md, 「System and organisation」).
const PROVIDER_ADD = '[data-organization-head] [data-tab-add]';
const ADDRESS = "https://engine.example/v1/chat/completions";
const ADDRESS_LABELS = ["agents.label.address_node", "agents.label.address_url", "agents.label.address_most_runs"] as const;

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

  return await context.newPage();
}

async function open(page: Page, path: string, ready: string): Promise<void> {
  await page.goto(`${origin}${path}`, { waitUntil: "load" });
  await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false, null, { timeout: 30_000 });
  await page.locator(ready).first().waitFor({ timeout: 30_000 });
}

function text(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

// Whether every box of the open dialog stands inside it, so nothing of the form is cut at the width read.
async function boxesInside(page: Page): Promise<boolean> {
  return await page.getByRole("dialog").evaluate((dialog) => {
    const frame = dialog.getBoundingClientRect();

    return [...dialog.querySelectorAll("input, button")].every((one) => {
      const box = one.getBoundingClientRect();

      return box.width === 0 || (box.left >= frame.left - 0.5 && box.right <= frame.right + 0.5);
    });
  });
}

describe.skipIf(!origin)("a custom provider", () => {
  test("is added, changed, laid on its model and removed from the providers tab", async () => {
    const page = await pageAt(1280, 800);

    try {
      await open(page, TAB, '[data-provider="deepseek"]');
      // A built-in provider's row holds its settings button and no menu.
      const builtIn = page.locator('tr:has([data-provider="deepseek"])');

      await expect(builtIn.getByRole("button", { name: wording("common.aria.menu_of", { name: "DeepSeek" }) }).count()).resolves.toBe(0);
      await expect(builtIn.locator("[data-row-settings]").count()).resolves.toBe(1);

      const add = page.locator(PROVIDER_ADD);

      expect(await add.getAttribute("aria-label")).toBe(wording("agents.title.provider_add"));
      await add.click();

      const dialog = page.getByRole("dialog");

      await dialog.getByRole("textbox", { name: wording("common.label.name"), exact: true }).fill("engine-b");
      await dialog.getByRole("textbox", { name: wording("agents.label.display_name") }).fill("Engine B");
      await dialog.getByRole("tab", { name: wording("common.label.tab_addresses"), exact: true }).click();
      // The address row names each of its fields over it, so a filled field still says what it is.
      for (const key of ADDRESS_LABELS) await expect(dialog.getByText(wording(key), { exact: true }).isVisible()).resolves.toBe(true);

      await dialog.getByLabel(wording("agents.label.provider_node", { number: 1 })).fill("lab");
      await dialog.getByLabel(wording("agents.label.provider_url", { number: 1 }), { exact: true }).fill(ADDRESS);
      await dialog.getByLabel(wording("agents.label.most_runs_of", { number: 1 })).fill("3");
      // A second address row is added and taken away again; the one left cannot be.
      await dialog.getByRole("button", { name: wording("agents.action.provider_address_add") }).click();
      await expect(dialog.locator("[data-provider-address]").count()).resolves.toBe(2);
      await dialog.getByRole("button", { name: wording("agents.action.provider_address_remove", { number: 2 }) }).click();
      await expect(dialog.getByRole("button", { name: wording("agents.action.provider_address_remove", { number: 1 }) }).isDisabled()).resolves.toBe(true);
      // The models offered are the registrations naming no card service.
      await dialog.getByRole("button", { name: wording("agents.label.provider_models"), exact: true }).click();
      await expect(page.getByRole("option").allInnerTexts()).resolves.toEqual(["model-a"]);
      await page.getByRole("option", { name: "model-a" }).click();
      await page.keyboard.press("Escape");
      await dialog.getByRole("button", { name: wording("common.action.add"), exact: true }).click();

      const row = page.locator('tr:has([data-provider="engine-b"])');

      await row.waitFor({ timeout: 10_000 });
      expect(text(await row.locator('[data-provider="engine-b"]').innerText())).toContain(`Engine B ${wording("agents.status.provider_custom")}`);
      expect(text(await row.locator("[data-provider-models]").innerText())).toBe(wording("agents.status.provider_models", { models: "Model model-a" }));
      // It stands after every built-in provider.
      expect(await page.locator("[data-provider]").evaluateAll((rows) => rows.map((one) => one.getAttribute("data-provider")))).toEqual(["claude-code", "deepseek", "registered", "engine-b"]);

      // Its settings, opened from its row's settings button, hold its addresses and the way to its form.
      const settings = page.locator('[data-provider-settings="engine-b"]');

      await row.locator("[data-row-settings]").click();
      await settings.waitFor({ timeout: 10_000 });
      const pair = settings.locator("[data-provider-address]");

      await expect(pair.locator("dt").allInnerTexts()).resolves.toEqual(ADDRESS_LABELS.map((key) => wording(key)));
      await expect(pair.locator("dd").allInnerTexts()).resolves.toEqual(["lab", ADDRESS, "3"]);

      // The most emptied alone is no limit.
      await settings.locator("[data-provider-edit]").click();
      await dialog.getByRole("tab", { name: wording("common.label.tab_addresses"), exact: true }).click();
      await dialog.getByLabel(wording("agents.label.most_runs_of", { number: 1 })).fill("");
      await dialog.getByRole("button", { name: wording("common.action.save") }).click();
      await dialog.waitFor({ state: "detached", timeout: 10_000 });
      await row.locator("[data-row-settings]").click();
      await settings.locator("[data-provider-address]").getByText(wording("agents.status.most_runs_limitless")).waitFor({ timeout: 10_000 });
      await page.keyboard.press("Escape");
      await settings.waitFor({ state: "detached", timeout: 10_000 });

      // An address the agency refuses is said under the addresses, the form kept open.
      await add.click();
      await dialog.getByRole("textbox", { name: wording("common.label.name"), exact: true }).fill("engine-c");
      await dialog.getByRole("tab", { name: wording("common.label.tab_addresses"), exact: true }).click();
      await dialog.getByLabel(wording("agents.label.provider_node", { number: 1 })).fill("lab");
      await dialog.getByLabel(wording("agents.label.provider_url", { number: 1 }), { exact: true }).fill("https://engine.example/v1");
      await dialog.getByRole("button", { name: wording("common.action.add"), exact: true }).click();
      await dialog.getByText(wording("agents.error.provider_addresses_refused")).waitFor({ timeout: 10_000 });
      await expect(page.locator('[data-provider="engine-c"]').count()).resolves.toBe(0);

      // The registered model it lists stands its address under the joined node label.
      await open(page, "/organization?company=platform&tab=models", '[data-registration="model-a"]');
      const cell = page.locator('[data-registration="model-a"]').locator("xpath=ancestor::tr").locator("[data-registration-addresses]");

      expect(text(await cell.innerText())).toBe(`engine-b-lab ${wording("agents.status.most_runs_none")}`);

      // A removal is asked first.
      await open(page, TAB, '[data-provider="engine-b"]');
      await page.locator('tr:has([data-provider="engine-b"])').getByRole("button", { name: wording("common.aria.menu_of", { name: "Engine B" }) }).click();
      await page.getByRole("menuitem", { name: wording("common.action.delete") }).click();
      await page.getByRole("alertdialog").or(page.getByRole("dialog")).getByRole("button", { name: wording("common.action.delete") }).click();
      await page.locator('[data-provider="engine-b"]').waitFor({ state: "detached", timeout: 10_000 });
    } finally {
      await page.context().close();
    }
  }, 120_000);

  test("is added with a newly typed key kept in the secret vault and named on the provider", async () => {
    const page = await pageAt(1280, 800);
    const secrets: Record<string, unknown>[] = [];
    const providers: Record<string, unknown>[] = [];

    page.on("request", (request) => {
      if (request.method() !== "POST") return;

      const body = request.postDataJSON() as Record<string, unknown>;

      if (request.url().endsWith("/api/secrets")) secrets.push(body);
      if (request.url().endsWith("/api/providers")) providers.push(body);
    });

    try {
      await open(page, TAB, '[data-provider="deepseek"]');

      const dialog = page.getByRole("dialog");
      const fillIn = async (name: string, url: string): Promise<void> => {
        await dialog.getByRole("tab", { name: wording("common.label.tab_basic"), exact: true }).click();
        await dialog.getByRole("textbox", { name: wording("common.label.name"), exact: true }).fill(name);
        await dialog.getByRole("tab", { name: wording("common.label.tab_addresses"), exact: true }).click();
        await dialog.getByLabel(wording("agents.label.provider_node", { number: 1 })).fill("lab");
        await dialog.getByLabel(wording("agents.label.provider_url", { number: 1 }), { exact: true }).fill(url);
      };
      const typeKey = async (value: string): Promise<void> => {
        await dialog.getByRole("tab", { name: wording("common.label.tab_basic"), exact: true }).click();
        await dialog.getByRole("button", { name: wording("agents.label.provider_key"), exact: true }).click();
        await page.getByRole("option", { name: wording("agents.label.provider_key_new") }).click();
        await dialog.locator("[data-provider-key-new]").fill(value);
      };
      const add = dialog.getByRole("button", { name: wording("common.action.add"), exact: true });

      // The key goes into the vault first without replacing; the address the agency refuses keeps the form open with
      // the key still typed, and the save after it replaces the key it kept itself and names its file.
      await page.locator(PROVIDER_ADD).click();
      await fillIn("engine-k", "https://engine.example/v1");
      await typeKey("sk-first-value");
      await add.click();
      await dialog.getByText(wording("agents.error.provider_addresses_refused")).waitFor({ timeout: 10_000 });
      expect(secrets).toEqual([{ name: "engine-k.key", value: "sk-first-value", replace: false }]);
      expect(providers).toEqual([expect.objectContaining({ name: "engine-k", keyFile: "engine-k.key" })]);
      expect(await dialog.locator("[data-provider-key-new]").inputValue()).toBe("sk-first-value");

      await dialog.getByLabel(wording("agents.label.provider_url", { number: 1 }), { exact: true }).fill(ADDRESS);
      await add.click();
      await dialog.waitFor({ state: "detached", timeout: 10_000 });
      expect(secrets[1]).toEqual({ name: "engine-k.key", value: "sk-first-value", replace: true });
      expect(JSON.stringify(providers)).not.toContain("sk-first-value");

      const row = page.locator('tr:has([data-provider="engine-k"])');

      await row.locator('[data-provider-key-status="held"]').waitFor({ timeout: 10_000 });

      // A name the vault already holds is refused under the key's box, nothing of the provider sent.
      await page.locator('tr:has([data-provider="engine-k"])').getByRole("button", { name: wording("common.aria.menu_of", { name: "engine-k" }) }).click();
      await page.getByRole("menuitem", { name: wording("common.action.delete") }).click();
      await page.getByRole("alertdialog").or(page.getByRole("dialog")).getByRole("button", { name: wording("common.action.delete") }).click();
      await page.locator('[data-provider="engine-k"]').waitFor({ state: "detached", timeout: 10_000 });

      const sentBefore = providers.length;

      await page.locator(PROVIDER_ADD).click();
      await fillIn("engine-k", ADDRESS);
      await typeKey("sk-second-value");
      await add.click();
      await dialog.getByText(wording("agents.error.provider_key_exists", { name: "engine-k.key" })).waitFor({ timeout: 10_000 });
      expect(secrets[2]).toEqual({ name: "engine-k.key", value: "sk-second-value", replace: false });
      expect(providers.length).toBe(sentBefore);
      await expect(page.locator('[data-provider="engine-k"]').count()).resolves.toBe(0);
    } finally {
      await page.context().close();
    }
  }, 120_000);

  test("opens its form whole on a phone", async () => {
    const page = await pageAt(360, 740);

    try {
      await open(page, TAB, '[data-provider="deepseek"]');
      await page.locator(PROVIDER_ADD).click();

      const dialog = page.getByRole("dialog");

      await dialog.getByRole("tab", { name: wording("common.label.tab_addresses"), exact: true }).click();
      await dialog.getByLabel(wording("agents.label.most_runs_of", { number: 1 })).waitFor();
      // Where the row wraps, a later row names its fields too.
      await dialog.getByRole("button", { name: wording("agents.action.provider_address_add") }).click();

      const second = dialog.locator("[data-provider-address]").nth(1);

      for (const key of ADDRESS_LABELS) {
        const box = await second.getByText(wording(key), { exact: true }).boundingBox();

        expect(box !== null && box.width > 8 && box.height > 8).toBe(true);
      }

      expect(await boxesInside(page)).toBe(true);
    } finally {
      await page.context().close();
    }
  }, 60_000);
});
