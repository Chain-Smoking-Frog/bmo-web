import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, Page } from "playwright-core";

// One person's agents tab on the people tab, the administrator's alone (docs/web.md, 「System and organisation」, the
// people tab): a supervisor the deployment seeded offers no removal, and another is removed, asked first. It drives the
// console tests/support/browser-console.ts stands up, whose agency files supervisors under the person, one seeded and
// one to remove. The suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ADMINISTRATOR = { name: "person-agents", password: "fixture-password-3370" };
const SUBJECT = "person-agents-subject";
const RUN = Date.now().toString(36);

let browser: Browser | null = null;
let cookie = "";
let company = 0;
let administrator = "";
let subject = "";

async function administer<T>(path: string, method: string, body?: unknown): Promise<T> {
  const answer = await fetch(`${origin}${path}`, { method, headers: { cookie, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

  expect({ path, ok: answer.ok }).toMatchObject({ path, ok: true });

  return (answer.status === 204 ? null : await answer.json().catch(() => null)) as T;
}

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ADMINISTRATOR) });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;

  // A company of this run's holding the person; the administrator reaches its people as one of its heads.
  const users = await administer<{ user: string; name: string }[]>("/api/users", "GET");

  administrator = users.find((one) => one.name === ADMINISTRATOR.name)!.user;
  subject = users.find((one) => one.name === SUBJECT)!.user;
  company = (await administer<{ id: number }>("/api/organization/units", "POST", { name: `agents-company-${RUN}`, parent: null })).id;
  await administer(`/api/organization/units/${company}/heads/${encodeURIComponent(administrator)}`, "PUT");
  await administer(`/api/organization/users/${encodeURIComponent(subject)}/unit`, "PUT", { unit: company });
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  if (administrator !== "" && company !== 0) await administer(`/api/organization/units/${company}/heads/${encodeURIComponent(administrator)}`, "DELETE").catch(() => null);
  await browser?.close();
}, BROWSER_HOOK_MS);

// The row's menu opened.
async function menuOf(page: Page, name: string): Promise<void> {
  await page.locator(`tr:has([data-person-agent='${name}']) [data-person-agent-menu]`).click();
  await page.getByRole("menuitem").first().waitFor({ timeout: 10_000 });
}

describe.skipIf(!origin || !touchReady())("one person's agents tab", () => {
  test("removes a supervisor once asked, and offers none for a seeded one", async () => {
    const context = await browser!.newContext({ viewport: { width: 1280, height: 900 }, locale: "ko-KR", serviceWorkers: "block", reducedMotion: "reduce" });
    const at = cookie.indexOf("=");
    const spare = "subject-spare-1280";

    await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

    try {
      const page = await context.newPage();

      await page.goto(`${origin}/organization?tab=people&company=${company}&user=${subject}&pane=agents`, { waitUntil: "load" });

      const row = (name: string) => page.locator(`[data-person-agents-table] tr:has([data-person-agent='${name}'])`);
      const remove = page.getByRole("menuitem").filter({ hasText: wording("common.action.delete") });

      await row(spare).waitFor({ timeout: 30_000 });

      await menuOf(page, "subject-seeded");
      expect(await remove.evaluate((item) => item.hasAttribute("data-disabled") || item.getAttribute("aria-disabled") === "true")).toBe(true);
      await page.keyboard.press("Escape");
      await page.getByRole("menu").waitFor({ state: "detached", timeout: 10_000 });

      await menuOf(page, spare);
      await remove.click();

      const question = page.getByRole("alertdialog").or(page.getByRole("dialog")).filter({ hasText: wording("agents.message.supervisor_delete_takes") });

      await question.waitFor({ timeout: 10_000 });
      await question.getByRole("button", { name: wording("common.action.delete") }).click();
      await row(spare).waitFor({ state: "detached", timeout: 15_000 });
      expect(await row("subject-seeded").count()).toBe(1);
    } finally {
      await context.close();
    }
  }, 120_000);
});
