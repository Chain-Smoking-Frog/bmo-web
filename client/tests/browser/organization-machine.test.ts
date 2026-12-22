import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, Locator, Page } from "playwright-core";

// Taking a person's machine away in the organisation's machine dialog (docs/web.md, 「System and organisation」, the people's
// machine mark): asked where its button stands, as a step the dialog's foot grows rather than a second dialog over it,
// the question naming the machine and what becomes of it, wrapping at word boundaries as the dialog's other lines do,
// the keyboard's place handed to the way out and back, and a mouse press drawing no ring. The way out takes nothing;
// the way through takes the machine away in one call. Each is read at a desk's width and a phone's, with nothing
// wider than the window.
//
// The further machines the account is designated onto stand under it: one added by its name from a field stretched
// across its row with its add button at the row's right end, its label on one line, each marked the default node by its
// own icon button, the mark moving off the bound machine, and each taken off by its own icon button. A machine is named
// by its node's name, which agency's records hold, and shown by the node service's label where it gives one.
//
// It drives the console tests/support/browser-console.ts stands up, signed in as its administrator; the machine is
// answered in the browser, so no machine hub is asked. The suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "machine-unbind", password: "fixture-password-3583" };
const RUN = Date.now().toString(36);
const MACHINE = "machine-a";

let browser: Browser | null = null;
let cookie = "";
let user = "";
let unit = 0;

async function call<T>(path: string, method: string, body?: unknown): Promise<T> {
  const answer = await fetch(`${origin}${path}`, { method, headers: { cookie, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

  expect({ path, ok: answer.ok }).toEqual({ path, ok: true });

  return (answer.status === 204 ? null : await answer.json().catch(() => null)) as T;
}

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ACCOUNT) });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;

  // A company of this run with the account standing in it, whose row opens the account's machine dialog.
  unit = (await call<{ id: number }>("/api/organization/units", "POST", { name: `unbind-company-${RUN}`, parent: null })).id;
  user = (await call<{ user: string; name: string }[]>("/api/users", "GET")).find((one) => one.name === ACCOUNT.name)!.user;
  await call(`/api/organization/users/${encodeURIComponent(user)}/unit`, "PUT", { unit });

  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

async function standing(page: Page): Promise<void> {
  await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false, null, { timeout: 30_000 });
}

// How far the page's widest box stands past the window.
async function overflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

// Whether the control holds the keyboard's place, and whether it draws the ring there.
async function focusOf(control: Locator): Promise<{ focused: boolean; ring: boolean }> {
  return control.evaluate((one) => ({ focused: document.activeElement === one, ring: one.matches(":focus-visible") }));
}

