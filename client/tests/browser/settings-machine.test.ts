import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, BrowserContext, Page, Route } from "playwright-core";

// The settings' machine section (docs/web.md, 「Settings」, the machine section): it lists the reader's machines, each
// by its node's label, the PC's own name, or as My PC where it carries only the system's name, with the host and what
// the PC is under it, or says there are none; says the machine is being checked until agency takes it as the node;
// marks a node the default, gives the reader's own PC another name and takes a line away once the question naming it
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
    test(`the settings list the reader's machines with their host and PC, and say none where there is none, at ${width}px`, async () => {
      const context = await contextFor(width, height, "light", true);

      try {
        const page = await context.newPage();
        // Named as the system names a person's machines: their account's mark, and a later PC's own mark after it. A node
        // its organisation named stands among them under that name.
        const designations = [
          { node: "u9-1a2b3c4d", label: "u9-1a2b3c4d", attached: true, mine: true, own: true, coOwned: false, default: false },
          { node: "office-3", label: "meeting-room-pc", attached: false, mine: false, own: false, coOwned: true, default: false }
        ];
        const machine = { agent: "u9", node: "u9", mine: true, coOwned: true, attached: true, kind: "desktop", boundAt: Date.UTC(2026, 10, 18, 2, 47), left: false, default: true, nodeSettled: true, designations };
        const facts = {
          u9: { host: "desk-host", os: "Ubuntu 24.04", cpu: "Chip 9", threads: 16, memoryKb: 33_554_432 },
          "u9-1a2b3c4d": { host: "laptop-host", os: "Windows 11", cpu: null, threads: null, memoryKb: null }
        };

        await page.route(/\/api\/me\/machine$/, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(machine) }));
        await page.route(/\/api\/me\/machine\/facts$/, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(facts) }));

        // Opened where the pairing page leads, at an address the member may not open, the key goes along to their home.
        await page.goto(`${origin}/rooms?settings=machine`, { waitUntil: "load" });
        await standing(page);
        const section = page.locator("[data-machines]");
        const rows = section.locator("tr, li").filter({ has: page.locator("[data-machine-row]") });

        // The reader's PC is My PC, never the code the system named it by; the bound one first, the rest numbered after.
        await rows.first().locator("[data-machine-name]").getByText(wording("machines.label.own_pc"), { exact: true }).waitFor({ timeout: 30_000 });
        expect(await rows.locator("[data-machine-name]").allInnerTexts()).toEqual([wording("machines.label.own_pc"), wording("machines.label.own_pc_numbered", { number: "2" }), "meeting-room-pc"]);
        expect(await section.innerText()).not.toMatch(/\bu9\b|u9-/);

        // The machines are a list, not a choice: no select stands in the section.
        expect(await section.getByRole("combobox").count()).toBe(0);

        // Each line says its host and what its PC is, where a reading says it, and the memory in its own unit.
        const bound = rows.filter({ has: page.locator("[data-machine-bound]") });
        const line = (await bound.locator("[data-machine-facts]").textContent())!;

        expect(line).toContain(`desk-host · Ubuntu 24.04 · Chip 9 · ${wording("hardware.label.threads", { n: "16" })} · 32.0 GB`);
        expect(line).toContain(wording("machines.label.bound_at"));
        expect(await rows.nth(1).locator("[data-machine-facts]").textContent()).toBe("laptop-host · Windows 11");
        expect(await rows.nth(2).locator("[data-machine-facts]").count()).toBe(0);

        // The marks: the default and the co-owned one, the connection and how the bound machine is connected.
        await bound.locator("[data-machine-default-state]").getByText(wording("machines.label.default_node"), { exact: true }).waitFor();
        await bound.getByText(wording("machines.label.co_owned"), { exact: true }).waitFor();
        await bound.locator('[data-machine-state="attached"]').getByText(wording("machines.status.attached"), { exact: true }).waitFor();
        expect(await bound.locator("[data-machine-kind]").textContent()).toBe(wording("machines.label.desktop"));
        await rows.nth(2).locator('[data-machine-state="waiting"]').waitFor();

        // What each line offers: the default holds no button to mark it; a PC of the reader's own may be renamed, a node
        // that is not may not; every line may be taken away.
        expect(await bound.locator("[data-machine-make-default]").count()).toBe(0);
        expect(await bound.locator("[data-machine-rename]").count()).toBe(1);
        expect(await rows.nth(1).locator("[data-machine-make-default]").count()).toBe(1);
        expect(await rows.nth(1).locator("[data-machine-rename]").count()).toBe(1);
        expect(await rows.nth(2).locator("[data-machine-make-default]").count()).toBe(1);
        expect(await rows.nth(2).locator("[data-machine-rename]").count()).toBe(0);
        expect(await rows.locator("[data-machine-disconnect]").count()).toBe(3);
        expect(await overflow(page)).toBeLessThanOrEqual(0);

        // A PC the desktop app connected is named by its node's label, the PC's own name.
        await page.unroute(/\/api\/me\/machine$/);
        await page.route(/\/api\/me\/machine$/, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ...machine, label: "OFFICE-PC" }) }));
        await page.goto(`${origin}/rooms?settings=machine`, { waitUntil: "load" });
        await standing(page);
        await section.locator("[data-machine-bound] [data-machine-name]").getByText("OFFICE-PC", { exact: true }).waitFor({ timeout: 30_000 });
        expect(await rows.locator("[data-machine-name]").allInnerTexts()).toEqual(["OFFICE-PC", wording("machines.label.own_pc"), "meeting-room-pc"]);

        // Nodes beside no bound machine are listed all the same.
        await page.unroute(/\/api\/me\/machine$/);
        await page.route(/\/api\/me\/machine$/, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ coOwned: false, default: false, attached: false, left: false, mine: false, node: null, designations: [designations[1]] }) }));
        await page.goto(`${origin}/rooms?settings=machine`, { waitUntil: "load" });
        await standing(page);
        await rows.first().locator("[data-machine-name]").getByText("meeting-room-pc", { exact: true }).waitFor({ timeout: 30_000 });
        expect(await rows.count()).toBe(1);
        expect(await section.locator("[data-machines-none]").count()).toBe(0);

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
        const machine = { agent: "u9", node: "node-u9", mine: true, coOwned: false, attached: true, kind: "installed", boundAt: Date.UTC(2026, 10, 18, 2, 47), left: false, default: true, designations: [] };
        let reads = 0;

        // The node service lists the machine late: agency's record names it from the third read on.
        await page.route(/\/api\/me\/machine$/, (route) => {
          reads += 1;

          return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ...machine, nodeSettled: reads >= 3 }) });
        });
        await page.goto(`${origin}/rooms?settings=machine`, { waitUntil: "load" });
        await standing(page);
        const state = page.locator("[data-machines] [data-machine-bound] [data-machine-state]");

        await state.getByText(wording("machines.status.settling"), { exact: true }).waitFor({ timeout: 30_000 });
        // Not yet a node of agency's, it can be neither marked the default nor renamed.
        const boundLine = page.locator("tr, li").filter({ has: page.locator("[data-machine-bound]") });

        expect(await boundLine.locator("[data-machine-make-default], [data-machine-rename]").count()).toBe(0);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        // Read again on its own while it is being checked, it says connected once agency's record names it.
        await state.getByText(wording("machines.status.attached"), { exact: true }).waitFor({ timeout: 20_000 });
        expect(reads).toBe(3);
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`the reader marks a node the default, gives their own PC another name and takes a node away, at ${width}px`, async () => {
      const context = await contextFor(width, height, "light", true);

      try {
        const page = await context.newPage();
        const designations = [
          { node: "node-b", label: "node-b", attached: true, mine: true, own: false, coOwned: false, default: false },
          { node: "salaryman", label: "salaryman", attached: true, mine: false, own: false, coOwned: true, default: false }
        ];
        const machine = () => ({ agent: "u9", node: "node-a", label: "Desk PC", mine: true, coOwned: false, attached: true, kind: "installed", left: false, default: designations.every((one) => !one.default), nodeSettled: true, designations });
        const calls: string[] = [];
        const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

        await page.route(/\/api\/me\/machine$/, (route) => json(route, machine()));
        await page.route(/\/api\/me\/machine\/facts$/, (route) => json(route, {}));
        await page.route(/\/api\/me\/machine\/nodes\/[^/]+(\/default|\/label)?$/, (route) => {
          const request = route.request();
          const [, node, what] = /nodes\/([^/]+)(\/\w+)?$/.exec(new URL(request.url()).pathname)!;
          const found = designations.find((one) => one.node === node);

          calls.push(`${request.method()} ${node}${what ?? ""}`);
          if (what === "/default") for (const one of designations) one.default = one.node === node;
          if (what === "/label" && found !== undefined) {
            if ((request.postDataJSON() as { label: string }).label === "Taken") return json(route, { statusCode: 409, message: wording("machines.error.node_name_taken") }, 409);
            found.label = (request.postDataJSON() as { label: string }).label;
          }
          if (request.method() === "DELETE") designations.splice(designations.findIndex((one) => one.node === node), 1);

          return json(route, machine());
        });
        await page.goto(`${origin}/rooms?settings=machine`, { waitUntil: "load" });
        await standing(page);
        const section = page.locator("[data-machines]");
        const lineOf = (node: string) => section.locator("tr, li").filter({ has: page.locator(`[data-machine-row="${node}"]`) });
        const second = lineOf("node-b");

        await second.waitFor({ timeout: 30_000 });

        // Marked the default at once: its line says so and holds no button for it, the bound one's now holds one.
        await second.locator("[data-machine-make-default]").click();
        await second.locator("[data-machine-default-state]").waitFor({ timeout: 10_000 });
        expect(await second.locator("[data-machine-make-default]").count()).toBe(0);
        expect(await lineOf("node-a").locator("[data-machine-make-default]").count()).toBe(1);

        // Renamed in a dialog, the name it has now ready to change; a name another node holds is refused in it.
        await second.locator("[data-machine-rename]").click();
        const input = page.locator("[data-machine-rename-input]");

        expect(await input.inputValue()).toBe("node-b");
        await input.fill("Taken");
        await page.locator("[data-machine-rename-save]").click();
        await page.locator("[data-machine-rename-failure]").getByText(wording("machines.error.node_name_taken"), { exact: true }).waitFor({ timeout: 10_000 });
        await input.fill("Laptop");
        await page.locator("[data-machine-rename-save]").click();
        await input.waitFor({ state: "detached", timeout: 10_000 });
        await second.locator("[data-machine-name]").getByText("Laptop", { exact: true }).waitFor({ timeout: 10_000 });
        expect(await overflow(page)).toBeLessThanOrEqual(0);

        // A node that is not the reader's own has no rename.
        expect(await lineOf("salaryman").locator("[data-machine-rename]").count()).toBe(0);

        // Taken away once the question naming it is answered; the way out closes it and takes nothing.
        const away = lineOf("salaryman");
        const question = page.getByRole("dialog").filter({ hasText: wording("machines.title.unbind", { name: "salaryman" }) });

        await away.locator("[data-machine-disconnect]").click();
        await question.waitFor();
        expect(await question.textContent()).toContain(wording("machines.message.disconnect_other").split("\n")[0]!);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        await question.getByRole("button", { name: wording("common.action.cancel"), exact: true }).click();
        await question.waitFor({ state: "detached" });
        expect(calls.some((one) => one.startsWith("DELETE"))).toBe(false);

        await away.locator("[data-machine-disconnect]").click();
        await question.getByRole("button", { name: wording("organization.action.undesignate"), exact: true }).click();
        await away.waitFor({ state: "detached", timeout: 10_000 });
        expect(calls.filter((one) => one.startsWith("DELETE"))).toEqual(["DELETE salaryman"]);

        // A PC of the reader's own is asked about with the PC told to leave.
        await second.locator("[data-machine-disconnect]").click();
        await page.getByRole("dialog").filter({ hasText: wording("machines.message.disconnect_own").split("\n")[0]! }).waitFor();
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
        const row = page.locator("tr, li").filter({ has: page.locator("[data-machine-bound]") });

        await row.locator("[data-machine-name]").getByText(wording("machines.label.own_pc"), { exact: true }).waitFor({ timeout: 30_000 });
        const press = row.locator("[data-machine-disconnect]");
        const title = wording("machines.title.unbind", { name: wording("machines.label.own_pc") });
        const question = page.getByRole("dialog").filter({ hasText: title });

        // The question names the machine and the app; the way out closes it and takes nothing.
        await press.click();
        await question.waitFor();
        expect(await row.innerText()).not.toMatch(/\bu9\b/);
        expect(await question.textContent()).toContain(wording("machines.message.unbind_desktop"));
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        await question.getByRole("button", { name: wording("common.action.cancel"), exact: true }).click();
        await question.waitFor({ state: "detached" });
        expect(removals).toBe(0);

        await press.click();
        await question.getByRole("button", { name: wording("machines.action.unbind_confirm"), exact: true }).click();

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
