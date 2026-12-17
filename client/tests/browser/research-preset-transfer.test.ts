import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, fingerOn, touchReady } from "./touch";

import type { Browser, BrowserContext, Locator, Page, Route } from "playwright-core";
import type { ResearchPreset, ResearchPresetPut } from "../../apps/web/shared/research";
import type { Finger } from "./touch";

// A node preset saved to a file and imported from one at a phone's width, by a finger (docs/web.md, 「Research
// screen」): what the download holds, a file that is not one and a name a preset holds with nothing sent, and a file
// imported under a new name. It drives the console tests/support/browser-console.ts stands up, the research routes
// answered in the page; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "preset-transfer", password: "fixture-password-5140" };

const MAP: ResearchPreset["map"] = {
  nodes: [
    { key: "claims", ko: "claims node", en: "claims", holds: "what claims holds", optional: false, x: -20, y: 90 },
    { key: "figures", ko: "figures node", en: "figures", holds: "what figures holds", optional: true }
  ],
  links: [{ from: "figures", to: "claims", label: "backs" }]
};
const preset = (name: string): ResearchPreset => ({ name, purpose: "what a thing is mapped by", updatedAt: 0, map: MAP });
const shared = (name: string) => ({ format: "bmo-research-preset", version: 1, name, purpose: "what a thing is mapped by", map: MAP });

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
  put: { name: string; body: ResearchPresetPut }[];
}

async function phone(): Promise<Phone> {
  const context = await browser!.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const at = cookie.indexOf("=");
  const put: Phone["put"] = [];
  const names = ["default", "preset-a"];

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route("**/api/research/**", async (route: Route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;

    if (path.endsWith("/api/research/state")) return await route.fulfill({ json: { state: "running", changedAt: null, categories: [], holds: [] } });
    if (path.endsWith("/api/research/queue")) return await route.fulfill({ json: { items: [], more: false } });
    if (path.endsWith("/api/research/presets")) return await route.fulfill({ json: names.map(preset) });
    if (request.method() === "PUT") {
      const name = path.slice(path.lastIndexOf("/") + 1);
      const body = request.postDataJSON() as ResearchPresetPut;

      put.push({ name, body });
      names.push(name);

      return await route.fulfill({ json: { ...body, name, updatedAt: 1 } });
    }

    return await route.fulfill({ status: 404, json: {} });
  });

  const page = await context.newPage();

  await page.goto(`${origin}/research?tab=presets`, { waitUntil: "load" });
  await page.getByRole("button", { name: wording("research.aria.export_preset_named", { name: "preset-a" }), exact: true }).waitFor({ timeout: 60_000 });

  return { context, page, finger: await fingerOn(page), put };
}

async function tap(finger: Finger, target: Locator): Promise<void> {
  await target.waitFor({ timeout: 15_000 });
  await target.scrollIntoViewIfNeeded();

  const box = (await target.boundingBox())!;

  await finger.tap({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
}

async function picked(page: Page, finger: Finger, name: string, text: string): Promise<void> {
  const chooser = page.waitForEvent("filechooser", { timeout: 15_000 });

  await tap(finger, page.locator("[data-preset-import]"));
  await (await chooser).setFiles({ name, mimeType: "application/json", buffer: Buffer.from(text) });
  await page.getByRole("dialog").locator("[data-import-file]").waitFor({ timeout: 15_000 });
}

const sideways = async (page: Page): Promise<number> => await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

describe.skipIf(!origin || !touchReady())("a node preset saved to a file and imported on a phone", () => {
  test("a row's preset is downloaded as a file holding its name, purpose and map", async () => {
    const { context, page, finger } = await phone();

    try {
      const download = page.waitForEvent("download", { timeout: 15_000 });

      await tap(finger, page.getByRole("button", { name: wording("research.aria.export_preset_named", { name: "preset-a" }), exact: true }));

      const saved = await download;

      expect(saved.suggestedFilename()).toBe("preset-a.bmo-research-preset.json");
      expect(await Bun.file(await saved.path()).json()).toEqual(shared("preset-a"));
      expect(await sideways(page)).toBeLessThanOrEqual(0);
    } finally {
      await context.close();
    }
  }, 120_000);

  test("a wrong file and a taken name send nothing; a new name is put and listed", async () => {
    const { context, page, finger, put } = await phone();

    try {
      const dialog = page.getByRole("dialog");
      const submit = dialog.locator("[data-import-submit]");
      const cancel = dialog.getByRole("button", { name: wording("common.action.cancel"), exact: true });

      await picked(page, finger, "other.json", JSON.stringify({ format: "bmo-pipeline", version: 1 }));
      expect(await dialog.locator("[data-import-fault]").innerText()).toBe(wording("research.error.preset_file_format"));
      expect(await submit.count()).toBe(0);
      await tap(finger, cancel);
      await dialog.waitFor({ state: "hidden", timeout: 15_000 });

      await picked(page, finger, "shared.bmo-research-preset.json", JSON.stringify(shared("preset-a")));
      await dialog.getByText(wording("research.error.preset_taken"), { exact: true }).waitFor({ timeout: 15_000 });
      expect(await submit.isDisabled()).toBe(true);
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      expect(put).toEqual([]);

      await dialog.getByLabel(wording("common.label.name"), { exact: true }).fill("preset-b");
      await tap(finger, submit);
      await dialog.waitFor({ state: "hidden", timeout: 15_000 });
      await page.getByRole("button", { name: wording("research.aria.export_preset_named", { name: "preset-b" }), exact: true }).waitFor({ timeout: 15_000 });

      expect(put).toEqual([{ name: "preset-b", body: { purpose: "what a thing is mapped by", map: MAP } }]);
    } finally {
      await context.close();
    }
  }, 120_000);
});
