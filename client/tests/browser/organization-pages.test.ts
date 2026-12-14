import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { platformTabs, sectionsShown } from "./platform-tabs";
import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, Locator, Page } from "playwright-core";

// The platform screen's settings tree (docs/web.md, 「System and organisation」): the node's pages under their branches
// beside the page open, a branch pressed opening its first page and a page pressed opening it, and a page of several
// sections standing them one under the other under their headings, each heading with its own add. Worked as a hand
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

describe.skipIf(!origin || !touchReady())("the platform screen's settings tree", () => {
  for (const width of WIDTHS) {
    test(`stands the pages under their branches, opens a branch's first page and a page by a press, and stacks a page's sections, ${width}px wide`, async () => {
      const phone = width < 600;
      const context = await browser!.newContext({ viewport: { width, height: phone ? 780 : 900 }, isMobile: phone, hasTouch: phone, serviceWorkers: "block", reducedMotion: "reduce", locale: "ko-KR" });
      const at = cookie.indexOf("=");

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/organization?company=platform&tab=supply`, { waitUntil: "load" });
        await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false, null, { timeout: 30_000 });

        // The pages the platform holds, every branch opened: its authentication, credentials and policies on three pages
        // side by side, and last the deploys and notices.
        expect(await platformTabs(page)).toEqual(
          ["agents.label.tab_repositories", "org_memory.label.tab", "organization.label.page_supply", "apps.label.tab", "organization.label.page_mail", "security.label.security_tab", "organization.label.page_credentials", "organization.label.page_policies", "organization.label.page_operations"].map((key) => wording(key))
        );

        // The supply page stands its four sections one under the other, each under its heading, the providers' add on
        // its heading's right end.
        await page.locator('[data-organization-section="model-files"]').waitFor({ timeout: 20_000 });
        expect(await sectionsShown(page)).toEqual(["supply", "providers", "models", "model-files"]);
        expect(await page.locator("[data-section-head] h3").allInnerTexts()).toEqual(["supply.label.tab", "settings.label.providers", "agents.label.tab_models", "agents.label.tab_model_files"].map((key) => wording(key)));

        const providersAdd = page.locator('[data-organization-section="providers"] [data-section-add]');

        await providersAdd.waitFor({ timeout: 20_000 });
        await providersAdd.scrollIntoViewIfNeeded();
        expect(await providersAdd.isEnabled()).toBe(true);

        // Beside other sections a table stands in the reading column, never wider than it.
        for (const section of ["models", "model-files"]) {
          const shown = page.locator(`[data-organization-section="${section}"]`);
          const table = shown.locator("[data-settings-table]");

          await table.waitFor({ timeout: 20_000 });

          const column = (await shown.locator("[data-organization-column]").boundingBox())!;
          const box = (await table.boundingBox())!;

          expect({ section, left: box.x >= column.x - 1, right: box.x + box.width <= column.x + column.width + 1 }).toEqual({ section, left: true, right: true });
        }

        // A branch pressed opens its first page: the services' first, the apps.
        const tree = await settingsTree(page, phone);
        const branch = tree.locator("[data-choice-tree-row]").filter({ hasText: new RegExp(`^${wording("organization.label.group_services")}$`) });

        await press(page, branch, phone);
        await page.waitForURL((url) => url.searchParams.get("tab") === "apps", { timeout: 15_000 });
        await page.locator('[data-organization-section="apps"]').waitFor({ timeout: 20_000 });

        // A page pressed opens it: the mail page, its servers and the system mail one under the other.
        const again = await settingsTree(page, phone);
        const mail = again.locator("[data-choice-tree-row]").filter({ hasText: new RegExp(`^${wording("organization.label.page_mail")}$`) });

        await press(page, mail, phone);
        await page.waitForURL((url) => url.searchParams.get("tab") === "mail", { timeout: 15_000 });
        await page.locator('[data-organization-section="mail"]').waitFor({ timeout: 20_000 });
        expect(await sectionsShown(page)).toEqual(["mail-servers", "mail"]);

        // Each page holds one kind of list: the credentials page the platform's accounts and provider secrets, the
        // policies page every rule, the supply policy and the secret kinds among them, and the supply page neither.
        for (const { label, tab, sections } of [
          { label: "organization.label.page_credentials", tab: "credentials", sections: ["supply-credentials"] },
          { label: "organization.label.page_policies", tab: "policies", sections: ["policies", "roles", "base-prompts", "supply-policy", "personal-apps", "secret-kinds"] }
        ]) {
          const tree = await settingsTree(page, phone);

          await press(page, tree.locator("[data-choice-tree-row]").filter({ hasText: new RegExp(`^${wording(label)}$`) }), phone);
          await page.waitForURL((url) => url.searchParams.get("tab") === tab, { timeout: 15_000 });
          await page.locator(`[data-organization-section="${sections.at(-1)}"]`).waitFor({ timeout: 20_000 });
          expect({ tab, shown: await sectionsShown(page) }).toEqual({ tab, shown: sections });
        }

        await page.locator("#accounts").waitFor({ state: "detached", timeout: 20_000 });
        await page.goto(`${origin}/organization?company=platform&tab=supply-credentials`, { waitUntil: "load" });
        await page.waitForURL((url) => url.searchParams.get("tab") === "credentials", { timeout: 15_000 });
        await page.locator("#accounts").waitFor({ timeout: 20_000 });

        // A section's key opens its page with that section brought to the region's top.
        await page.goto(`${origin}/organization?company=platform&tab=model-files`, { waitUntil: "load" });
        await page.waitForURL((url) => url.searchParams.get("tab") === "supply", { timeout: 15_000 });

        const files = page.locator('[data-organization-section="model-files"]');

        await files.waitFor({ timeout: 20_000 });
        await page.waitForFunction(() => {
          const body = document.querySelector("[data-organization-body]")!.getBoundingClientRect();
          const section = document.querySelector('[data-organization-section="model-files"]')!.getBoundingClientRect();

          // The last section stands as high as the region scrolls: its foot on the region's foot.
          return Math.abs(section.top - body.top) <= 2 || section.bottom <= body.bottom + 1;
        }, null, { timeout: 10_000 });

        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

        // A page of one table alone fills the region.
        await page.route(/\/api\/repositories$/, (route) => route.fulfill({ json: [{ name: "repo-a", label: "Repository A", ownLabel: null, icon: null, path: "/work/repo-a", nodeName: null, umbrella: false, prefixDocuments: [], preamble: null, rules: null, devCommand: null, pin: null, downgradeHeal: false, sampling: {}, samplingSettings: [], checkouts: [] }] }));
        await page.goto(`${origin}/organization?company=platform&tab=repositories`, { waitUntil: "load" });

        const repositories = page.locator('[data-organization-section="repositories"] [data-settings-table]');

        await repositories.waitFor({ timeout: 20_000 });
        expect((await repositories.boundingBox())!.width).toBeCloseTo((await page.locator("[data-organization-body]").boundingBox())!.width, 0);
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
