import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";
import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";
import type { Browser, BrowserContext, Page } from "playwright-core";

// A person's agents at their own node stand in one table (docs/web.md, 「System and organisation」, the agents tab at
// the reader's own node): their own BMO a row with its picture and its call names, its settings opened from the row's
// menu carrying the profile their organisation handed down, and no default answerer, rest or roles' agents of the
// deployment's beside it. Read at a desk's width and a phone's; it drives the console tests/support/browser-console.ts
// stands up, and skips where none stands.

const origin = process.env.BMO_CONSOLE_TEST_URL?.replace(/\/$/, "");
const PERSON = { name: "agent-room-person", password: "fixture-password-3962" };
const OWN_BMO = "agent-room-bmo";

let browser: Browser | null = null;
let cookie = "";

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(PERSON) });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

async function contextAt(width: number, height: number): Promise<BrowserContext> {
  const context = await browser!.newContext({ viewport: { width, height }, hasTouch: width < 600, isMobile: width < 600, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

  return context;
}

// Whether a press at the control's centre lands on the control itself, nothing standing over it.
async function reachable(page: Page, selector: string): Promise<boolean> {
  const control = page.locator(selector).first();

  await control.scrollIntoViewIfNeeded();

  return await control.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);

    return hit !== null && (hit === element || element.contains(hit) || hit.contains(element));
  });
}

describe.skipIf(!origin || !touchReady())("a person's agents at their own node", () => {
  for (const [width, height] of [[1280, 900], [360, 780]] as const) {
    test(`stand in one table, their BMO's settings carrying its profile, at ${width}px`, async () => {
      const context = await contextAt(width, height);

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/organization?company=me&tab=agents`, { waitUntil: "load" });

        // Their supervisors and their role agents stand in one table, each row with its instruction cell.
        const table = page.locator("[data-org-person-agents] [data-own-agents-table]");
        const row = table.locator("tr", { has: page.locator("text=agent-room-person Dear") });

        await row.waitFor({ timeout: 30_000 });
        expect(await row.locator("[data-supervisor-picture]").count()).toBe(1);
        expect(await page.locator("[data-org-person-agents] [data-settings-table]").count()).toBe(1);
        expect(await row.locator("[data-own-instruction]").count()).toBe(1);
        expect(await page.locator("[data-org-person-bmo]").count()).toBe(0);

        const menu = row.getByRole("button", { name: wording("common.aria.menu_of", { name: `agent-room-person Dear` }) });

        expect(await reachable(page, `[data-org-person-agents] tr:has-text("agent-room-person Dear") button[aria-haspopup]`)).toBe(true);
        await menu.click();
        await page.getByRole("menuitem", { name: wording("agents.action.settings") }).click();

        const dialog = page.getByRole("dialog");

        await dialog.locator("[data-supervisor-profile]").waitFor({ timeout: 20_000 });
        await dialog.locator('[data-bmo-part="name"]').waitFor({ timeout: 20_000 });
        expect(await dialog.locator('[data-bmo-part="call-names"]').count()).toBe(1);

        // Nothing of the page runs off its side.
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
