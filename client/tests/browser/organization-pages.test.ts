import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { pageTabs, platformTabs, sectionsShown } from "./platform-tabs";
import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, Locator, Page } from "playwright-core";

// The platform screen's settings tree (docs/web.md, 「System and organisation」): the node's pages under their branches
// beside the page open, a branch pressed opening its first page and a page pressed opening it, and a page of several
// sections standing them as tabs, one open at a time, the open one's add in the head row. Worked as a hand
// works it at a phone's width and a desk's: the row pressed is the one the finger lands on, and what the press does is
// read back off the screen.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ADMINISTRATOR = { name: "org-groups", password: "fixture-password-3905" };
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

// The settings tree, opened from its button on a phone.
async function settingsTree(page: Page, phone: boolean): Promise<Locator> {
  if (phone) await page.locator("[data-organization-head] [data-choice-sidebar-open]").first().tap();

  const tree = page.locator(`[data-choice-tree][aria-label="${wording("organization.label.settings_list")}"]`).last();

  await tree.waitFor({ timeout: 20_000 });

  return tree;
}

// A row of the tree pressed where a finger or a pointer lands on it, nothing standing over it there.
async function press(page: Page, row: Locator, phone: boolean): Promise<void> {
  await row.scrollIntoViewIfNeeded();

  const box = (await row.boundingBox())!;
  const top = await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest("[data-choice-tree-row]")?.textContent?.trim() ?? null, [box.x + box.width / 2, box.y + box.height / 2]);

  expect(top).toBe((await row.innerText()).trim());
  await (phone ? row.tap() : row.click());
}

// The open tab alone standing, once the address names it.
async function openOn(page: Page, tab: string, section = tab): Promise<void> {
  await page.waitForURL((url) => url.searchParams.get("tab") === tab, { timeout: 15_000 });
  await page.locator(`[data-organization-section="${section}"]`).waitFor({ timeout: 20_000 });
  expect(await sectionsShown(page)).toEqual([section]);
}

function tabOf(page: Page, label: string): Locator {
  return page.locator('[data-organization-tabs] [role="tab"]').filter({ hasText: new RegExp(`^${wording(label)}$`) });
}

// Whether the open tab stands whole within its row's view.
async function openTabInView(page: Page): Promise<boolean> {
  return await page.evaluate(() => {
    const tab = document.querySelector('[data-organization-tabs] [role="tab"][data-state="active"]')!.getBoundingClientRect();
    const row = document.querySelector('[data-organization-tabs] [role="tablist"]')!.getBoundingClientRect();

    return tab.left >= row.left - 1 && tab.right <= row.right + 1;
  });
}

const SUPPLY_TABS = ["settings.label.providers", "organization.label.supply_credentials", "agents.label.tab_models", "agents.label.tab_model_files", "supply.label.tab"];

