import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import ahasDev from "../fixtures/app/domain/ahas-dev-pipeline.json";
import { BROWSER_HOOK_MS } from "./touch";

import type { Browser, Page, Route } from "playwright-core";
import type { PipelineDefinition, WorkCheck } from "../../apps/web/shared/agency";

// The pipeline screen's checks tab at a phone's width (docs/web.md, 「Pipeline screen」): the checks listed with no
// sideways scroll, one turned off by its switch, one added from the tab row's add, and one deleted once asked. It
// drives the console tests/support/browser-console.ts stands up, which stands no job service, so the console's work
// check routes are answered in the page; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "work-checks", password: "fixture-password-5234" };

const CHECK: WorkCheck = {
  name: "lock-files",
  label: "Lock files",
  command: "cargo metadata --locked",
  words: "The lock file of {repository} does not match its manifest.",
  repositories: [],
  once: false,
  enabled: true,
  timeoutSeconds: 120,
  updatedAt: 1
};

let browser: Browser | null = null;
let cookie = "";

beforeAll(async () => {
  if (!origin) return;

  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ACCOUNT) });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

interface Sent {
  method: string;
  path: string;
  body: Partial<WorkCheck> | null;
}

// A page at a phone's width with the checks routes answered in it by a list the writes change.
async function opened(pipeline = false): Promise<{ page: Page; sent: Sent[]; close: () => Promise<void> }> {
  const context = await browser!.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const at = cookie.indexOf("=");
  const sent: Sent[] = [];
  let checks: WorkCheck[] = [CHECK];

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route("**/api/tab-states/pipeline-layouts", async (route: Route) => await route.fulfill({ json: { state: {} } }));
  await context.route("**/api/pipelines**", async (route: Route) => {
    const listed = { default: pipeline ? "A" : "", pipelines: pipeline ? [{ name: "A", version: 1, default: true, writtenBy: "tester", writtenAt: 0 }] : [] };
    const record = { name: "A", version: 1, default: true, versions: [{ version: 1, writtenBy: "tester", writtenAt: 0 }], ...(ahasDev as PipelineDefinition) };

    await route.fulfill({ json: new URL(route.request().url()).pathname.endsWith("/api/pipelines") ? listed : record });
  });
  await context.route("**/api/pipeline-choices", async (route: Route) => await route.fulfill({ json: { roles: [], agents: [] } }));
  await context.route("**/api/work-checks**", async (route: Route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace(/^.*?(?=\/api\/)/, "");
    const body = request.method() === "GET" || request.method() === "DELETE" ? null : (request.postDataJSON() as Partial<WorkCheck>);
    const name = decodeURIComponent(path.split("/").at(-1)!);

    sent.push({ method: request.method(), path, body });

    if (request.method() === "POST") checks = [...checks, { ...CHECK, ...body, updatedAt: 2 }];
    if (request.method() === "PUT") checks = checks.map((one) => (one.name === name ? { ...one, ...body, updatedAt: 2 } : one));
    if (request.method() === "DELETE") {
      checks = checks.filter((one) => one.name !== name);

      return await route.fulfill({ status: 204 });
    }

    return await route.fulfill({ json: request.method() === "GET" ? { checks } : checks.find((one) => one.name === (request.method() === "POST" ? body?.name : name)) });
  });

  return { page: await context.newPage(), sent, close: async () => await context.close() };
}

