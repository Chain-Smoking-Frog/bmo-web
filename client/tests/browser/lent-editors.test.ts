import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, BrowserContext, Page } from "playwright-core";

// The pipeline and preset editors lent to a unit's screen (docs/web.md, 「Lent editors」), at a phone's width and a
// desktop's, as a member with no account section: an owner's own beside the shared ones, worked through the functions
// the screen hands alone. It drives the console tests/support/browser-console.ts stands up, whose first stand-in screen
// borrows an editor where asked; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "lent-editors", password: "fixture-password-5358" };
// The console's own routes of the shared pipelines and presets, which a lent editor never asks.
const SHARED_ROUTES = /\/api\/(pipelines|pipeline-choices|pipeline-default|research\/presets)/;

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

async function opened(width: number, query: string): Promise<{ context: BrowserContext; page: Page; asked: string[]; layouts: number[] }> {
  const touch = width < 600;
  const context = await browser!.newContext({ viewport: { width, height: 800 }, hasTouch: touch, isMobile: touch });
  const [name, value] = cookie.split("=");

  await context.addCookies([{ name: name!, value: value!, url: origin! }]);

  const page = await context.newPage();
  const asked: string[] = [];
  const layouts: number[] = [];

  page.on("request", (request) => asked.push(new URL(request.url()).pathname));
  page.on("response", (response) => {
    if (new URL(response.url()).pathname.endsWith("/api/tab-states/pipeline-layouts")) layouts.push(response.status());
  });
  await page.goto(`${origin}/screen-a?${query}`, { waitUntil: "load" });

  return { context, page, asked, layouts };
}

const calls = (page: Page): Promise<unknown[][]> => page.evaluate(() => (globalThis as { __lentCalls?: unknown[][] }).__lentCalls ?? []);
const called = async (page: Page, count: number): Promise<void> => {
  await page.waitForFunction((least) => ((globalThis as { __lentCalls?: unknown[] }).__lentCalls?.length ?? 0) >= least, count);
};
const menuItem = (page: Page, key: string) => page.getByRole("menuitem", { name: wording(key), exact: true });

async function chooseShared(page: Page, width: number): Promise<void> {
  if (width < 600) await page.locator("[data-choice-sidebar-open]").click();
  await page.locator('[data-choice-sidebar-row="shared-flow"]').click();
  await page.locator("[data-pipeline-save]").waitFor({ state: "detached" });
}

