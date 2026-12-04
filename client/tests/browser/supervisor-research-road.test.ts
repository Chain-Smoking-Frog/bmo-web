import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, Locator, Page } from "playwright-core";

// A supervisor's research model (docs/web.md, 「Agent management screen」): its settings hold the road the researches
// it asks go out on, the research agents' own by default, its own roads, or a provider and model chosen there, which
// open under the choice. Worked by a finger at a phone's width: the choice is reached by scrolling the dialog, nothing
// stands over it, and each choice saved goes to the agency as `researchRoad` and is read back as saved. It drives the
// console tests/support/browser-console.ts stands up; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "research-road", password: "fixture-password-4532" };
const SUPERVISOR = "agent-c";

let browser: Browser | null = null;
let cookie = "";

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ACCOUNT) });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

// The stand-in's setting goes back to what it served, so a file run after this one reads it as it was.
afterAll(async () => {
  if (origin && cookie !== "") {
    await fetch(`${origin}/api/supervisors/${SUPERVISOR}`, { method: "PATCH", headers: { "content-type": "application/json", cookie }, body: JSON.stringify({ researchRoad: { kind: "agent" } }) });
  }

  await browser?.close();
}, BROWSER_HOOK_MS);

// Agent C's settings opened from its row's menu, answering the dialog.
async function settingsOpened(page: Page): Promise<Locator> {
  await page.goto(`${origin}/organization?company=platform&tab=supervisors`, { waitUntil: "load" });

  const menu = page.getByRole("button", { name: wording("common.aria.menu_of", { name: "Agent C" }), exact: true });

  await menu.waitFor({ timeout: 20_000 });
  await menu.tap();
  await page.getByRole("menuitem", { name: wording("agents.action.settings"), exact: true }).tap();

  const dialog = page.getByRole("dialog");

  await dialog.locator("[data-research-road]").waitFor({ timeout: 10_000 });

  return dialog;
}

// Whether what a finger lands on at the middle of `target` is the target itself or inside it.
async function reached(target: Locator): Promise<boolean> {
  await target.scrollIntoViewIfNeeded();

  const box = (await target.boundingBox())!;

  return await target.evaluate((element, at) => {
    const hit = document.elementFromPoint(at.x, at.y);

    return hit !== null && (element === hit || element.contains(hit));
  }, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
}

// One option of the open list picked by a finger.
async function picked(page: Page, name: string): Promise<void> {
  await page.getByRole("option", { name }).tap();
  await page.getByRole("listbox").waitFor({ state: "detached", timeout: 10_000 });
}

describe.skipIf(!origin || !touchReady())("a supervisor's research model", () => {
  test("is chosen by a finger at a phone's width, saved as the agency takes it and read back as saved", async () => {
    const context = await browser!.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
    const at = cookie.indexOf("=");
    const bodies: Record<string, unknown>[] = [];

    await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
    context.on("request", (request) => {
      if (request.method() === "PATCH" && new URL(request.url()).pathname.endsWith(`/api/supervisors/${SUPERVISOR}`)) bodies.push(request.postDataJSON());
    });

    try {
      const page = await context.newPage();
      let dialog = await settingsOpened(page);
      let block = dialog.locator("[data-research-road]");
      const choice = () => block.getByRole("button", { name: wording("agents.label.research_road"), exact: true });

      // It stands on the agents' own, marked as the default, and a finger reaches it with nothing over it.
      expect((await choice().innerText()).trim()).toBe(wording("agents.label.default_marked", { value: wording("agents.label.research_road_agent") }));
      expect(await reached(choice())).toBe(true);

      const box = (await choice().boundingBox())!;
      const frame = (await dialog.boundingBox())!;

      expect(box.x >= frame.x && box.x + box.width <= frame.x + frame.width).toBe(true);

      // Chosen outright, a provider and a model open under it; a provider picked stands on its first model.
      await choice().tap();
      await picked(page, wording("agents.label.research_road_chosen"));

      const provider = block.getByRole("button", { name: wording("agents.label.agent_provider"), exact: true });

      expect(await reached(provider)).toBe(true);
      await provider.tap();
      await picked(page, wording("agents.label.provider_deepseek"));

      const model = block.getByRole("button", { name: wording("common.label.model"), exact: true });

      await model.waitFor({ timeout: 10_000 });
      expect(await reached(model)).toBe(true);
      expect((await model.innerText()).trim()).toContain("deepseek");

      const save = dialog.getByRole("button", { name: wording("common.action.save"), exact: true });

      expect(await reached(save)).toBe(true);
      await save.tap();
      await dialog.waitFor({ state: "hidden", timeout: 10_000 });
      expect(bodies.at(-1)).toMatchObject({ researchRoad: { kind: "chosen", provider: "deepseek" } });
      expect(Object.keys(bodies.at(-1)!)).toEqual(["researchRoad"]);

      // Read again from the agency, the choice and its road stand as saved; the supervisor's own roads saved next.
      dialog = await settingsOpened(page);
      block = dialog.locator("[data-research-road]");
      expect((await choice().innerText()).trim()).toBe(wording("agents.label.research_road_chosen"));
      expect((await block.getByRole("button", { name: wording("common.label.model"), exact: true }).innerText()).trim()).toContain("deepseek");
      await choice().tap();
      await picked(page, wording("agents.label.research_road_supervisor"));
      await block.getByRole("button", { name: wording("agents.label.agent_provider"), exact: true }).waitFor({ state: "detached", timeout: 10_000 });
      await dialog.getByRole("button", { name: wording("common.action.save"), exact: true }).tap();
      await dialog.waitFor({ state: "hidden", timeout: 10_000 });
      expect(bodies.at(-1)).toEqual({ researchRoad: { kind: "supervisor" } });

      dialog = await settingsOpened(page);
      block = dialog.locator("[data-research-road]");
      expect((await choice().innerText()).trim()).toBe(wording("agents.label.research_road_supervisor"));

      // Closed untouched, or with the choice changed and changed back, it goes at once; changed, it asks first.
      const discard = page.getByRole("button", { name: wording("common.action.discard"), exact: true });

      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden", timeout: 10_000 });
      dialog = await settingsOpened(page);
      block = dialog.locator("[data-research-road]");
      await choice().tap();
      await picked(page, wording("agents.label.default_marked", { value: wording("agents.label.research_road_agent") }));
      await choice().tap();
      await picked(page, wording("agents.label.research_road_supervisor"));
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden", timeout: 10_000 });
      expect(await discard.count()).toBe(0);
      dialog = await settingsOpened(page);
      block = dialog.locator("[data-research-road]");
      await choice().tap();
      await picked(page, wording("agents.label.default_marked", { value: wording("agents.label.research_road_agent") }));
      await page.keyboard.press("Escape");
      await discard.waitFor({ timeout: 10_000 });
      await discard.tap();
      await dialog.waitFor({ state: "hidden", timeout: 10_000 });
      expect(bodies.at(-1)).toEqual({ researchRoad: { kind: "supervisor" } });
    } finally {
      await context.close();
    }
  }, 90_000);
});
