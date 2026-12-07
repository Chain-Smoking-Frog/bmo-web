import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, Page, Route } from "playwright-core";

// Adding a node to one's own account from the settings' machine section (docs/web.md, 「Settings」, the machine
// section): the add row opens a dialog that asks for a fresh install and shows its Linux and Windows lines, each with
// its copy, the lines breaking inside their box rather than running past it; the install is read every few seconds
// and the dialog says once its machine is set as the reader's node. Each is read at a desk's width and at a phone's,
// pressed by a finger there, with nothing wider than the window. The test console stands no jake hub, so the dialog's
// own calls are answered here; what the service decides of an install is its own tests'. The poll's beat is moved by
// the page's own clock, so no test waits it out.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const MEMBER = { name: "pair-member", password: "fixture-password-3080" };
const CODE = "0123456789abcdef".repeat(3);
const LINUX = `curl -fsSL https://console.invalid/api/node-installs/${CODE}/install.sh | sh`;
const WINDOWS = `powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://console.invalid/api/node-installs/${CODE}/install.ps1 | iex"`;

let browser: Browser | null = null;
let cookie = "";

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const answer = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(MEMBER) });

  expect(answer.ok).toBe(true);
  cookie = answer.headers.get("set-cookie")!.split(";")[0]!;
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

async function standing(page: Page): Promise<void> {
  await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false, null, { timeout: 30_000 });
}

async function overflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

// The dialog's own calls: an install made, and read as waiting until `settledFrom` reads have been made.
async function answered(page: Page, settledFrom: number): Promise<{ made: number; reads: number }> {
  const seen = { made: 0, reads: 0 };
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

  await page.route(/\/api\/me\/machine\/installs$/, (route) => {
    seen.made += 1;

    return json(route, { code: CODE, agent: "u9-fresh", closesAt: Date.now() + 86_400_000, install: { linux: LINUX, windows: WINDOWS } }, 201);
  });
  await page.route(/\/api\/me\/machine\/installs\/[^/]+$/, (route) => {
    seen.reads += 1;

    return json(route, { agent: "u9-fresh", closesAt: Date.now() + 86_400_000, stage: seen.reads >= settledFrom ? "settled" : "waiting" });
  });

  return seen;
}

describe.skipIf(!origin || !touchReady())("adding a node from the settings' machine section", () => {
  for (const width of [1280, 360] as const) {
    test(`the dialog shows both install lines, copies one and says once the node is added, at ${width}px`, async () => {
      const phone = width < 600;
      const context = await browser!.newContext({ viewport: { width, height: phone ? 780 : 900 }, hasTouch: phone, isMobile: phone, serviceWorkers: "block", reducedMotion: "reduce" });
      const at = cookie.indexOf("=");

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
      await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: origin! });

      try {
        const page = await context.newPage();
        const press = async (selector: ReturnType<Page["locator"]>) => (phone ? await selector.tap() : await selector.click());

        await page.clock.install();
        const seen = await answered(page, 2);

        await page.goto(`${origin}/rooms?settings=machine`, { waitUntil: "load" });
        await standing(page);

        const add = page.locator("[data-machine-add-node] button");

        await add.waitFor({ timeout: 30_000 });
        expect((await add.textContent())?.trim()).toBe(wording("machines.action.add_node"));
        await press(add);

        const dialog = page.getByRole("dialog", { name: wording("machines.title.add_node"), exact: true });

        await dialog.locator('[data-node-install-text="windows"]').waitFor({ timeout: 20_000 });
        expect(seen.made).toBe(1);
        expect(await dialog.locator('[data-node-install-text="linux"]').textContent()).toBe(LINUX);
        expect(await dialog.locator('[data-node-install-text="windows"]').textContent()).toBe(WINDOWS);

        // Each line breaks inside its box, and nothing stands wider than the window or the dialog.
        for (const key of ["linux", "windows"]) {
          const box = dialog.locator(`[data-node-install-text="${key}"]`);

          expect(await box.evaluate((one) => one.scrollWidth - one.clientWidth)).toBeLessThanOrEqual(0);
        }
        expect(await dialog.evaluate((one) => one.scrollWidth - one.clientWidth)).toBeLessThanOrEqual(0);
        expect(await overflow(page)).toBeLessThanOrEqual(0);

        // The Windows line copied as it stands.
        await press(dialog.locator('[data-node-install-copy="windows"]'));
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(WINDOWS);
        expect((await dialog.locator('[data-node-install-copy="windows"]').textContent())?.trim()).toBe(wording("common.status.copied"));

        // Waiting until the machine is set, then added.
        const stage = dialog.locator("[data-node-install-stage]");

        expect(await stage.getAttribute("data-node-install-stage")).toBe("waiting");
        expect((await stage.textContent())?.trim()).toBe(wording("machines.status.waiting"));
        await page.clock.runFor(5_000);
        await page.waitForFunction(() => document.querySelector("[data-node-install-stage]") !== null);
        await page.clock.runFor(5_000);
        await page.locator('[data-node-install-stage="settled"]').waitFor({ timeout: 10_000 });
        expect((await stage.textContent())?.trim()).toBe(wording("machines.status.install_settled"));
        expect(seen.reads).toBe(2);

        // Closed by its button at a desk and by Back on a phone, it asks nothing, the settings stay open under it,
        // and no read follows.
        if (phone) await page.goBack();
        else await press(dialog.getByRole("button", { name: wording("common.action.close"), exact: true }).last());
        await dialog.waitFor({ state: "detached", timeout: 10_000 });
        await add.waitFor();
        await page.clock.runFor(15_000);
        expect(seen.reads).toBe(2);
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