describe.skipIf(!origin || !touchReady())("the platform screen's settings tree", () => {
  for (const width of WIDTHS) {
    test(`stands the pages under their branches and a page's sections as tabs, one open at a time, ${width}px wide`, async () => {
      const phone = width < 600;
      const context = await browser!.newContext({ viewport: { width, height: phone ? 780 : 900 }, isMobile: phone, hasTouch: phone, serviceWorkers: "block", reducedMotion: "reduce", locale: "ko-KR" });
      const at = cookie.indexOf("=");

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

      try {
        const page = await context.newPage();
        const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

        await page.goto(`${origin}/organization?company=platform&tab=supply`, { waitUntil: "load" });
        await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false, null, { timeout: 30_000 });

        // The pages the platform holds, every branch opened: its authentication and policies on two pages side by side
        // with no credentials page of its own, and last the deploys and notices.
        expect(await platformTabs(page)).toEqual(
          ["agents.label.tab_repositories", "org_memory.label.tab", "organization.label.page_supply", "apps.label.tab", "organization.label.page_mail", "security.label.security_tab", "organization.label.page_policies", "organization.label.page_operations"].map((key) => wording(key))
        );

        // The supply page's key opens its first tab, the others standing beside it, the ledger's last, and the add of
        // the open one in the head row.
        await openOn(page, "supply", "providers");
        expect(await pageTabs(page)).toEqual(SUPPLY_TABS.map((key) => wording(key)));

        const add = page.locator("[data-organization-head] [data-tab-add]:enabled");

        await add.waitFor({ timeout: 20_000 });
        expect(await add.getAttribute("aria-label")).toBe(wording("agents.title.provider_add"));
        // On a phone the tabs take a row of their own under the head row.
        const head = (await page.locator("[data-organization-head]").boundingBox())!;
        const row = (await page.locator("[data-organization-tabs]").boundingBox())!;

        expect(phone ? row.y >= head.y + head.height - 1 : row.y >= head.y - 1 && row.y + row.height <= head.y + head.height + 1).toBe(true);

        // A tab pressed is a step of the history: back returns the one before.
        await tabOf(page, "supply.label.tab").click();
        await openOn(page, "credits");
        expect(await openTabInView(page)).toBe(true);
        expect(await page.locator("[data-organization-head] [data-tab-add]").count()).toBe(0);
        await page.goBack();
        await openOn(page, "supply", "providers");

        // A table tab fills the region, and one in the column stands centred in it.
        await tabOf(page, "agents.label.tab_model_files").click();
        await openOn(page, "model-files");
        expect(await openTabInView(page)).toBe(true);
        expect(await page.locator("[data-organization-column]").count()).toBe(0);
        expect(await overflow()).toBeLessThanOrEqual(0);

        // The node changed keeps the tab where the new node holds it, else opens the same page's first one.
        await tabOf(page, "supply.label.tab").click();
        await openOn(page, "credits");
        await page.locator('[data-organization-scope-node="me"]').click();
        await openOn(page, "credits");
        await page.locator('[data-organization-scope-node="platform"]').click();
        await openOn(page, "credits");
        await tabOf(page, "settings.label.providers").click();
        await openOn(page, "providers");
        await page.locator('[data-organization-scope-node="me"]').click();
        await openOn(page, "supply", "supply-credentials");

        // A branch pressed opens its first page: the services' first, the apps.
        await page.locator('[data-organization-scope-node="platform"]').click();

        const tree = await settingsTree(page, phone);
        const branch = tree.locator("[data-choice-tree-row]").filter({ hasText: new RegExp(`^${wording("organization.label.group_services")}$`) });

        await press(page, branch, phone);
        await openOn(page, "apps");

        // A page pressed opens it: the mail page at its servers, the system mail on the tab beside.
        const again = await settingsTree(page, phone);
        const mail = again.locator("[data-choice-tree-row]").filter({ hasText: new RegExp(`^${wording("organization.label.page_mail")}$`) });

        await press(page, mail, phone);
        await openOn(page, "mail", "mail-servers");
        await tabOf(page, "security.label.mail_tab").click();
        await openOn(page, "system-mail");

        // The old system mail key with no node named still lands the administrator on it at the platform.
        await page.goto(`${origin}/organization?tab=mail`, { waitUntil: "load" });
        await openOn(page, "system-mail");

        // Each tab starts at its own top, and a search result on a sibling tab opens that tab.
        await page.goto(`${origin}/organization?company=platform&tab=policies`, { waitUntil: "load" });
        await openOn(page, "policies");
        await page.locator("[data-org-agents] [data-delegation-select]").first().waitFor({ timeout: 20_000 });
        await page.locator("[data-organization-body]").evaluate((body) => (body.scrollTop = body.scrollHeight));
        await tabOf(page, "supply.title.policy").click();
        await openOn(page, "supply-policy");
        expect(await page.locator("[data-organization-body]").evaluate((body) => body.scrollTop)).toBe(0);

        await page.locator(`[data-organization-head] button[aria-label="${wording("agents.placeholder.find_settings")}"]`).click();

        const search = page.getByRole("dialog");

        await search.locator("input").fill("worker");
        await search.getByText(wording("agents.label.find_role", { name: "worker" })).first().click();
        await openOn(page, "roles");

        await page.goto(`${origin}/organization?company=platform&tab=supply-credentials`, { waitUntil: "load" });
        await openOn(page, "supply-credentials");
        await page.locator("#accounts").waitFor({ timeout: 20_000 });
        expect(await overflow()).toBeLessThanOrEqual(0);

        // A page of one tab names itself and stands no tab, its table filling the region.
        await page.route(/\/api\/repositories$/, (route) => route.fulfill({ json: [{ name: "repo-a", label: "Repository A", ownLabel: null, icon: null, path: "/work/repo-a", nodeName: null, umbrella: false, prefixDocuments: [], preamble: null, rules: null, devCommand: null, pin: null, downgradeHeal: false, sampling: {}, samplingSettings: [], checkouts: [] }] }));
        await page.goto(`${origin}/organization?company=platform&tab=repositories`, { waitUntil: "load" });

        const repositories = page.locator('[data-organization-section="repositories"] [data-settings-table]');

        await repositories.waitFor({ timeout: 20_000 });
        expect(await page.locator("[data-organization-tabs]").count()).toBe(0);
        expect((await repositories.boundingBox())!.width).toBeCloseTo((await page.locator("[data-organization-body]").boundingBox())!.width, 0);
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
