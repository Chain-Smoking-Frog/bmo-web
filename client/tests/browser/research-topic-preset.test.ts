import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, Locator, Page, Route } from "playwright-core";

// A topic's node preset (docs/web.md, 「Research screen」, the topics tab), worked by a finger at a phone's width: the
// choice stands in the topic's form with nothing over it, is picked from the unit's presets and saved alone, and none
// takes it off again. It drives the console tests/support/browser-console.ts stands up, which stands no research
// unit, so the console's research routes are answered in the page; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "research-road", password: "fixture-password-4532" };

const TOPIC = {
  name: "topic-a", purpose: "what moves", shape: "topic", cadenceMinutes: 60, gatherMinutes: 1440, provider: null, model: null, instruction: "Gather what moved.",
  calendar: null, preset: null as string | null, state: "running", stateAt: null, waitingCount: 0, runningCount: 0, stuckCount: 0
};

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

// Whether what a finger lands on at the middle of `target` is the target itself or inside it.
async function reached(target: Locator): Promise<boolean> {
  await target.scrollIntoViewIfNeeded();

  const box = (await target.boundingBox())!;

  return await target.evaluate((element, at) => {
    const hit = document.elementFromPoint(at.x, at.y);

    return hit !== null && (element === hit || element.contains(hit));
  }, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
}

async function picked(page: Page, name: string): Promise<void> {
  await page.getByRole("option", { name, exact: true }).tap();
  await page.getByRole("listbox").waitFor({ state: "detached", timeout: 10_000 });
}

describe.skipIf(!origin || !touchReady())("a topic's node preset", () => {
  test("is chosen by a finger at a phone's width, saved alone, and taken off again", async () => {
    const context = await browser!.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
    const at = cookie.indexOf("=");
    const bodies: Record<string, unknown>[] = [];
    const topic = { ...TOPIC };
    const state = () => ({ state: "running", changedAt: null, categories: [topic], holds: [] });

    await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
    await context.route("**/api/research/**", async (route: Route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;

      if (path.endsWith("/api/research/state")) return await route.fulfill({ json: state() });
      if (path.endsWith("/api/research/presets")) return await route.fulfill({ json: [{ name: "default" }, { name: "preset-a" }] });
      if (path.endsWith("/api/research/queue")) return await route.fulfill({ json: { items: [], more: false } });
      if (request.method() === "PATCH" && path.endsWith("/api/research/topics/topic-a")) {
        const body = request.postDataJSON() as { preset?: string };

        bodies.push(body);
        topic.preset = body.preset || null;

        return await route.fulfill({ json: state() });
      }

      return await route.fulfill({ status: 404, json: {} });
    });

    try {
      const page = await context.newPage();
      const dialog = page.getByRole("dialog");
      const choice = dialog.getByRole("button", { name: wording("research.label.topic_preset"), exact: true });
      const save = dialog.getByRole("button", { name: wording("common.action.save"), exact: true });
      const discard = page.getByRole("button", { name: wording("common.action.discard"), exact: true });
      const none = wording("research.label.preset_none");
      const open = async (): Promise<void> => {
        await page.getByRole("button", { name: wording("research.aria.edit_topic_named", { name: "topic-a" }), exact: true }).tap();
        await choice.waitFor({ timeout: 10_000 });
      };

      await page.goto(`${origin}/research?tab=topics`, { waitUntil: "load" });
      await open();
      expect((await choice.innerText()).trim()).toBe(none);
      expect(await reached(choice)).toBe(true);

      const box = (await choice.boundingBox())!;
      const frame = (await dialog.boundingBox())!;

      expect(box.x >= frame.x && box.x + box.width <= frame.x + frame.width).toBe(true);

      await choice.tap();
      await picked(page, "preset-a");
      expect((await choice.innerText()).trim()).toBe("preset-a");
      expect(await reached(save)).toBe(true);
      await save.tap();
      await dialog.waitFor({ state: "hidden", timeout: 10_000 });
      expect(bodies).toEqual([{ preset: "preset-a" }]);

      // Changed and changed back, it closes at once; left changed, it asks first.
      await open();
      expect((await choice.innerText()).trim()).toBe("preset-a");
      await choice.tap();
      await picked(page, none);
      await choice.tap();
      await picked(page, "preset-a");
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden", timeout: 10_000 });
      expect(await discard.count()).toBe(0);
      await open();
      await choice.tap();
      await picked(page, none);
      await page.keyboard.press("Escape");
      await discard.waitFor({ timeout: 10_000 });
      await discard.tap();
      await dialog.waitFor({ state: "hidden", timeout: 10_000 });

      await open();
      await choice.tap();
      await picked(page, none);
      await save.tap();
      await dialog.waitFor({ state: "hidden", timeout: 10_000 });
      expect(bodies).toEqual([{ preset: "preset-a" }, { preset: "" }]);
    } finally {
      await context.close();
    }
  }, 90_000);
});