describe.skipIf(!origin || !touchReady())("taking a person's machine away in the organisation's machine dialog", () => {
  for (const width of [1280, 360] as const) {
    test(`the question stands where its button does, at ${width}px`, async () => {
      const context = await browser!.newContext({ viewport: { width, height: 900 }, serviceWorkers: "block", reducedMotion: "reduce" });
      const at = cookie.indexOf("=");

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

      try {
        let machine: Record<string, unknown> = { agent: MACHINE, attached: true, kind: "desktop", left: false, node: "node-a", coOwned: false, default: true, nodeSettled: true, designations: [] };
        let removals = 0;

        await context.route(new RegExp(`/api/organization/users/${encodeURIComponent(user)}/node$`), async (route) => {
          if (route.request().method() === "DELETE") {
            removals += 1;
            machine = { agent: null, attached: false, left: false, node: null, coOwned: false, default: false, designations: [] };

            return await route.fulfill({ status: 204 });
          }

          return await route.fulfill({ json: machine });
        });

        const page = await context.newPage();

        await page.goto(`${origin}/organization?tab=unit-members&unit=${unit}`, { waitUntil: "load" });
        await standing(page);
        await page.locator(`:is(tr, li):has([data-member-row="${user}"]) [data-member-marks] button`).first().click();

        const dialog = page.getByRole("dialog");
        const press = dialog.locator("[data-machine-unbind]");
        const question = dialog.locator("[data-machine-unbind-ask]");
        const cancel = question.getByRole("button", { name: wording("common.action.cancel"), exact: true });

        await press.waitFor({ timeout: 20_000 });

        // Opened by the mouse, the way out holds the place with no ring, and pressed it takes nothing and hands the
        // place back to the button, still with no ring.
        await press.click();
        await question.waitFor();
        expect(await focusOf(cancel)).toEqual({ focused: true, ring: false });
        await cancel.click();
        await question.waitFor({ state: "detached" });
        expect(await focusOf(press)).toEqual({ focused: true, ring: false });
        expect(removals).toBe(0);

        // Reached and opened from the keyboard, the question takes the foot alone and hands its place to the way out,
        // ringed; closed from it, the place goes back to the button, ringed again.
        await press.focus();
        await page.keyboard.press("Tab");
        await page.keyboard.press("Shift+Tab");
        expect(await focusOf(press)).toEqual({ focused: true, ring: true });
        await page.keyboard.press("Enter");
        await question.getByText(wording("organization.title.unbind", { name: MACHINE }), { exact: true }).waitFor();
        expect(await question.locator(".font-mono").textContent()).toBe(MACHINE);
        expect(await question.textContent()).toContain(wording("organization.message.unbind"));
        expect(await question.textContent()).toContain(wording("machines.message.unbind_desktop"));
        expect(await dialog.locator("[data-machine-co-own]").count()).toBe(0);
        expect(await question.locator("p").evaluateAll((lines) => lines.map((line) => getComputedStyle(line).wordBreak))).toEqual(["keep-all", "keep-all"]);
        expect(await dialog.getByText(wording("organization.label.machine_co_owned_help"), { exact: true }).evaluate((line) => getComputedStyle(line).wordBreak)).toBe("keep-all");
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        expect(await focusOf(cancel)).toEqual({ focused: true, ring: true });
        await page.keyboard.press("Enter");
        await question.waitFor({ state: "detached" });
        expect(await focusOf(press)).toEqual({ focused: true, ring: true });
        expect(removals).toBe(0);

        // A press on the dialog's own words puts the mouse back in hand before the way through is pressed.
        await dialog.locator("[data-machine]").click();

        // The way through takes the machine away in one call, and the dialog says it holds none.
        await press.click();
        await question.locator("[data-machine-unbind-confirm]").click();
        await dialog.getByText(wording("organization.label.machine_none"), { exact: true }).waitFor({ timeout: 20_000 });
        expect(removals).toBe(1);
        expect(await press.count()).toBe(0);
        expect(await focusOf(dialog.getByRole("button", { name: wording("organization.action.bind"), exact: true }))).toEqual({ focused: true, ring: false });
      } finally {
        await context.close();
      }
    }, 120_000);
  }

  for (const width of [1280, 360] as const) {
    test(`a further machine is designated by its name and taken off by its own button, at ${width}px`, async () => {
      const context = await browser!.newContext({ viewport: { width, height: 900 }, serviceWorkers: "block", reducedMotion: "reduce" });
      const at = cookie.indexOf("=");

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

      try {
        const designations: { node: string; label: string | null; attached: boolean; own: boolean; coOwned: boolean; default: boolean }[] = [];
        const machine = () => ({ agent: MACHINE, attached: true, kind: "desktop", left: false, node: "node-a", coOwned: false, default: designations.every((one) => !one.default), nodeSettled: true, designations });
        const asks: string[] = [];

        await context.route(new RegExp(`/api/organization/users/${encodeURIComponent(user)}/node$`), (route) => route.fulfill({ json: machine() }));
        await context.route(new RegExp(`/api/organization/users/${encodeURIComponent(user)}/nodes/[^/]+$`), async (route) => {
          const node = decodeURIComponent(new URL(route.request().url()).pathname.split("/").pop()!);

          asks.push(`${route.request().method()} ${node}`);
          if (route.request().method() === "DELETE") {
            designations.splice(designations.findIndex((one) => one.node === node), 1);

            return await route.fulfill({ status: 204 });
          }
          designations.push({ node, label: null, attached: true, own: false, coOwned: true, default: false });

          return await route.fulfill({ json: machine() });
        });
        await context.route(new RegExp(`/api/organization/users/${encodeURIComponent(user)}/nodes/[^/]+/default$`), async (route) => {
          const node = decodeURIComponent(new URL(route.request().url()).pathname.split("/").at(-2)!);

          asks.push(`${route.request().method()} default ${node}`);
          for (const one of designations) one.default = one.node === node;

          return await route.fulfill({ json: machine() });
        });

        const page = await context.newPage();

        await page.goto(`${origin}/organization?tab=unit-members&unit=${unit}`, { waitUntil: "load" });
        await standing(page);
        await page.locator(`:is(tr, li):has([data-member-row="${user}"]) [data-member-marks] button`).first().click();

        const dialog = page.getByRole("dialog");
        const section = dialog.locator("[data-designations]");
        const field = section.locator("[data-designation-name]");
        const add = section.locator("[data-designation-add]");

        await dialog.getByRole("tab", { name: wording("common.label.tab_designations"), exact: true }).click();
        await section.getByText(wording("organization.label.designation_none"), { exact: true }).waitFor({ timeout: 20_000 });
        expect(await add.isDisabled()).toBe(true);

        await field.fill("desk-team");
        await add.click();
        await section.locator("[data-designation]").getByText("desk-team", { exact: true }).waitFor();
        expect(asks).toEqual(["PUT desk-team"]);
        expect(await field.inputValue()).toBe("");

        // The field takes the row and the add button stands at its right end, its label on one line as tall as the field.
        const row = await add.evaluate((button) => button.parentElement!.getBoundingClientRect().right);
        const box = await add.boundingBox();
        const fieldBox = await field.boundingBox();

        expect(Math.round(box!.x + box!.width)).toBe(Math.round(row));
        expect(fieldBox!.width).toBeGreaterThan(box!.width);
        expect(box!.height).toBeLessThanOrEqual(fieldBox!.height);
        expect(await overflow(page)).toBeLessThanOrEqual(0);

        // The bound machine is the default node; the designation's own button marks it the default in its place.
        const tabOf = (name: "tab_machine" | "tab_designations") => dialog.getByRole("tab", { name: wording(`common.label.${name}`), exact: true });

        await tabOf("tab_machine").click();
        await dialog.locator("[data-machine] [data-default-state]").waitFor();
        await tabOf("tab_designations").click();
        await section.locator("button[data-designation-default]").click();
        await section.locator("[data-designation] [data-default-state]").getByText(wording("organization.status.default_node"), { exact: true }).waitFor();
        expect(await dialog.locator("[data-machine] [data-default-state]").count()).toBe(0);
        expect(asks).toEqual(["PUT desk-team", "PUT default desk-team"]);

        // Taken off by its own button, named by what it does.
        const remove = section.locator("button[data-designation-remove]");

        expect(await remove.getAttribute("aria-label")).toBe(wording("organization.action.undesignate"));
        expect(Math.round((await remove.boundingBox())!.x + (await remove.boundingBox())!.width)).toBe(Math.round(row));
        await remove.click();
        await section.getByText(wording("organization.label.designation_none"), { exact: true }).waitFor();
        expect(asks).toEqual(["PUT desk-team", "PUT default desk-team", "DELETE desk-team"]);

        // A name typed and taken back closes with nothing asked; one left in asks first, and the way back keeps it.
        const discard = page.getByRole("button", { name: wording("common.action.discard"), exact: true });

        await field.fill("desk-next");
        await field.fill("");
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "hidden", timeout: 10_000 });
        expect(await discard.count()).toBe(0);
        await page.locator(`:is(tr, li):has([data-member-row="${user}"]) [data-member-marks] button`).first().click();
        await tabOf("tab_designations").click({ timeout: 20_000 });
        await field.waitFor({ timeout: 20_000 });
        await field.fill("desk-next");
        await page.keyboard.press("Escape");
        await discard.waitFor({ timeout: 10_000 });
        await page.getByRole("button", { name: wording("common.action.cancel"), exact: true }).last().click();
        await discard.waitFor({ state: "hidden", timeout: 10_000 });
        expect(await field.inputValue()).toBe("desk-next");
        await page.keyboard.press("Escape");
        await discard.click();
        await dialog.waitFor({ state: "hidden", timeout: 10_000 });
        expect(asks).toEqual(["PUT desk-team", "PUT default desk-team", "DELETE desk-team"]);
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
