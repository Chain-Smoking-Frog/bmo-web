import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, BrowserContext, Page } from "playwright-core";

// An agent and a registered model are shown by their label, their key where they keep none, with the key beside a
// label in muted type, and the label is changed in their own box (docs/web.md, 「Agent management screen」, the
// roles' agents and the registered models). It drives the console tests/support/browser-console.ts stands up; the
// suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "agents-labels", password: "fixture-password-5126" };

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

async function open(width: number, height: number, phone: boolean): Promise<BrowserContext> {
  const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

  return context;
}

// One change sent through the console's own route, as the screen sends it.
async function patch(path: string, body: Record<string, unknown>): Promise<void> {
  const answer = await fetch(`${origin}${path}`, { method: "PATCH", headers: { "content-type": "application/json", cookie }, body: JSON.stringify(body) });

  expect(answer.ok).toBe(true);
}

async function tab(page: Page, key: "supervisors" | "models", first: string): Promise<void> {
  await page.goto(`${origin}/organization?company=platform&tab=${key}`, { waitUntil: "load" });
  await page.locator(first).first().waitFor({ timeout: 20_000 });
}

// Where a label and the key beside it stand, and the key's type: one line, the key muted at the table's size.
async function shownBeside(page: Page, key: string): Promise<{ sameLine: boolean; keySize: number; keyColour: string; labelColour: string }> {
  return await page.evaluate((key) => {
    const marked = [...document.querySelectorAll<HTMLElement>("[data-agent-key], [data-registration-key]")].find((one) => one.textContent?.trim() === key)!;
    const label = marked.previousElementSibling as HTMLElement;
    const [a, b] = [label.getBoundingClientRect(), marked.getBoundingClientRect()];

    return {
      sameLine: Math.abs(a.bottom - b.bottom) < 2,
      keySize: Number.parseFloat(getComputedStyle(marked).fontSize),
      keyColour: getComputedStyle(marked).color,
      labelColour: getComputedStyle(label).color
    };
  }, key);
}

describe.skipIf(!origin || !touchReady())("an agent's and a registration's label", () => {
  for (const [width, height, phone] of [[1280, 900, false], [360, 780, true]] as const) {
    test(`an agent stands by its label with its key beside it, and is renamed in its dialog, at ${width}px`, async () => {
      const context = await open(width, height, phone);
      const page = await context.newPage();

      try {
        await patch("/api/role-agents/worker-01", { label: "Agent A" });
        await tab(page, "supervisors", "[data-agent-key]");

        const table = page.locator("[data-role-agents-table]");

        expect(await table.locator("[data-agent-shown]", { hasText: "Agent A" }).count()).toBe(1);
        expect(await table.locator("[data-agent-key]").allInnerTexts()).toEqual(["worker-01"]);

        const beside = await shownBeside(page, "worker-01");

        expect(beside).toMatchObject({ sameLine: true, keySize: 14 });
        expect(beside.keyColour).not.toBe(beside.labelColour);

        const agentA = table.getByRole("button", { name: wording("agents.aria.settings_of", { name: "Agent A" }) });
        const dialog = page.getByRole("dialog");
        const field = dialog.locator("[data-agent-label]");
        const discard = page.getByRole("button", { name: wording("common.action.discard"), exact: true });

        // A label changed and changed back is no change, and the dialog closes asking nothing; a label changed asks
        // before it is thrown away, and Back on the question keeps it as written.
        await agentA.click();
        await field.waitFor();
        await field.fill("Agent Z");
        await field.fill("Agent A");
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "detached", timeout: 10_000 });
        expect(await discard.count()).toBe(0);

        await agentA.click();
        await field.fill("Agent Z");
        await page.keyboard.press("Escape");
        await discard.waitFor({ timeout: 10_000 });
        await page.keyboard.press("Escape");
        await discard.waitFor({ state: "detached", timeout: 10_000 });
        expect(await field.inputValue()).toBe("Agent Z");
        await field.fill("Agent A");
        expect(await dialog.getByRole("heading").first().innerText()).toBe("Agent A");
        expect(await dialog.innerText()).toContain("worker-01 · worker");
        expect(await field.inputValue()).toBe("Agent A");
        expect(await field.getAttribute("placeholder")).toBe("worker-01");

        // A label another agent is keyed as is refused under the field, the box kept as written.
        await field.fill("worker-02");
        await dialog.getByRole("button", { name: wording("common.action.save") }).click();
        await dialog.getByText(wording("agents.error.agent_label_taken")).waitFor({ timeout: 15_000 });
        expect(await field.inputValue()).toBe("worker-02");

        await field.fill("Agent B");
        await dialog.getByRole("button", { name: wording("common.action.save") }).click();
        await dialog.waitFor({ state: "detached", timeout: 15_000 });
        await table.locator("[data-agent-shown]", { hasText: "Agent B" }).waitFor({ timeout: 15_000 });
      } finally {
        await patch("/api/role-agents/worker-01", { label: null });
        await context.close();
      }
    }, 90_000);
  }

  test("a registration is renamed in its box, a label another registration is named refused under it", async () => {
    const context = await open(1280, 900, false);
    const page = await context.newPage();

    try {
      await tab(page, "models", "[data-registration='model-a']");
      expect(await page.locator("[data-registration-key]").count()).toBe(0);

      await page.locator("tr", { has: page.locator("[data-registration='model-a']") }).getByRole("button", { name: wording("common.aria.menu_of", { name: "model-a" }) }).click();
      await page.getByRole("menuitem", { name: wording("common.action.edit") }).click();

      const dialog = page.getByRole("dialog");
      const field = dialog.locator("[data-registration-label]");

      await field.waitFor();
      expect(await field.inputValue()).toBe("");
      expect(await field.getAttribute("placeholder")).toBe("model-a");

      await field.fill("model-b");
      await dialog.getByRole("button", { name: wording("common.action.save") }).click();
      await dialog.getByText(wording("agents.error.registration_label_refused")).waitFor({ timeout: 15_000 });

      await field.fill("Model A");
      await dialog.getByRole("button", { name: wording("common.action.save") }).click();
      await dialog.waitFor({ state: "detached", timeout: 15_000 });
      await page.locator("[data-registration-key]", { hasText: "model-a" }).waitFor({ timeout: 15_000 });

      const beside = await shownBeside(page, "model-a");

      expect(beside).toMatchObject({ sameLine: true, keySize: 14 });
      expect(await page.locator("[data-registration='model-a']").innerText()).toContain("Model A");
    } finally {
      await patch("/api/models/model-a", { model: "model-a-7b", label: "model-a" });
      await context.close();
    }
  }, 90_000);
});
