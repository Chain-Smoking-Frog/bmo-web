import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, BrowserContext, Page } from "playwright-core";

// The settings' machine section (docs/web.md, 「Settings」, the machine section): it lists the reader's machine by its
// node's label, the PC's own name, or as My PC where it carries only the system's name, or says there is none; says the
// machine is being checked until agency takes it as the node; and takes it away once the question naming it and the app
// has been answered. Each is read at a desk's width and a phone's, with nothing wider than the window. The test console
// stands no jake hub, so the section's own calls are answered here.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const MEMBER = { name: "pair-member", password: "fixture-password-3080" };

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

async function contextFor(width: number, height: number, scheme: "light" | "dark", signedIn: boolean): Promise<BrowserContext> {
  const context = await browser!.newContext({ viewport: { width, height }, colorScheme: scheme, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([
    { name: "nuxt-color-mode", value: scheme, url: origin! },
    ...(signedIn ? [{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }] : [])
  ]);

  return context;
}

async function standing(page: Page): Promise<void> {
  await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false, null, { timeout: 30_000 });
}

// How far the page's widest box stands past the window.
async function overflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

describe.skipIf(!origin || !touchReady())("the settings' machine section", () => {
  for (const [width, height] of [[1280, 900], [360, 780]] as const) {
    test(`the settings list the reader's machine, and say none where there is none, at ${width}px`, async () => {
      const context = await contextFor(width, height, "light", true);

      try {
        const page = await context.newPage();
        // Named as the system names a person's machines: their account's mark, and a later PC's own mark after it. A node
        // its organisation named stands among them under that name.
        const designations = [
          { node: "u9-1a2b3c4d", label: "u9-1a2b3c4d", attached: true, own: true, coOwned: false, default: false },
          { node: "office-3", label: "meeting-room-pc", attached: false, own: false, coOwned: true, default: false }
        ];
        const machine = { agent: "u9", node: "u9", coOwned: true, attached: true, kind: "desktop", boundAt: Date.UTC(2026, 10, 18, 2, 47), left: false, default: true, nodeSettled: true, designations };

        await page.route(/\/api\/me\/machine$/, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(machine) }));

        // Opened where the pairing page leads, at an address the member may not open, the key goes along to their home.
        await page.goto(`${origin}/rooms?settings=machine`, { waitUntil: "load" });
        await standing(page);
        const section = page.locator("[data-machines]");

        // The reader's PC is My PC, never the code the system named it by, on the row and among the default's choices.
        await section.locator('[data-pair="name"]').getByText(wording("machines.label.own_pc"), { exact: true }).waitFor({ timeout: 30_000 });
        expect(await section.innerText()).not.toMatch(/\bu9\b|u9-/);
        await page.locator("[data-machine-default] button").first().click();

        const choices = await page.getByRole("option").allInnerTexts();

        expect(choices.map((one) => one.trim())).toEqual([wording("machines.label.own_pc"), wording("machines.label.own_pc_numbered", { number: "2" }), "meeting-room-pc"]);
        await page.keyboard.press("Escape");
        await section.locator('[data-pair="name"]').getByText(wording("machines.label.co_owned"), { exact: true }).waitFor();
        await section.locator('[data-pair="state"]').getByText(wording("machines.status.attached"), { exact: true }).waitFor();
        expect(await section.locator('[data-pair="kind"]').textContent()).toBe(wording("machines.label.desktop"));
        expect(await section.locator('[data-pair="bound"]').textContent()).not.toBe(wording("common.label.no_record"));
        expect(await overflow(page)).toBeLessThanOrEqual(0);

        // A PC the desktop app connected is named by its node's label, the PC's own name, here and among the choices.
        await page.unroute(/\/api\/me\/machine$/);
        await page.route(/\/api\/me\/machine$/, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ...machine, label: "OFFICE-PC" }) }));
        await page.goto(`${origin}/rooms?settings=machine`, { waitUntil: "load" });
        await standing(page);
        await section.locator('[data-pair="name"]').getByText("OFFICE-PC", { exact: true }).waitFor({ timeout: 30_000 });
        await page.locator("[data-machine-default] button").first().click();
        expect((await page.getByRole("option").allInnerTexts()).map((one) => one.trim())).toEqual(["OFFICE-PC", wording("machines.label.own_pc"), "meeting-room-pc"]);
        await page.keyboard.press("Escape");

        // The member is connected to no machine, which the console's own route reads from the account service.
        await page.unroute(/\/api\/me\/machine$/);
        await page.goto(`${origin}/rooms?settings=machine`, { waitUntil: "load" });
        await standing(page);
        await page.locator("[data-machines-none]").getByText(wording("machines.label.none"), { exact: true }).waitFor({ timeout: 30_000 });
        await page.getByRole("link", { name: wording("machines.action.desktop"), exact: true }).waitFor();
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`the settings say the machine is being checked until agency takes it as the node, at ${width}px`, async () => {
      const context = await contextFor(width, height, "light", true);

      try {
        const page = await context.newPage();
        const machine = { agent: "u9", node: "node-u9", coOwned: false, attached: true, kind: "installed", boundAt: Date.UTC(2026, 10, 18, 2, 47), left: false, default: true, designations: [] };
        let reads = 0;

        // The node service lists the machine late: agency's record names it from the third read on.
        await page.route(/\/api\/me\/machine$/, (route) => {
          reads += 1;

          return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ...machine, nodeSettled: reads >= 3 }) });
        });
        await page.goto(`${origin}/rooms?settings=machine`, { waitUntil: "load" });
        await standing(page);
        const state = page.locator("[data-machines] [data-pair=\"state\"]");

        await state.getByText(wording("machines.status.settling"), { exact: true }).waitFor({ timeout: 30_000 });
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        // Read again on its own while it is being checked, it says connected once agency's record names it.
        await state.getByText(wording("machines.status.attached"), { exact: true }).waitFor({ timeout: 20_000 });
        expect(reads).toBe(3);
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`the reader takes their own machine away, asked first with the machine and the app, at ${width}px`, async () => {
      const context = await contextFor(width, height, "light", true);

      try {
        const page = await context.newPage();
        let machine: Record<string, unknown> = { agent: "u9", coOwned: false, attached: true, kind: "desktop", left: false, default: true, designations: [] };
        let removals = 0;

        await page.route(/\/api\/me\/machine$/, (route) => {
          if (route.request().method() === "DELETE") {
            removals += 1;
            machine = { coOwned: false, default: false, attached: false, left: false, designations: [] };

            return route.fulfill({ status: 204 });
          }

          return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(machine) });
        });

        await page.goto(`${origin}/rooms?settings=machine`, { waitUntil: "load" });
        await standing(page);
        const row = page.locator("[data-machine-unbind]");

        await row.getByText(wording("machines.action.unbind"), { exact: true }).waitFor({ timeout: 30_000 });
        const press = row.getByRole("button", { name: wording("machines.action.unbind_confirm"), exact: true });

        // Asked on the row, the question names the machine and the app; the way out closes it and takes nothing.
        await press.click();
        const question = row.locator("[data-machine-unbind-ask]");

        await question.getByText(wording("machines.title.unbind", { name: wording("machines.label.own_pc") }), { exact: true }).waitFor();
        expect(await row.innerText()).not.toMatch(/\bu9\b/);
        expect(await question.getAttribute("aria-label")).toBe(wording("machines.title.unbind", { name: wording("machines.label.own_pc") }));
        expect(await question.textContent()).toContain(wording("machines.message.unbind_desktop"));
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        await question.getByRole("button", { name: wording("common.action.cancel"), exact: true }).click();
        await question.waitFor({ state: "detached" });
        expect(removals).toBe(0);

        await press.click();
        await question.locator("[data-machine-unbind-confirm]").click();

        await page.locator("[data-machines-none]").getByText(wording("machines.label.none"), { exact: true }).waitFor({ timeout: 20_000 });
        expect(removals).toBe(1);
        expect(await row.count()).toBe(0);

        // The member reaches the console's own route, its scope and the account service behind it: connected to no
        // machine in the test console, they are told so in the section's words rather than answered as if nothing
        // stood there.
        await page.unroute(/\/api\/me\/machine$/);
        const real = await page.request.delete(`${origin}/api/me/machine`);

        expect(real.status()).toBe(404);
        expect(((await real.json()) as { message?: string }).message).toBe(wording("machines.error.none_bound"));
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