describe.skipIf(!origin || !touchReady())("the editors lent to a unit's screen", () => {
  for (const width of [360, 1280]) {
    test(`the pipeline editor changes an owner's own and only reads a shared one, ${width} wide`, async () => {
      const { context, page, asked, layouts } = await opened(width, "editor=pipelines");

      try {
        await page.locator("[data-pipeline-body]").waitFor();
        expect(await page.locator("[data-pipeline-save]").isDisabled()).toBe(true);

        // Back closes the list's drawer and leaves the screen standing.
        if (width < 600) {
          await page.locator("[data-choice-sidebar-open]").click();
          await page.locator('[data-choice-sidebar-row="shared-flow"]').waitFor();
          await page.goBack();
          await page.getByRole("dialog").waitFor({ state: "detached" });
          expect(new URL(page.url()).pathname.endsWith("/screen-a")).toBe(true);
        }

        const palette = page.locator('[data-palette-kind="work"]');

        if (width < 600) {
          await page.locator("[data-pipeline-palette-open]").tap();
          await palette.tap();
        } else await palette.click();
        await page.locator("[data-pipeline-save]:not([disabled])").waitFor();

        // Another pipeline chosen over a changed draft is asked about first, and staying keeps the draft.
        if (width < 600) await page.locator("[data-choice-sidebar-open]").click();
        await page.locator('[data-choice-sidebar-row="shared-flow"]').click();

        const question = page.getByRole("dialog").filter({ hasText: wording("common.title.discard_changes") });

        await question.getByRole("button", { name: wording("common.action.cancel"), exact: true }).click();
        await question.waitFor({ state: "detached" });
        if (width < 600) {
          await page.keyboard.press("Escape");
          await page.getByRole("dialog").waitFor({ state: "detached" });
        }
        await page.locator("[data-pipeline-save]:not([disabled])").click();
        await page.waitForFunction(() => (globalThis as { __lentDirty?: boolean }).__lentDirty === false);
        expect(layouts.length).toBeGreaterThanOrEqual(2);
        expect((await calls(page)).map((one) => [one[0], one[1]])).toEqual([["change", "own-flow"]]);
        expect(layouts.every((status) => status === 200)).toBe(true);

        await chooseShared(page, width);
        expect(await page.locator("[data-pipeline-unlock]").count()).toBe(0);
        await page.locator("[data-pipeline-menu]").click();
        await menuItem(page, "pipelines.action.clone").waitFor();
        expect(await menuItem(page, "pipelines.action.make_default").count()).toBe(1);
        expect(await menuItem(page, "common.action.delete").count()).toBe(0);
        expect(asked.filter((path) => SHARED_ROUTES.test(path))).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      } finally {
        await context.close();
      }
    }, BROWSER_HOOK_MS);

    test(`the preset editor copies a shared preset and changes its own, ${width} wide`, async () => {
      const { context, page, asked } = await opened(width, "editor=presets");

      try {
        await page.locator("[data-research-presets] tbody tr").nth(1).waitFor();

        const button = (key: string, name: string) => page.getByRole("button", { name: wording(key, { name }), exact: true });

        expect(await button("research.aria.edit_preset_named", "own-preset").count()).toBe(1);
        expect(await button("research.aria.edit_preset_named", "shared-preset").count()).toBe(0);
        expect(await button("research.aria.delete_preset_named", "shared-preset").count()).toBe(0);
        expect(await page.locator("[data-preset-add]").count()).toBe(1);

        await button("research.aria.default_preset_named", "own-preset").click();
        await called(page, 1);
        expect(await calls(page)).toEqual([["setDefault", "own-preset"]]);
        const copy = button("research.aria.copy_preset_named", "shared-preset");
        const cancel = () => page.getByRole("dialog").getByRole("button", { name: wording("common.action.cancel"), exact: true }).last().click();
        const question = page.getByRole("dialog").filter({ hasText: wording("common.title.discard_changes") });

        // Closed untouched, the copy asks nothing; changed, it asks and staying keeps it open.
        await copy.click();
        await page.locator("[data-preset-name]").waitFor();
        await cancel();
        await page.getByRole("dialog").waitFor({ state: "detached" });
        await copy.click();
        await page.locator("[data-preset-name]").fill("copied-preset");
        await cancel();
        await question.getByRole("button", { name: wording("common.action.cancel"), exact: true }).click();
        await question.waitFor({ state: "detached" });
        await page.locator("[data-preset-name]").fill("copied-preset");
        await page.locator('button[type="submit"][form="research-preset-form"]').click();
        await called(page, 2);
        expect((await calls(page))[1]!.slice(0, 2)).toEqual(["put", "copied-preset"]);
        expect(((await calls(page))[1]![2] as { purpose: string }).purpose).toBe("shared-preset purpose");
        expect(asked.filter((path) => SHARED_ROUTES.test(path))).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      } finally {
        await context.close();
      }
    }, BROWSER_HOOK_MS);
  }

  test("an editor lent to a reader who may not edit offers no change", async () => {
    const { context, page } = await opened(1280, "editor=pipelines&edit=off");

    try {
      await page.locator("[data-pipeline-body]").waitFor();
      expect(await page.locator("[data-pipeline-save]").count()).toBe(0);
      await page.locator("[data-pipeline-menu]").click();
      await menuItem(page, "common.action.export").waitFor();
      expect(await page.getByRole("menuitem").count()).toBe(1);
    } finally {
      await context.close();
    }
  }, BROWSER_HOOK_MS);
});
