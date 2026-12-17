import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import ahasDev from "../fixtures/app/domain/ahas-dev-pipeline.json";
import { BROWSER_HOOK_MS, fingerOn, touchReady } from "./touch";

import type { Browser, BrowserContext, Locator, Page, Route } from "playwright-core";
import type { PipelineDefinition } from "../../apps/web/shared/agency";
import type { Finger } from "./touch";

// A pipeline saved to a file and imported from one at a phone's width, by a finger (docs/web.md, 「Pipeline screen」):
// what the download holds, a file that is not one and a name a pipeline holds with nothing sent, and a file imported
// under a new name with its places. It drives the console tests/support/browser-console.ts stands up, the pipeline
// routes answered in the page; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "pipeline-transfer", password: "fixture-password-5139" };

const NAME = "pipeline-a";
const DEFINITION = ahasDev as PipelineDefinition;
const record = (name: string) => ({ name, version: 1, default: name === NAME, versions: [{ version: 1, writtenBy: "tester", writtenAt: 0 }], ...DEFINITION });
const summary = (name: string) => ({ name, version: 1, default: name === NAME, writtenBy: "tester", writtenAt: 0 });
const PLACES = Object.fromEntries(DEFINITION.node.map((node, at) => [node.key, { x: at * 40, y: at * 130 }]));
const shared = (name: string) => ({ format: "bmo-pipeline", version: 1, name, ...DEFINITION, layout: PLACES });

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

interface Phone {
  context: BrowserContext;
  page: Page;
  finger: Finger;
  made: unknown[];
  kept: { state: Record<string, unknown> }[];
}

async function phone(): Promise<Phone> {
  const context = await browser!.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, reducedMotion: "reduce", acceptDownloads: true });
  const at = cookie.indexOf("=");
  const made: unknown[] = [];
  const kept: { state: Record<string, unknown> }[] = [];
  const names = [NAME];

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route("**/api/tab-states/pipeline-layouts", async (route: Route) => {
    if (route.request().method() === "PUT") kept.push(route.request().postDataJSON() as { state: Record<string, unknown> });

    return await route.fulfill({ json: { state: {} } });
  });
  await context.route("**/api/pipeline-choices", async (route: Route) => await route.fulfill({ json: { roles: [], agents: [] } }));
  await context.route("**/api/pipelines**", async (route: Route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;

    if (request.method() === "POST") {
      const body = request.postDataJSON() as { name: string };

      made.push(body);
      names.push(body.name);

      return await route.fulfill({ json: record(body.name) });
    }

    if (path.endsWith("/api/pipelines")) return await route.fulfill({ json: { default: NAME, pipelines: names.map(summary) } });

    return await route.fulfill({ json: record(decodeURIComponent(path.slice(path.lastIndexOf("/") + 1))) });
  });

  const page = await context.newPage();

  await page.goto(`${origin}/pipelines`, { waitUntil: "load" });
  await page.locator('[data-pipeline-node="verification"]').waitFor({ timeout: 60_000 });
  await page.waitForTimeout(500);

  return { context, page, finger: await fingerOn(page), made, kept };
}

async function tap(finger: Finger, target: Locator): Promise<void> {
  await target.waitFor({ timeout: 15_000 });

  const box = (await target.boundingBox())!;

  await finger.tap({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
}

async function menu(page: Page, finger: Finger, key: string): Promise<void> {
  await tap(finger, page.locator("[data-pipeline-menu]"));
  await page.waitForTimeout(200);
  await tap(finger, page.getByRole("menuitem", { name: wording(key), exact: true }));
}

async function picked(page: Page, finger: Finger, name: string, text: string): Promise<void> {
  const chooser = page.waitForEvent("filechooser", { timeout: 15_000 });

  await menu(page, finger, "common.action.import");
  await (await chooser).setFiles({ name, mimeType: "application/json", buffer: Buffer.from(text) });
  await page.getByRole("dialog").locator("[data-import-file]").waitFor({ timeout: 15_000 });
}

describe.skipIf(!origin || !touchReady())("a pipeline saved to a file and imported on a phone", () => {
  test("the draft is downloaded as a file holding its nodes, wires and places", async () => {
    const { context, page, finger } = await phone();

    try {
      const download = page.waitForEvent("download", { timeout: 15_000 });

      await menu(page, finger, "common.action.export");

      const saved = await download;
      const file = (await Bun.file(await saved.path()).json()) as ReturnType<typeof shared>;

      expect(saved.suggestedFilename()).toBe(`${NAME}.bmo-pipeline.json`);
      expect({ format: file.format, version: file.version, name: file.name }).toEqual({ format: "bmo-pipeline", version: 1, name: NAME });
      expect({ node: file.node, edge: file.edge }).toEqual(DEFINITION);
      expect(Object.keys(file.layout)).toEqual(DEFINITION.node.map((node) => node.key));
    } finally {
      await context.close();
    }
  }, 120_000);

  test("a file that is not one, and a name a pipeline holds, say why with nothing sent; a new name imports it with its places", async () => {
    const { context, page, finger, made, kept } = await phone();

    try {
      const dialog = page.getByRole("dialog");
      const submit = dialog.locator("[data-import-submit]");
      const name = dialog.locator("input[data-import-name], [data-import-name] input").first();

      await picked(page, finger, "other.json", '{"format":"other"}');
      expect((await dialog.locator("[data-import-fault]").innerText()).trim()).toBe(wording("pipelines.error.file_format"));
      expect(await dialog.locator("[data-import-file]").innerText()).toBe("other.json");
      expect(await submit.count()).toBe(0);

      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden", timeout: 10_000 });

      await picked(page, finger, "a-very-long-shared-pipeline-file-name-with-no-space-in-it-at-all.bmo-pipeline.json", JSON.stringify(shared(NAME)));
      await dialog.getByText(wording("pipelines.error.exists")).waitFor({ timeout: 10_000 });
      expect(await name.inputValue()).toBe(NAME);
      expect(await submit.isDisabled()).toBe(true);
      expect(await dialog.evaluate((box) => box.scrollWidth - box.clientWidth)).toBeLessThanOrEqual(0);
      expect(made).toEqual([]);

      await name.fill("pipeline-b");
      await tap(finger, submit);
      await dialog.waitFor({ state: "hidden", timeout: 15_000 });
      await page.waitForURL((url) => url.searchParams.get("pipeline") === "pipeline-b", { timeout: 15_000 });
      await page.locator('[data-pipeline-node="verification"]').waitFor({ timeout: 15_000 });

      expect(made).toEqual([{ name: "pipeline-b", ...DEFINITION }]);
      expect(kept.at(-1)?.state["pipeline-b"]).toEqual(PLACES);
    } finally {
      await context.close();
    }
  }, 120_000);
});