describe.skipIf(!origin)("the checks tab on a phone", () => {
  test("lists the checks, turns one off, adds one and deletes one once asked", async () => {
    const { page, sent, close } = await opened();

    try {
      await page.goto(`${origin}/pipelines?tab=checks`, { waitUntil: "load" });
      await page.locator("[data-work-check-label]").first().waitFor({ timeout: 60_000 });

      expect(await page.locator("[data-work-check-label]").first().innerText()).toBe("Lock files");
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

      // The switch and the row's presses stand on the screen with no sideways scroll, measured before a tap scrolls.
      for (const press of ["[data-work-check-enabled]", "[data-work-check-settings]"]) {
        const box = (await page.locator(press).first().boundingBox())!;

        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(360);
      }

      // Turned off at once, over the whole of the check.
      await page.locator("[data-work-check-enabled]").first().tap();
      await page.waitForFunction(() => document.querySelector("[data-work-check-enabled]")?.getAttribute("aria-checked") === "false", undefined, { timeout: 10_000 });
      expect(sent.find((one) => one.method === "PUT")).toEqual({
        method: "PUT",
        path: "/api/work-checks/lock-files",
        body: { label: CHECK.label, command: CHECK.command, words: CHECK.words, repositories: [], once: false, enabled: false, timeoutSeconds: 120 }
      });

      // Opened and closed untouched, the dialog asks nothing.
      await page.locator("[data-work-check-settings]").tap();

      const edit = page.locator("[data-work-check-form]");

      await edit.waitFor({ timeout: 10_000 });
      await page.keyboard.press("Escape");
      await edit.waitFor({ state: "hidden", timeout: 10_000 });

      // Added from the tab row's add: the save waits until the name, the command and the words are written.
      await page.locator("[data-tab-add]").tap();

      const form = page.getByRole("dialog");
      const save = form.locator("[data-work-check-save]");

      await form.locator("[data-work-check-form]").waitFor({ timeout: 10_000 });
      expect(await save.isDisabled()).toBe(true);
      await form.locator("[data-work-check-name]").fill("fresh");
      await form.locator("[data-work-check-label-field]").fill("Fresh");
      await form.locator("[data-work-check-command]").fill("true");
      await form.locator("[data-work-check-words]").fill("Mend it.");
      expect(await save.isDisabled()).toBe(false);
      await save.tap();
      await form.waitFor({ state: "hidden", timeout: 10_000 });
      expect(sent.find((one) => one.method === "POST")?.body).toMatchObject({ name: "fresh", label: "Fresh", command: "true", words: "Mend it.", repositories: [], once: false, enabled: true });
      expect(await page.locator("[data-work-check-label]").count()).toBe(2);

      // Deleted once the question is answered.
      await page.getByRole("button", { name: wording("common.aria.menu_of", { name: "fresh" }) }).tap();
      await page.getByRole("menuitem", { name: wording("common.action.delete") }).tap();
      await page.getByRole("dialog").getByRole("button", { name: wording("common.action.delete") }).tap();
      await page.waitForFunction(() => document.querySelectorAll("[data-work-check-label]").length === 1, undefined, { timeout: 10_000 });
      expect(sent.at(-2)).toMatchObject({ method: "DELETE", path: "/api/work-checks/fresh" });
    } finally {
      await close();
    }
  }, 120_000);

  test("a pipeline's unsaved draft is asked about on the way to the checks, and gone once discarded", async () => {
    const { page, close } = await opened(true);

    try {
      const added = page.locator('[data-pipeline-node="instruction"]');

      await page.goto(`${origin}/pipelines`, { waitUntil: "load" });
      await page.locator("[data-pipeline-node]").first().waitFor({ timeout: 60_000 });
      await page.locator("[data-pipeline-palette-open]").tap();
      await page.locator('[data-palette-kind="instruction"]').tap();
      await added.waitFor({ timeout: 10_000 });
      await page.getByRole("dialog").waitFor({ state: "hidden", timeout: 10_000 });

      await page.getByRole("tab", { name: wording("pipelines.label.tab_checks") }).tap();
      await page.getByRole("button", { name: wording("common.action.discard"), exact: true }).tap();
      await page.locator("[data-work-check-label]").first().waitFor({ timeout: 10_000 });

      await page.getByRole("tab", { name: wording("pipelines.label.tab_pipelines") }).tap();
      await page.locator("[data-pipeline-node]").first().waitFor({ timeout: 10_000 });
      expect(await added.count()).toBe(0);
      expect(await page.locator("[data-pipeline-save]").isDisabled()).toBe(true);
    } finally {
      await close();
    }
  }, 120_000);
});
