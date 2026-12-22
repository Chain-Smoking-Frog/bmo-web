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
      // A prompt far longer than the screen, so the hidden tab is the tall one.
      const text = Array.from({ length: 200 }, (_, at) => `line ${at}`).join("\n");
      const { context, dialog } = await openSettings(screen, (page) =>
        page.route("**/api/chat-documents", async (route) =>
          await route.fulfill({ json: { items: [{ name: "opening", kind: "chat", source: "file", version: null, text }], more: false } })));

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

        // The dialog is as tall as its tallest tab, so its foot stands where it did from tab to tab.
        const foot = () => dialog.locator("[data-slot=footer]").boundingBox();
        const stood = await foot();

        await tabs.getByRole("tab", { name: wording("agents.label.agent_prompt") }).click();
        await dialog.locator("[data-chat-document]").waitFor({ timeout: 10_000 });
        expect(await foot()).toEqual(stood);
        await tabs.getByRole("tab", { name: wording("agents.label.agent_tab_general") }).click();
        expect(await foot()).toEqual(stood);

        // Scrolled to its end, the shorter tab still fills the dialog's body: the hidden one adds no long blank.
        await dialog.locator("[data-slot=body]").evaluate((body) => body.scrollTo(0, body.scrollHeight));

        const bottom = async (of: string) => {
          const box = (await dialog.locator(of).boundingBox())!;

          return box.y + box.height;
        };

        expect((await bottom("[data-slot=body]")) - (await bottom("[data-supervisor-tab=general]"))).toBeLessThanOrEqual(96);
        expect(await label.inputValue()).toBe(written);
      } finally {
        await context.close();
      }
    }, 90_000);

    test(`open and mark the tab holding what a save was refused for, at ${screen.width}px`, async () => {
      const { context, dialog } = await openSettings(screen, (page) =>
        page.route("**/api/supervisors/agent-a", async (route) => {
          if (route.request().method() !== "PATCH") return await route.fallback();

          await route.fulfill({ status: 422, json: { statusCode: 422, message: "refused", data: { field: "label" } } });
        }));

      try {
        const tabs = dialog.locator("[data-supervisor-tabs]");

        await tabs.waitFor({ timeout: 10_000 });
        await dialog.getByRole("textbox").first().fill(`Refused ${screen.width}`);

        const prompt = tabs.getByRole("tab", { name: wording("agents.label.agent_prompt") });

        await prompt.click();
        await dialog.getByRole("button", { name: wording("common.action.save") }).click();
        await dialog.locator("[data-tab-refused]").waitFor({ timeout: 10_000 });
        expect(await prompt.getAttribute("aria-selected")).toBe("false");
        expect(await dialog.locator("[data-supervisor-tab=general]").isVisible()).toBe(true);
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

    test(`set the live talk's switch with the one save, at ${screen.width}px`, async () => {
      const held = {
        name: "agent-a", sessions: 0, generation: {}, generationSettings: [], referenceOn: true, persona: null, personaFile: "",
        system: { text: "", characters: 0, hash: "0".repeat(64) }, liveOn: false, registrations: []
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
        await block.getByRole("switch", { name: wording("agents.label.live_on") }).click({ timeout: 10_000 });

        // The block stays inside the dialog.
        const box = (await block.boundingBox())!;
        const around = (await dialog.boundingBox())!;

        expect(box.x).toBeGreaterThanOrEqual(around.x);
        expect(box.x + box.width).toBeLessThanOrEqual(around.x + around.width);
        expect(await block.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);

        await dialog.getByRole("button", { name: wording("common.action.save"), exact: true }).click();
        await dialog.waitFor({ state: "hidden", timeout: 10_000 });
        expect(sent).toEqual([{ liveOn: true }]);
      } finally {
        await context.close();
      }
    }, 90_000);
  }
});
