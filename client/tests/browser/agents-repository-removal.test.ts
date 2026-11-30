import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { packEntries, wording } from "../../apps/web/shared/wording";

import type { Browser, BrowserContext, Page } from "playwright-core";

// A repository removed on the console's repository tab (docs/web.md, 「Agent management screen」, the repositories tab;
// the agency's `docs/repositories.md`, 「Removing a repository」): the row's delete entry opens a dialog that first
// *reads* what the removal would take — the registration with every checkout of the repository, each by its kind and
// its place — and takes nothing away; the dialog's own delete button then calls again naming the confirmation that read
// answered, and only then does the row go. Cancelled, the repository stands in the agency's list all the same. It
// drives the console tests/support/browser-console.ts stands up, whose agency keeps the two calls the same way it does.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "agents-repo-removal", password: "fixture-password-4618" };
const RUN = Date.now().toString(36);
const WIDTHS = [1280, 360] as const;

// The pack's own line for how long a confirmation stands, as far as the time it names: the words before its mark, read
// off the pack rather than rendered, since the time it holds keeps shortening while the dialog stands.
const lapseLine = (packEntries().find(([key]) => key === "agents.label.repository_removal_expires")?.[1] ?? "").split("{", 1)[0]!;

let browser: Browser | null = null;
let cookie = "";

// A call of the console's own API as the administrator, for what a test sets up and reads back beside the screen.
async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const answer = await fetch(`${origin}${path}`, {
    method,
    headers: { cookie, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });

  expect({ method, path, ok: answer.ok }).toMatchObject({ method, path, ok: true });

  return (answer.status === 204 ? null : await answer.json()) as T;
}

async function standing(page: Page): Promise<void> {
  await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false, null, { timeout: 30_000 });
}

// Whether the page runs off its side: the document wider than the screen.
async function overflows(page: Page): Promise<boolean> {
  return await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
}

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

describe.skipIf(!origin || !touchReady())("a repository removed on the repository tab", () => {
  for (const width of WIDTHS) {
    test(`reads what the removal would take before it takes anything, at ${width}px`, async () => {
      const name = `removal-${width}-${RUN}`;
      const label = `Removal ${width}`;
      const checkout = `/srv/checkouts/${name}`;

      await call<{ name: string }>("POST", "/api/repositories", { name, label, path: checkout });

      const context: BrowserContext = await browser!.newContext({ viewport: { width, height: width < 600 ? 780 : 900 }, serviceWorkers: "block", reducedMotion: "reduce" });
      const at = cookie.indexOf("=");

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/organization?company=platform&tab=repositories`, { waitUntil: "load" });
        await standing(page);

        const row = page.locator("tr", { has: page.locator(`#setting-repository-${name}`) });

        await row.waitFor({ timeout: 20_000 });
        await row.getByRole("button", { name: wording("common.aria.menu_of", { name: label }) }).click();
        await page.getByRole("menuitem", { name: wording("common.action.delete"), exact: true }).click();

        // The dialog reads first: the repository it names, what goes with it, and how long the confirmation stands.
        const dialog = page.getByRole("dialog");

        await dialog.waitFor({ timeout: 15_000 });

        const told = await dialog.innerText();

        expect(told).toContain(label);
        expect(told).toContain(wording("agents.label.repository_removal_checkouts"));
        expect(told).toContain(wording("agents.label.checkout_kind_base"));
        expect(told).toContain(checkout);
        // The line saying how long the confirmation stands, read as far as the time it names, which keeps shortening.
        expect(told).toContain(lapseLine);
        expect(await overflows(page)).toBe(false);

        // Nothing stood taken away while the question was still open.
        expect(await call<{ name: string }[]>("GET", "/api/repositories")).toEqual(expect.arrayContaining([expect.objectContaining({ name })]));

        await dialog.getByRole("button", { name: wording("common.action.cancel"), exact: true }).click();
        await dialog.waitFor({ state: "detached", timeout: 15_000 });
        await row.waitFor({ timeout: 15_000 });

        // Asked again and confirmed, the removal goes through, and the row is gone when the tab is read again.
        await row.getByRole("button", { name: wording("common.aria.menu_of", { name: label }) }).click();
        await page.getByRole("menuitem", { name: wording("common.action.delete"), exact: true }).click();
        await dialog.waitFor({ timeout: 15_000 });
        await dialog.locator("[data-repository-removal-confirm]").click();
        await dialog.waitFor({ state: "detached", timeout: 15_000 });
        await row.waitFor({ state: "detached", timeout: 15_000 });
        expect(await call<{ name: string }[]>("GET", "/api/repositories")).not.toEqual(expect.arrayContaining([expect.objectContaining({ name })]));

        await page.reload({ waitUntil: "load" });
        await standing(page);
        expect(await page.locator(`#setting-repository-${name}`).count()).toBe(0);
        expect(await overflows(page)).toBe(false);
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
