import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, BrowserContext, Page } from "playwright-core";
import type { SecretKind } from "../../apps/web/shared/secret-kinds";

// Two permissions of the organisation screen's tree (docs/web.md, 「System and organisation」): a unit's own secrets,
// added at its node, are kept in that unit's space alone, and a head gives a person of their unit only a section they
// hold. It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ADMINISTRATOR = { name: "tree-admin", password: "fixture-password-4611" };
const HEAD = { name: "tree-head", password: "fixture-password-4612" };
const MEMBER = { name: "tree-member", password: "fixture-password-4613" };
const RUN = Date.now().toString(36);

let browser: Browser | null = null;
const cookies = new Map<string, string>();
const users = new Map<string, string>();
let company = 0;
let team = 0;
let apiKey: SecretKind | null = null;

async function login(account: { name: string; password: string }): Promise<string> {
  const answer = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(account) });

  expect(answer.ok).toBe(true);

  return answer.headers.get("set-cookie")!.split(";")[0]!;
}

async function call(account: string, path: string, method: string, body?: unknown): Promise<Response> {
  return await fetch(`${origin}${path}`, {
    method,
    headers: { cookie: cookies.get(account)!, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
}

async function administer<T>(path: string, method: string, body?: unknown): Promise<T> {
  return await callAs<T>(ADMINISTRATOR.name, path, method, body);
}

// A call by one account that must succeed, its answer read.
async function callAs<T>(account: string, path: string, method: string, body?: unknown): Promise<T> {
  const answer = await call(account, path, method, body);

  expect({ path, status: answer.status, ok: answer.ok }).toMatchObject({ path, ok: true });

  return (answer.status === 204 ? null : await answer.json().catch(() => null)) as T;
}

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  for (const account of [ADMINISTRATOR, HEAD, MEMBER]) cookies.set(account.name, await login(account));

  // A company of this run's and a team under it, the head heading the team and the member standing in it.
  company = (await administer<{ id: number }>("/api/organization/units", "POST", { name: `tree-company-${RUN}`, parent: null })).id;
  team = (await administer<{ id: number }>("/api/organization/units", "POST", { name: `tree-team-${RUN}`, parent: company })).id;

  for (const one of await administer<{ user: string; name: string }[]>("/api/users", "GET")) users.set(one.name, one.user);

  for (const account of [HEAD, MEMBER]) await administer(`/api/organization/users/${encodeURIComponent(users.get(account.name)!)}/unit`, "PUT", { unit: team });

  await administer(`/api/organization/units/${team}/heads/${encodeURIComponent(users.get(HEAD.name)!)}`, "PUT");

  apiKey = (await administer<{ kinds: SecretKind[] }>("/api/secret-kinds", "GET")).kinds.find((kind) => kind.key === "api-key") ?? null;
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

async function contextFor(account: string): Promise<BrowserContext> {
  const context = await browser!.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block", reducedMotion: "reduce", locale: "ko-KR" });
  const cookie = cookies.get(account)!;
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

  return context;
}

async function standing(page: Page): Promise<void> {
  await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false, null, { timeout: 30_000 });
}

async function visit(page: Page, path: string): Promise<void> {
  await page.goto(`${origin}${path}`, { waitUntil: "load" });
  await standing(page);
}

// A value read again until it is the one expected, as a write reaches what the page or the service shows.
async function settles<T>(read: () => Promise<T>, expected: T): Promise<void> {
  const until = Date.now() + 10_000;
  let now = await read();

  while (Date.now() < until && now !== expected) {
    await new Promise((done) => setTimeout(done, 200));
    now = await read();
  }

  expect(now as unknown).toBe(expected as unknown);
}

describe.skipIf(!origin || !touchReady())("the organisation screen's tree settings", () => {
  test("keeps a unit's own secrets at its node, added from the section's heading", async () => {
    // The team's head keeps them: a unit's secret space is its heads', and the administrator heads no unit of another
    // company.
    const context = await contextFor(HEAD.name);
    const name = `TREE_UNIT_${RUN}`;

    try {
      const page = await context.newPage();

      await visit(page, `/organization?company=${company}&unit=${team}&tab=secrets`);
      await page.locator(`[data-secret-space="${team}"] [data-empty-state], [data-secret-space="${team}"] [data-secret]`).first().waitFor({ timeout: 20_000 });

      // The credentials page holds the secret vault alone, so the add stands on the page's head row.
      await page.locator("[data-tab-add]:enabled").click();
      await page.locator("[data-secret-form]").waitFor({ timeout: 10_000 });
      await page.locator("[data-secret-kind]").click();
      await page.getByRole("option", { name: apiKey!.name, exact: true }).click();
      await page.getByRole("listbox").waitFor({ state: "detached", timeout: 10_000 });
      await page.locator("[data-secret-name]").fill(name);
      await page.locator('[data-secret-field="API_KEY"] input').fill(`unit-value-${RUN}`);
      await page.locator("[data-secret-save]").click();
      await page.locator("[data-secret-form]").waitFor({ state: "detached", timeout: 10_000 });
      await page.locator(`[data-secret-space="${team}"] [data-secret="${name}"]`).waitFor({ timeout: 10_000 });

      // Kept in the unit's space, and nowhere in the reader's own.
      const unitList = await callAs<{ secrets: { name: string }[] }>(HEAD.name, `/api/organization/units/${team}/secrets`, "GET");
      const own = await callAs<{ secrets: { name: string }[] }>(HEAD.name, "/api/secrets", "GET");

      expect(unitList.secrets.map((one) => one.name)).toContain(name);
      expect(own.secrets.map((one) => one.name)).not.toContain(name);
    } finally {
      await context.close();
    }
  }, 120_000);

  test("lets a head give a person of their unit only a section they hold", async () => {
    const context = await contextFor(HEAD.name);
    const memberId = users.get(MEMBER.name)!;

    try {
      const page = await context.newPage();

      await visit(page, `/organization?company=${company}&unit=${team}&tab=permissions`);

      const person = page.locator(`[data-org-permission-person="${memberId}"]`);

      await person.waitFor({ timeout: 20_000 });
      await person.locator("button").first().click();
      await page.waitForURL((url) => url.searchParams.get("user") === memberId, { timeout: 10_000 });

      const table = person.locator("[data-person-permissions]");
      const documents = table.getByRole("switch", { name: wording("permissions.aria.read_of", { name: wording("screens.label.documents") }) });
      const monitor = table.getByRole("switch", { name: wording("permissions.aria.read_of", { name: wording("screens.label.monitor") }) });

      await documents.waitFor({ timeout: 20_000 });
      await settles(async () => await documents.isDisabled(), false);
      expect(await monitor.isDisabled()).toBe(true);

      // The documents read the head holds, given and taken back.
      await documents.click();
      await settles(async () => (await administer<{ section: string; read: boolean }[]>(`/api/users/${memberId}/sections`, "GET")).find((one) => one.section === "documents")?.read, true);
      await settles(async () => await documents.isDisabled(), false);
      await documents.click();
      await settles(async () => (await administer<{ section: string; read: boolean }[]>(`/api/users/${memberId}/sections`, "GET")).find((one) => one.section === "documents")?.read, false);
    } finally {
      await context.close();
    }
  }, 120_000);
});
