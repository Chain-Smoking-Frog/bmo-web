import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, BrowserContext, Locator, Page } from "playwright-core";

// A person who made their account and never connected their PC, reached from the organisation screen (docs/web.md,
// 「Organisation settings」, the machine dialog and the invitations tab): the administrator enters the code the person's desktop
// app shows in the machine dialog, the dialog waits for the app and its code field leaves once the app attaches; and
// the invitation of an account that waits for its machine stays in the invitations tab, marked so, its link made anew
// once asked and the new one's words copied. Read at a desk's width and a phone's, each press landing on what it
// names.
//
// It drives the console tests/support/browser-console.ts stands up, signed in as its administrator; the machine, its
// pairing and the invitations are answered in the browser, so no machine hub is asked. The suite stands up no console,
// so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "copy-marks", password: "fixture-password-3291" };
const RUN = Date.now().toString(36);
const SIZES = [[1280, 900, false], [412, 915, true]] as const;
const CODE = "K7PQ-M3XZ";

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
  unit = (await call<{ id: number }>("/api/organization/units", "POST", { name: `pair-company-${RUN}`, parent: null })).id;
  user = (await call<{ user: string; name: string }[]>("/api/users", "GET")).find((one) => one.name === ACCOUNT.name)!.user;
  await call(`/api/organization/users/${encodeURIComponent(user)}/unit`, "PUT", { unit });

  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

async function signedContext(width: number, height: number, phone: boolean): Promise<BrowserContext> {
  const context = await browser!.newContext({
    viewport: { width, height },
    isMobile: phone,
    hasTouch: phone,
    locale: "ko-KR",
    serviceWorkers: "block",
    reducedMotion: "reduce",
    permissions: ["clipboard-read", "clipboard-write"]
  });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

  return context;
}

async function standing(page: Page): Promise<void> {
  await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false, null, { timeout: 30_000 });
}

// Pressed as the reader's hand presses it, once nothing stands over its centre.
async function press(page: Page, target: Locator, phone: boolean): Promise<void> {
  await target.waitFor({ timeout: 15_000 });
  await target.scrollIntoViewIfNeeded();

  const box = (await target.boundingBox())!;
  const centre = [box.x + box.width / 2, box.y + box.height / 2] as const;

  expect(await target.evaluate((element, [x, y]) => element.contains(document.elementFromPoint(x, y)), centre)).toBe(true);

  if (phone) await target.tap();
  else await target.click();
}

describe.skipIf(!origin || !touchReady())("a person who never connected their PC, from the organisation screen", () => {
  for (const [width, height, phone] of SIZES) {
    test(`the administrator connects their PC by the code their app shows, at ${width}px`, async () => {
      const context = await signedContext(width, height, phone);
      const node = new RegExp(`/api/organization/users/${encodeURIComponent(user)}/node(/proof|/pair)?$`);
      const paired: unknown[] = [];
      let attached = false;

      await context.route(node, async (route) => {
        const request = route.request();

        if (request.url().endsWith("/pair")) {
          paired.push(request.postDataJSON());

          return await route.fulfill({ json: { machine: "machine-a" } });
        }
        // The app attaches at the proof after its pairing was approved.
        if (request.url().endsWith("/proof")) attached = paired.length > 0;

        return await route.fulfill({ json: { agent: "machine-a", attached, active: attached, left: false, coOwned: false, default: true, designations: [] } });
      });

      const page = await context.newPage();

      try {
        await page.goto(`${origin}/organization?unit=${unit}`, { waitUntil: "load" });
        await standing(page);
        await press(page, page.locator(`[data-member-row="${user}"] [data-member-marks] button`).first(), phone);

        const field = page.locator("[data-machine-app-code-input]");

        await field.waitFor({ timeout: 20_000 });

        // The connect button stands beside the code's box on its line, and the field's line under both.
        const placed = await page.evaluate(() => {
          const input = document.querySelector("[data-machine-app-code-input]")!.getBoundingClientRect();
          const button = document.querySelector("[data-machine-app-connect]")!.getBoundingClientRect();
          const help = document.querySelector("[data-machine-app-code] [data-slot=help]")!.getBoundingClientRect();

          return { top: Math.abs(button.top - input.top), beside: button.left >= input.right, under: Math.round(help.top - Math.max(input.bottom, button.bottom)) };
        });

        expect(placed.top).toBeLessThanOrEqual(1);
        expect(placed.beside).toBe(true);
        expect(placed.under).toBe(8);
        await field.fill(CODE.toLowerCase());
        await press(page, page.locator("[data-machine-app-connect]"), phone);
        await page.locator("[data-machine-app-paired]").getByText(wording("organization.status.app_paired"), { exact: true }).waitFor({ timeout: 10_000 });
        expect(paired).toEqual([{ code: CODE.toLowerCase() }]);

        // Asked after every few seconds, the app attaches and the code field leaves.
        await page.locator("[data-machine-app-code]").waitFor({ state: "detached", timeout: 20_000 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`a waiting invitation stays listed and its link is made anew once asked, at ${width}px`, async () => {
      const context = await signedContext(width, height, phone);
      const waiting = {
        token: `waiting-${RUN}-${width}`,
        fullName: "person-a",
        head: false,
        expiresAt: 1,
        state: "waiting",
        company: { id: unit, name: `pair-company-${RUN}` },
        unit: { id: unit, name: `pair-company-${RUN}` }
      };
      const renewed = { ...waiting, token: `renewed-${RUN}-${width}`, expiresAt: Date.now() + 3_600_000 };
      let renewals = 0;

      await context.route(/\/api\/invites$/, async (route) => (route.request().method() === "GET" ? await route.fulfill({ json: [waiting] }) : await route.continue()));
      await context.route(new RegExp(`/api/invites/${waiting.token}/renewal$`), async (route) => {
        renewals += 1;

        return await route.fulfill({ json: renewed });
      });

      const page = await context.newPage();

      try {
        await page.goto(`${origin}/organization?company=${unit}&tab=invites`, { waitUntil: "load" });
        await standing(page);

        const row = page.locator("[data-invite][data-invite-waiting]");

        await row.getByText(wording("invites.label.waiting"), { exact: true }).waitFor({ timeout: 20_000 });
        expect(await page.locator("[data-invite-drop]").count()).toBe(0);

        await press(page, row.locator("[data-invite-renew]"), phone);

        const asked = page.getByRole("dialog");

        await asked.getByText(wording("invites.message.renew_ask"), { exact: true }).waitFor({ timeout: 10_000 });
        await press(page, asked.getByRole("button", { name: wording("invites.action.renew"), exact: true }), phone);
        await row.locator("[data-invite-copy]").getByText(wording("invites.status.copied"), { exact: true }).or(row.locator(`[aria-label="${wording("invites.status.copied")}"]`)).first().waitFor({ timeout: 10_000 });
        expect(renewals).toBe(1);

        const copied = await page.evaluate(() => navigator.clipboard.readText());

        expect(copied).toContain(`/join/${renewed.token}`);
        expect(copied).not.toContain(waiting.token);
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
