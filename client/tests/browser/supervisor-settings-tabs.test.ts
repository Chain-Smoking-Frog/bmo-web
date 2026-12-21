import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, Page } from "playwright-core";

// A supervisor's settings stand in tabs as an agent's do (docs/web.md, 「Agent management screen」, the agents tab): the
// tab row heads the dialog's body, it names its own settings and its system prompt, and a change written in
// one tab is still there after another was shown; a supervisor with no system prompt tab has no tab row. A desktop's
// width and a phone's. It drives the console
// tests/support/browser-console.ts stands up; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "supervisor-tabs", password: "fixture-password-3378" };
const SCREENS = [
  { width: 1280, height: 800, phone: false },
  { width: 360, height: 780, phone: true }
] as const;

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

// Opens Agent A's settings from its row's button, on a screen of that size, once `prepare` has set the page up.
async function openSettings(screen: (typeof SCREENS)[number], prepare: (page: Page) => Promise<unknown> = async () => {}) {
  const context = await browser!.newContext({ viewport: { width: screen.width, height: screen.height }, isMobile: screen.phone, hasTouch: screen.phone, reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

  const page = await context.newPage();

  await prepare(page);
  await page.goto(`${origin}/organization?company=me&tab=agents`, { waitUntil: "load" });

  const settings = page.getByRole("button", { name: wording("agents.aria.settings_of", { name: "Agent A" }), exact: true });

  await settings.waitFor({ timeout: 20_000 });
  await settings.click();

  return { context, dialog: page.getByRole("dialog") };
}

describe.skipIf(!origin || !touchReady())("a supervisor's settings", () => {
  for (const screen of SCREENS) {
    test(`stand in tabs, and keep a change across them, at ${screen.width}px`, async () => {
      const { context, dialog } = await openSettings(screen);

      try {
        const tabs = dialog.locator("[data-supervisor-tabs]");

        await tabs.waitFor({ timeout: 10_000 });
        expect(await tabs.getByRole("tab").allInnerTexts()).toEqual([
          wording("agents.label.agent_tab_general"),
          wording("agents.label.agent_prompt")
        ]);

        // The tab row is the first thing under the dialog's head, so nothing stands between them.
        const head = (await dialog.locator("[data-slot=header]").boundingBox())!;
        const row = (await dialog.locator("[data-supervisor-tabs]").boundingBox())!;

        expect(Math.abs(row.y - (head.y + head.height))).toBeLessThanOrEqual(2);

        const label = dialog.getByRole("textbox").first();
        const written = `Agent A ${screen.width}`;

        await label.fill(written);
        await tabs.getByRole("tab", { name: wording("agents.label.agent_prompt") }).click();
        await tabs.getByRole("tab", { name: wording("agents.label.agent_tab_general") }).click();
        expect(await label.inputValue()).toBe(written);
      } finally {
        await context.close();
      }
    }, 90_000);

    test(`show no tab row where the general tab is the only one, at ${screen.width}px`, async () => {
      const { context, dialog } = await openSettings(screen, (page) =>
        page.route("**/api/supervisors/agent-a", async (route) => {
          const response = await route.fetch();

          await route.fulfill({ response, json: { ...(await response.json()), promptShape: "none" } });
        }));

      try {
        const general = dialog.locator("[data-supervisor-tab=general]");

        await general.getByRole("textbox").first().waitFor({ timeout: 10_000 });
        expect(await dialog.locator("[data-supervisor-tabs]").count()).toBe(0);

        const head = (await dialog.locator("[data-slot=header]").boundingBox())!;
        const first = (await general.boundingBox())!;

        expect(first.y - (head.y + head.height)).toBeGreaterThanOrEqual(8);
      } finally {
        await context.close();
      }
    }, 90_000);

    test(`set the live talk's switch, model and recent messages with the one save, at ${screen.width}px`, async () => {
      const held = {
        name: "agent-a", sessions: 0, generation: {}, generationSettings: [], referenceOn: true, persona: null, personaFile: "",
        system: { text: "", characters: 0, hash: "0".repeat(64) }, liveOn: false, liveModel: null as string | null, liveRecentOn: false,
        members: [{ name: "model-b", label: "Model B" }],
        registrations: [{ name: "model-a", label: "Model A with a name long enough to outgrow a phone's row of settings" }]
      };
      const sent: unknown[] = [];
      const { context, dialog } = await openSettings(screen, (page) =>
        page.route("**/api/supervisors/agent-a/settings", async (route) => {
          if (route.request().method() === "PATCH") {
            sent.push(route.request().postDataJSON());
            Object.assign(held, route.request().postDataJSON());
          }

          await route.fulfill({ json: held });
        }));

      try {
        const block = dialog.locator("[data-live-fields]");
        const recent = block.getByRole("switch", { name: wording("agents.label.live_recent") });
        const model = block.getByRole("button", { name: wording("agents.label.live_model") });

        await model.waitFor({ timeout: 10_000 });
        // With the talk off there is no model to choose and nothing to send messages with.
        expect(await model.isDisabled()).toBe(true);
        expect(await recent.isDisabled()).toBe(true);
        await block.getByRole("switch", { name: wording("agents.label.live_on") }).click();
        // A supervisor answering alone sends no messages beside what was said.
        expect(await model.innerText()).toContain(wording("agents.label.live_model_alone"));
        expect(await recent.isDisabled()).toBe(true);
        await model.click();
        await dialog.page().getByText(wording("agents.label.live_members"), { exact: true }).waitFor();
        await dialog.page().getByText(wording("agents.label.live_local"), { exact: true }).waitFor();
        await dialog.page().getByRole("option", { name: held.registrations[0]!.label }).click();
        await recent.click();

        // The block stays inside the dialog, however long the chosen model's name.
        const box = (await block.boundingBox())!;
        const around = (await dialog.boundingBox())!;

        expect(box.x).toBeGreaterThanOrEqual(around.x);
        expect(box.x + box.width).toBeLessThanOrEqual(around.x + around.width);
        expect(await block.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);

        await dialog.getByRole("button", { name: wording("common.action.save"), exact: true }).click();
        await dialog.waitFor({ state: "hidden", timeout: 10_000 });
        expect(sent).toEqual([{ liveOn: true, liveModel: "model-a", liveRecentOn: true }]);
      } finally {
        await context.close();
      }
    }, 90_000);
  }
});
