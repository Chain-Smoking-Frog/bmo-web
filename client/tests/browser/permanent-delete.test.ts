import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, Page } from "playwright-core";

// The platform administrator's permanent delete of a person (docs/web.md, the organisation screen's permanent delete):
// it runs only once the person's name is typed exactly, and a member the tree editing rule does not let is offered none.
// It drives the console tests/support/browser-console.ts stands up, whose content units answer their removal routes
// (tests/support/removal-units.ts) and whose account service removes the person for good on its scratch database. The
// suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ADMINISTRATOR = { name: "permanent-delete", password: "fixture-password-3611" };
const MEMBER = { name: "org-member", password: "fixture-password-2667" };
const TARGET = { name: "removal-target-1280", password: "fixture-password-3620" };
const RUN = Date.now().toString(36);
const COMPANY = `removal-company-${RUN}`;
const TEAM = `removal-team-${RUN}`;

let browser: Browser | null = null;
let cookie = "";
let memberCookie = "";
let unit = 0;
// The team of that company the person stands in.
let team = 0;
let user = "";

async function signIn(account: { name: string; password: string }): Promise<string> {
  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(account) });

  expect(login.ok).toBe(true);

  return login.headers.get("set-cookie")!.split(";")[0]!;
}

async function call<T>(path: string, method: string, body?: unknown, as = cookie): Promise<{ status: number; body: T }> {
  const answer = await fetch(`${origin}${path}`, { method, headers: { cookie: as, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

  return { status: answer.status, body: (answer.status === 204 ? null : await answer.json().catch(() => null)) as T };
}

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  cookie = await signIn(ADMINISTRATOR);
  memberCookie = await signIn(MEMBER);

  // A company of this run with the person standing in a team of it, not marked left.
  unit = (await call<{ id: number }>("/api/organization/units", "POST", { name: COMPANY, parent: null })).body.id;
  team = (await call<{ id: number }>("/api/organization/units", "POST", { name: TEAM, parent: unit })).body.id;
  user = (await call<{ user: string; name: string }[]>("/api/users", "GET")).body.find((one) => one.name === TARGET.name)!.user;
  expect((await call(`/api/organization/users/${encodeURIComponent(user)}/unit`, "PUT", { unit: team })).status).toBe(200);

  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

async function standing(page: Page): Promise<void> {
  await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false, null, { timeout: 30_000 });
}

async function opened(as: string): Promise<Page> {
  const context = await browser!.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = as.indexOf("=");

  await context.addCookies([{ name: as.slice(0, at), value: as.slice(at + 1), url: origin! }]);

  return await context.newPage();
}

describe.skipIf(!origin || !touchReady())("the permanent delete of a person", () => {
  // Before the person is deleted, so the company still holds somebody to delete.
  test("is offered to no member the tree editing rule does not let", async () => {
    const page = await opened(memberCookie);

    try {
      await page.goto(`${origin}/organization?tab=unit-members&company=${unit}`, { waitUntil: "load" });
      await standing(page);
      expect(await page.locator("[data-member-delete], [data-unit-tree-actions]").count()).toBe(0);
    } finally {
      await page.context().close();
    }

    expect((await call(`/api/organization/units/${unit}/removal`, "GET", undefined, memberCookie)).status).toBe(403);
  }, 60_000);

  test("runs only once the person's name is typed", async () => {
    const page = await opened(cookie);

    try {
      await page.goto(`${origin}/organization?tab=unit-members&company=${unit}&unit=${team}`, { waitUntil: "load" });
      await standing(page);
      await page.locator(`:is(tr, li):has([data-member-row="${user}"]) [data-member-delete]`).click();

      const dialog = page.getByRole("dialog");
      const run = dialog.locator("[data-removal-run]");
      const typed = dialog.locator("[data-removal-confirm] input, input[data-removal-confirm]").first();

      await dialog.locator('[data-removal-unit="web"]').waitFor({ timeout: 20_000 });
      expect(await run.isDisabled()).toBe(true);
      await typed.fill(`${TARGET.name}x`);
      expect(await run.isDisabled()).toBe(true);
      await typed.fill(TARGET.name);
      await run.click();
      await dialog.locator("[data-removal-result]").waitFor({ timeout: 60_000 });

      // The account no longer stands.
      expect((await call(`/api/organization/users/${encodeURIComponent(user)}/removal`, "GET")).status).toBe(404);
    } finally {
      await page.context().close();
    }
  }, 120_000);
});
