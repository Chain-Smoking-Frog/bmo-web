import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { pageOpen } from "./platform-tabs";
import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, BrowserContext, Page } from "playwright-core";

// The platform screen opens on the node and the page this browser last kept (docs/web.md, 「System and organisation」):
// an address naming nothing at all stands on them with no step of the history and no company drawn before them, and
// the settings list shows the page's row with its branch open. Worked at a phone's width and a desk's.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ADMINISTRATOR = { name: "org-kept-view", password: "fixture-password-4845" };
const VIEW_KEY = "bmo-web.organization-view";
const WIDTHS = [360, 1280] as const;

let browser: Browser | null = null;
let cookie = "";

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const answer = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ADMINISTRATOR) });

  expect(answer.ok).toBe(true);
  cookie = answer.headers.get("set-cookie")!.split(";")[0]!;
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

async function opened(width: number): Promise<BrowserContext> {
  const phone = width < 600;
  const context = await browser!.newContext({ viewport: { width, height: phone ? 780 : 900 }, isMobile: phone, hasTouch: phone, serviceWorkers: "block", reducedMotion: "reduce", locale: "ko-KR" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

  return context;
}

async function hydrated(page: Page): Promise<void> {
  await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false, null, { timeout: 30_000 });
}

declare global {
  interface Window {
    // Set the moment a company is drawn on the screen.
    companyDrawn?: boolean;
  }
}

// Marks the page the moment a company is drawn on it, so a company drawn for an instant before the kept node is told.
const WATCH_COMPANY = () => {
  const mark = () => {
    if (document.querySelector("[data-organization-chosen]")) window.companyDrawn = true;
  };

  new MutationObserver(mark).observe(document, { subtree: true, childList: true, attributes: true });
};

describe.skipIf(!origin || !touchReady())("the platform screen's kept view", () => {
  for (const width of WIDTHS) {
    test(`opens on the node and page last viewed and shows its row in the settings list, ${width}px wide`, async () => {
      const phone = width < 600;
      const context = await opened(width);

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/organization?company=platform&tab=repositories`, { waitUntil: "load" });
        await hydrated(page);
        await page.waitForFunction((label) => document.body.innerText.includes(label), wording("agents.label.tab_repositories"), { timeout: 20_000 });
        expect(await pageOpen(page)).toBe(wording("agents.label.tab_repositories"));
        await page.goto(`${origin}/rooms`, { waitUntil: "load" });
        await hydrated(page);

        if (phone) {
          await page.addInitScript(WATCH_COMPANY);
          await page.goto(`${origin}/organization`, { waitUntil: "load" });
        } else {
          await page.evaluate(WATCH_COMPANY);
          await page.locator(`nav[aria-label="${wording("screens.label.section_administration")}"] a[href$="/organization"]`).click();
        }

        await page.waitForURL((url) => url.pathname.endsWith("/organization") && url.searchParams.get("company") === "platform" && url.searchParams.get("tab") === "repositories", { timeout: 20_000 });
        await page.locator("[data-organization-node='platform']").waitFor({ timeout: 20_000 });
        expect(await page.locator("[data-organization-scope-node='platform']").getAttribute("aria-pressed")).toBe("true");
        expect(await pageOpen(page)).toBe(wording("agents.label.tab_repositories"));
        expect(await page.evaluate(() => window.companyDrawn === true)).toBe(false);

        if (phone) await page.locator("[data-organization-head] [data-choice-sidebar-open]").first().tap();

        const tree = page.locator(`[data-choice-tree][aria-label="${wording("organization.label.settings_list")}"]`).last();

        await tree.waitFor({ timeout: 20_000 });

        const selected = tree.locator('[role="treeitem"][aria-selected="true"] [data-choice-tree-row]');

        expect((await selected.innerText()).trim()).toBe(wording("agents.label.tab_repositories"));
        expect(await selected.isVisible()).toBe(true);

        const group = tree.locator("[role='treeitem'][aria-expanded]", { has: page.locator("[data-choice-tree-row]", { hasText: new RegExp(`^${wording("organization.label.group_agents")}$`) }) });

        expect(await group.getAttribute("aria-expanded")).toBe("true");

        if (!phone) {
          await page.goBack();
          await page.waitForURL((url) => url.pathname.endsWith("/rooms"), { timeout: 15_000 });
        }
      } finally {
        await context.close();
      }
    }, 120_000);
  }

  test("falls to a node that can be opened when the kept one no longer can", async () => {
    const context = await opened(1280);

    try {
      await context.addInitScript(([key]) => window.localStorage.setItem(key!, JSON.stringify({ node: 999999999, unit: null, tab: "people" })), [VIEW_KEY]);

      const page = await context.newPage();

      await page.goto(`${origin}/organization`, { waitUntil: "load" });
      await hydrated(page);
      await page.waitForURL((url) => /^[1-9][0-9]*$/.test(url.searchParams.get("company") ?? "") && url.searchParams.get("company") !== "999999999" && url.searchParams.get("tab") === "people", { timeout: 20_000 });
      expect(await pageOpen(page)).toBe(wording("roster.label.tab"));
    } finally {
      await context.close();
    }
  }, 120_000);

  test("opens the first company's chart where nothing is kept", async () => {
    const context = await opened(1280);

    try {
      const page = await context.newPage();

      await page.goto(`${origin}/organization`, { waitUntil: "load" });
      await hydrated(page);
      await page.waitForURL((url) => /^[1-9][0-9]*$/.test(url.searchParams.get("company") ?? ""), { timeout: 20_000 });
      expect(new URL(page.url()).searchParams.has("tab")).toBe(false);
      expect(await pageOpen(page)).toBe(wording("organization.label.chart"));
    } finally {
      await context.close();
    }
  }, 120_000);
});
