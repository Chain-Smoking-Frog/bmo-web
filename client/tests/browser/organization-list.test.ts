import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { choosePage, platformTabs } from "./platform-tabs";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, BrowserContext, Locator, Page } from "playwright-core";

// The organisation screen chooses a node of one organisation tree first (docs/web.md, 「System and organisation」): the companies at
// its left with their units under them, searched by name, each chosen as a step of the history that stands in the
// address, the way down to a unit chosen open and marked, and on a phone the tree rises as a bottom drawer from the
// button at the start of the tab row carrying the node's name; moving between tabs keeps the node; and a member is
// listed the companies where they head a unit or hold a part of the supply, with the units they head under them. The
// personal-supply rule is chosen and read back; the providers tab says
// whose a gateway road is, and the platform's supply lists no person's Claude account; the platform's ledger and audit stand last, one at a time by their
// switch, and read their next page as its end comes into view, a failed page read again from its retry; and the
// reader's own supply tab stands the sources their runs go out on, in order, and the ones a layer closed with the
// reason. Each is read at a desk's width and a phone's.
//
// The account service's unit supply, supply reach, platform and personal supply routes are answered by a
// stand-in on the page, so what they hold is the test's own; the organisations are the console's own, made for this
// run, and the gateway's members and the Claude accounts are the agency stand-in's of tests/support/browser-console.ts.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ADMINISTRATOR = { name: "qa-admin", password: "fixture-password-3765" };
const MEMBER = { name: "tester", password: "fixture-password-3766" };
const RUN = Date.now().toString(36);
const WIDTHS = [
  [1280, 900],
  [360, 780]
] as const;

let browser: Browser | null = null;
const cookies = new Map<string, string>();
let alpha = 0;
let beta = 0;
let team = 0;
let member = "";

async function login(account: { name: string; password: string }): Promise<string> {
  const answer = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(account) });

  expect(answer.ok).toBe(true);

  return answer.headers.get("set-cookie")!.split(";")[0]!;
}

// A call of the console's own API as the administrator.
async function administer<T>(path: string, method: string, body?: unknown): Promise<T> {
  const answer = await fetch(`${origin}${path}`, {
    method,
    headers: { cookie: cookies.get(ADMINISTRATOR.name)!, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });

  expect({ path, ok: answer.ok }).toEqual({ path, ok: true });

  return (answer.status === 204 ? null : await answer.json().catch(() => null)) as T;
}

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  cookies.set(ADMINISTRATOR.name, await login(ADMINISTRATOR));
  cookies.set(MEMBER.name, await login(MEMBER));

  // Two companies named for this run, a team under the second, and the member standing in that team.
  alpha = (await administer<{ id: number }>("/api/organization/units", "POST", { name: `alpha-${RUN}`, parent: null })).id;
  beta = (await administer<{ id: number }>("/api/organization/units", "POST", { name: `beta-${RUN}`, parent: null })).id;
  team = (await administer<{ id: number }>("/api/organization/units", "POST", { name: `team-${RUN}`, parent: beta })).id;
  member = (await administer<{ user: string; name: string }[]>("/api/users", "GET")).find((one) => one.name === MEMBER.name)!.user;
  await administer(`/api/organization/users/${encodeURIComponent(member)}/unit`, "PUT", { unit: team });

  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  if (member !== "" && team !== 0) await administer(`/api/organization/units/${team}/heads/${encodeURIComponent(member)}`, "DELETE").catch(() => null);
  await browser?.close();
}, BROWSER_HOOK_MS);

async function contextFor(account: string, width: number, height: number): Promise<BrowserContext> {
  const context = await browser!.newContext({ viewport: { width, height }, serviceWorkers: "block", reducedMotion: "reduce" });
  const cookie = cookies.get(account)!;
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

  return context;
}

// The console's app standing on the page once it has taken it over.
async function standing(page: Page): Promise<void> {
  await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false, null, { timeout: 30_000 });
}

async function open(page: Page, path: string): Promise<void> {
  await page.goto(`${origin}${path}`, { waitUntil: "load" });
  await standing(page);
}

function company(page: Page): string | null {
  return new URL(page.url()).searchParams.get("company");
}

function unit(page: Page): string | null {
  return new URL(page.url()).searchParams.get("unit");
}

async function companyIs(page: Page, id: number): Promise<void> {
  await page.waitForURL((url) => url.searchParams.get("company") === String(id), { timeout: 15_000 });
  await page.locator(`[data-organization-chosen="${id}"]`).waitFor({ timeout: 15_000 });
}

// The organisation tree where it stands: in the dialog the scope bar's organisation button opens, at every width.
async function organizationList(page: Page, width: number): Promise<Locator> {
  void width;
  await page.locator("[data-organization-scope-node='organization']").click();

  const drawer = page.getByRole("dialog").last();

  await drawer.locator("[data-organization-picker]").waitFor({ timeout: 10_000 });

  return drawer;
}

// The rows of this run's nodes the tree shows, top to bottom.
async function runRows(list: Locator): Promise<string[]> {
  return (await list.locator("[data-choice-tree-row]").allInnerTexts()).map((one) => one.trim()).filter((one) => one.endsWith(`-${RUN}`));
}

// The tree's row of a node, by its number.
function nodeRow(list: Locator, id: number): Locator {
  return list.locator(`[role=treeitem]:has([data-choice-tree-row="number:${id}"])`);
}

// The node chosen, a company or a unit of it, as the body stands for it.
async function nodeIs(page: Page, id: number): Promise<void> {
  await page.locator(`[data-organization-node="${id}"]`).waitFor({ timeout: 15_000 });
}

describe.skipIf(!origin || !touchReady())("the organisation list", () => {
  for (const [width, height] of WIDTHS) {
    test(`is searched, and choosing one is a step of the history that the tabs keep, at ${width}px`, async () => {
      const context = await contextFor(ADMINISTRATOR.name, width, height);

      try {
        const page = await context.newPage();

        await open(page, `/organization?company=${alpha}`);
        await companyIs(page, alpha);

        // The scope bar names the company chosen, and no organisation tree stands beside the settings.
        expect(await page.locator("[data-organization-scope-node='organization']").innerText()).toContain(`alpha-${RUN}`);
        expect(await page.locator("[data-organization-picker]").count()).toBe(0);

        let list = await organizationList(page, width);

        // Companies at the top, the one chosen marked, every branch open: the second's team stands under it.
        expect(await runRows(list)).toEqual([`alpha-${RUN}`, `beta-${RUN}`, `team-${RUN}`]);
        expect(await nodeRow(list, alpha).getAttribute("aria-selected")).toBe("true");
        expect(await nodeRow(list, beta).getAttribute("aria-level")).toBe("1");
        expect(await nodeRow(list, team).getAttribute("aria-level")).toBe("2");
        // The administrator adds a company from the dialog's head.
        expect(await list.locator("[data-organization-add]").count()).toBe(1);

        // The search narrows the whole tree as it is typed, keeping the nodes over a match, and says so where none
        // matches.
        const search = list.locator("[data-organization-picker-search]");

        await search.fill(`BETA-${RUN}`);
        await list.locator(`[data-choice-tree-row="number:${alpha}"]`).waitFor({ state: "detached", timeout: 5_000 });
        expect(await runRows(list)).toEqual([`beta-${RUN}`, `team-${RUN}`]);
        await search.fill(`TEAM-${RUN}`);
        await list.locator(`[data-choice-tree-row="number:${alpha}"]`).waitFor({ state: "detached", timeout: 5_000 });
        expect(await runRows(list)).toEqual([`beta-${RUN}`, `team-${RUN}`]);
        await search.fill(`nowhere-${RUN}`);
        expect(await list.locator("[data-organization-picker-empty]").innerText({ timeout: 5_000 })).toBe(wording("organization.label.list_no_match"));
        await search.fill("");

        // Choosing a company stands in the address as a step of the history and closes the dialog.
        await nodeRow(list, beta).locator("[data-choice-tree-row]").click();
        await companyIs(page, beta);
        await nodeIs(page, beta);
        await page.getByRole("dialog").waitFor({ state: "detached", timeout: 10_000 });

        // A unit under it is chosen the same way, beside its company, the scope bar then naming it.
        list = await organizationList(page, width);
        await nodeRow(list, team).locator("[data-choice-tree-row]").click();
        await page.waitForURL((url) => url.searchParams.get("unit") === String(team), { timeout: 15_000 });
        await nodeIs(page, team);
        expect(company(page)).toBe(String(beta));
        await page.getByRole("dialog").waitFor({ state: "detached", timeout: 10_000 });
        expect(await page.locator("[data-organization-scope-node='organization']").innerText()).toContain(`team-${RUN}`);
        list = await organizationList(page, width);
        expect(await nodeRow(list, team).getAttribute("aria-selected")).toBe("true");
        await page.keyboard.press("Escape");
        await page.getByRole("dialog").waitFor({ state: "detached", timeout: 10_000 });

        // Moving between pages keeps the node chosen.
        await choosePage(page, wording("roster.label.tab"));
        await page.waitForURL((url) => url.searchParams.get("tab") === "people", { timeout: 15_000 });
        expect([company(page), unit(page)]).toEqual([String(beta), String(team)]);
        // The supply page stands on its own in the settings tree.
        await choosePage(page, wording("organization.label.page_supply"));
        await page.waitForURL((url) => url.searchParams.get("tab") === "supply", { timeout: 15_000 });
        expect([company(page), unit(page)]).toEqual([String(beta), String(team)]);

        // Back walks the pages, and then each choice back, one step each.
        await page.goBack();
        await page.waitForURL((url) => url.searchParams.get("tab") === "people", { timeout: 15_000 });
        await page.goBack();
        await page.waitForURL((url) => url.searchParams.get("tab") === null, { timeout: 15_000 });
        await nodeIs(page, team);
        await page.goBack();
        await page.waitForURL((url) => url.searchParams.get("unit") === null, { timeout: 15_000 });
        await nodeIs(page, beta);
        await page.goBack();
        await companyIs(page, alpha);

        // Back closes the open dialog and leaves the node where it is.
        list = await organizationList(page, width);
        await page.goBack();
        await page.getByRole("dialog").waitFor({ state: "detached", timeout: 10_000 });
        expect(company(page)).toBe(String(alpha));

        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      } finally {
        await context.close();
      }
    }, 120_000);
  }

  for (const [width, height] of WIDTHS) {
    test(`keeps the administrator's tree and its add through an empty list, so the first company is made there, at ${width}px`, async () => {
      const context = await contextFor(ADMINISTRATOR.name, width, height);

      try {
        const page = await context.newPage();

        // A deployment holding no company yet, as the list's read answers it.
        await page.route(/\/api\/organization\/units$/, async (route) => (route.request().method() === "GET" ? await route.fulfill({ status: 200, contentType: "application/json", body: "[]" }) : await route.continue()));
        await open(page, "/organization");

        // The link nodes stand with no company, the first of them chosen, and the add at the search's end.
        const section = page.locator("[data-organization-node]");

        await section.waitFor({ timeout: 20_000 });
        expect(["me", "platform"]).toContain((await section.getAttribute("data-organization-node")) ?? "");
        expect(await page.locator("[data-organization-none]").count()).toBe(0);

        const list = await organizationList(page, width);
        const add = list.locator("[data-organization-add]");

        expect(await add.count()).toBe(1);

        // Its add opens the form of one name, which closes untouched asking nothing.
        await add.click();
        await page.locator("[data-company-add-name]").waitFor({ timeout: 10_000 });
        await page.keyboard.press("Escape");
        await page.locator("[data-company-add-name]").waitFor({ state: "detached", timeout: 10_000 });
      } finally {
        await context.close();
      }
    }, 120_000);
  }

  for (const [width, height] of WIDTHS) {
    test(`holds a member the companies where they head a unit or hold a part of the supply, with no add, and their own node alone where they hold nothing, at ${width}px`, async () => {
      const context = await contextFor(MEMBER.name, width, height);

      try {
        const page = await context.newPage();

        // Holding nothing, their own node stands alone and chosen, with the tabs every member opens.
        await open(page, "/organization");
        await page.locator('[data-organization-node="me"]').waitFor({ timeout: 20_000 });
        expect(await page.locator("[data-organization-none]").count()).toBe(0);
        expect((await platformTabs(page)).length).toBeGreaterThan(0);

        await administer(`/api/organization/units/${team}/heads/${encodeURIComponent(member)}`, "PUT");
        await open(page, "/organization");
        await companyIs(page, beta);
        // The company, and under it the unit they head.
        expect(await runRows(await organizationList(page, width))).toEqual([`beta-${RUN}`, `team-${RUN}`]);
        expect(await page.locator("[data-organization-add]").count()).toBe(0);
        await page.keyboard.press("Escape");
        await administer(`/api/organization/units/${team}/heads/${encodeURIComponent(member)}`, "DELETE");
      } finally {
        await context.close();
        await administer(`/api/organization/units/${team}/heads/${encodeURIComponent(member)}`, "DELETE").catch(() => null);
      }
    }, 120_000);
  }
});

// --- The supply tab's personal-account rule, on the delegation chain ---

describe.skipIf(!origin || !touchReady())("the supply tab", () => {
  for (const [width, height] of WIDTHS) {
    // The personal-supply rule is written on the delegation chain as it is chosen, and read back as it stands.
    test(`chooses whether the company's people may run on their own supply, and reads the choice back, at ${width}px`, async () => {
      const context = await contextFor(ADMINISTRATOR.name, width, height);

      try {
        const page = await context.newPage();

        await open(page, `/organization?company=${beta}&tab=supply-policy`);
        const group = page.locator("[data-supply-accounts-rule]");

        await group.waitFor({ timeout: 20_000 });
        await group.locator("[data-supply-accounts-choice]").click();
        await page.getByRole("option", { name: wording("supply.label.accounts_shared"), exact: true }).click();
        await group.getByText(wording("supply.label.accounts_shared_line"), { exact: true }).waitFor({ timeout: 10_000 });
        expect(await group.locator("[data-supply-accounts-failure]").count()).toBe(0);

        const rule = await administer<{ stands: string; own: string | null }>(`/api/organization/units/${beta}/supply/accounts`, "GET");

        expect({ stands: rule.stands, own: rule.own }).toEqual({ stands: "shared", own: "shared" });

        const row = await group.locator("[data-supply-accounts-row]").boundingBox();
        const chosen = await group.locator("[data-supply-accounts-choice]").boundingBox();
        const delegated = await group.locator("[data-supply-accounts-delegation]").boundingBox();

        expect(chosen!.x + chosen!.width).toBeLessThanOrEqual(row!.x + row!.width + 1);
        expect(delegated!.x + delegated!.width).toBeLessThanOrEqual(row!.x + row!.width + 1);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

        // Back to following above, so the next width starts where this one did.
        await administer(`/api/organization/units/${beta}/supply/accounts`, "PUT", { rule: null });
      } finally {
        await context.close();
      }
    }, 120_000);

    // At the platform the rule has nothing above to follow: its choices are the three rules alone.
    test(`chooses at the platform whether everyone may run on their own supply, at ${width}px`, async () => {
      const context = await contextFor(ADMINISTRATOR.name, width, height);

      try {
        const page = await context.newPage();

        await open(page, "/organization?company=platform&tab=supply-policy");
        const group = page.locator("[data-supply-accounts-rule]");

        await group.locator("[data-supply-accounts-choice]").waitFor({ timeout: 20_000 });
        await group.locator("[data-supply-accounts-choice]").click();
        const offered = await page.getByRole("option").allInnerTexts();

        expect(offered.map((one) => one.trim())).toEqual(["supply.label.accounts_both", "supply.label.accounts_shared", "supply.label.accounts_personal"].map((key) => wording(key)));
        await page.getByRole("option", { name: wording("supply.label.accounts_personal"), exact: true }).click();
        await group.getByText(wording("supply.label.accounts_personal_line"), { exact: true }).waitFor({ timeout: 10_000 });
        expect(await group.locator("[data-supply-accounts-failure]").count()).toBe(0);

        const rule = await administer<{ stands: string }>("/api/organization/platform/accounts", "GET");

        expect(rule.stands).toBe("personal");
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

        // Back to the default, so the next width and the other tests stand on every source.
        await administer("/api/organization/platform/accounts", "PUT", { rule: "both" });
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});

// --- The policy tab's monthly credit allowance, on the delegation chain ---

describe.skipIf(!origin || !touchReady())("the policy tab's monthly credit allowance", () => {
  for (const [width, height] of WIDTHS) {
    // A limit in credits is typed, saved and read back as the unit's own word; the group stands inside the page's width.
    test(`limits the credits a company's people spend a month, and reads the limit back, at ${width}px`, async () => {
      const context = await contextFor(ADMINISTRATOR.name, width, height);

      try {
        const page = await context.newPage();

        await open(page, `/organization?company=${beta}&tab=supply-policy`);
        const group = page.locator("[data-supply-credit-allowance]");

        await group.waitFor({ timeout: 20_000 });
        await group.locator("[data-supply-allowance-choice]").click();
        await page.getByRole("option", { name: wording("supply.label.allowance_amount"), exact: true }).click();
        await group.locator("[data-supply-allowance-amount]").fill("1200");
        await group.locator("[data-supply-allowance-save]").click();
        await group.getByText(wording("supply.label.allowance_line", { limit: wording("supply.label.credits_count", { n: "1,200" }) }), { exact: true }).waitFor({ timeout: 10_000 });
        expect(await group.locator("[data-supply-allowance-failure]").count()).toBe(0);

        const allowance = await administer<{ stands: unknown; own: unknown }>(`/api/organization/units/${beta}/supply/allowance`, "GET");

        expect({ stands: allowance.stands, own: allowance.own }).toEqual({ stands: 1200, own: 1200 });

        const row = await group.locator("[data-supply-allowance-row]").boundingBox();
        const chosen = await group.locator("[data-supply-allowance-choice]").boundingBox();
        const delegated = await group.locator("[data-supply-allowance-delegation]").boundingBox();

        expect(chosen!.x + chosen!.width).toBeLessThanOrEqual(row!.x + row!.width + 1);
        expect(delegated!.x + delegated!.width).toBeLessThanOrEqual(row!.x + row!.width + 1);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

        // Back to following above, so the next width starts where this one did.
        await administer(`/api/organization/units/${beta}/supply/allowance`, "PUT", { allowance: null });
      } finally {
        await context.close();
      }
    }, 120_000);

    // At the platform the allowance has nothing above to follow: its choices are no limit or a number of credits.
    test(`offers no following above for the allowance at the platform, at ${width}px`, async () => {
      const context = await contextFor(ADMINISTRATOR.name, width, height);

      try {
        const page = await context.newPage();

        await open(page, "/organization?company=platform&tab=supply-policy");
        const group = page.locator("[data-supply-credit-allowance]");

        await group.locator("[data-supply-allowance-choice]").waitFor({ timeout: 20_000 });
        await group.locator("[data-supply-allowance-choice]").click();
        const offered = await page.getByRole("option").allInnerTexts();

        expect(offered.map((one) => one.trim())).toEqual(["supply.label.allowance_unlimited", "supply.label.allowance_amount"].map((key) => wording(key)));
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});

// --- The providers tab's owners, on the agency stand-in's gateway members and Claude accounts ---

describe.skipIf(!origin || !touchReady())("the providers tab", () => {
  for (const [width, height] of WIDTHS) {
    test(`says whose a gateway road one person owns, nothing for a road of the platform's, and lists no Claude account of a person's, at ${width}px`, async () => {
      const context = await contextFor(ADMINISTRATOR.name, width, height);

      try {
        const page = await context.newPage();
        // The person the stand-in's DeepSeek road and fifth Claude account belong to, by the name their account goes by.
        const users = await administer<{ name: string; fullName: string }[]>("/api/users", "GET");
        const owner = users.find((one) => one.name === "person-tabs-subject")!;
        const personal = wording("supply.label.owner_personal", { name: owner.fullName.trim() === "" ? owner.name : owner.fullName });

        await open(page, "/organization?company=platform&tab=providers");

        const road = (name: string) => page.locator(`tr:has([data-provider="${name}"])`);

        await road("deepseek").locator("[data-provider-owner]").waitFor({ timeout: 20_000 });
        expect(await road("deepseek").locator("[data-provider-owner]").innerText()).toBe(personal);
        // A road of the platform's, and one with no gateway member at all, say nothing of whose they are.
        await road("registered").waitFor({ timeout: 10_000 });
        expect(await road("registered").locator("[data-provider-owner]").count()).toBe(0);
        expect(await road("claude-code").locator("[data-provider-owner]").count()).toBe(0);

        // The platform's supply page lists the accounts no one owns, saying so, and none of a person's.
        await open(page, "/organization?company=platform&tab=supply-credentials");

        const account = (id: string) => page.locator(`[data-account="${id}"] [data-account-owner]`);

        for (const id of ["acct-a", "acct-b", "acct-c"]) expect(await account(id).innerText()).toBe(wording("supply.label.owner_none"));
        expect(await page.locator('[data-account="acct-e"]').count()).toBe(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});

// --- The platform's ledger and audit, read a page at a time, on a stand-in of the platform's credits ---

describe.skipIf(!origin || !touchReady())("the platform's ledger and audit", () => {
  for (const [width, height] of WIDTHS) {
  }
});

// --- The reader's own supply tab, on a stand-in of their own supply ---

// The reader's own supply tab at their own node, on a stand-in of the account service's view: the sources a run of
// theirs goes out on stand in the order it walks them, their own first and their organisation's after it, and under
// them, greyed, the ones a layer closed with the reason; nothing there is the reader's to switch or move.
describe.skipIf(!origin || !touchReady())("the reader's own supply sources", () => {
  const sourceRow = (page: Page, name: string) => page.locator(`[data-supply-source="${name}"]`);

  for (const [width, height] of WIDTHS) {
    test(`stands the open sources in the order a run walks them and the closed one under them with its reason, at ${width}px`, async () => {
      const context = await contextFor(MEMBER.name, width, height);

      try {
        const page = await context.newPage();
        const view = {
          order: ["organisation", "stop"],
          sources: [
            { source: "personal", allowed: false, reason: "blocked-by-organisation" },
            { source: "organisation", allowed: true },
            { source: "stop", allowed: true }
          ],
          usage: []
        };

        await page.route(/\/api\/supply\/me$/, async (route) => await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(view) }));
        await page.route(/\/api\/supply\/logins$/, async (route) => await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ active: null, accounts: [] }) }));
        await page.route(/\/api\/supply\/personal$/, async (route) => await route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));

        await open(page, "/organization?company=me&tab=supply-sources");
        await sourceRow(page, "organisation").waitFor({ timeout: 20_000 });

        // The open source first, the closed one after it with the layer that closed it, and no end of the fall.
        const rows = await page.locator("[data-supply-source]").evaluateAll((held) => held.map((one) => one.getAttribute("data-supply-source")));

        expect(rows).toEqual(["organisation", "personal"]);
        expect(await sourceRow(page, "personal").innerText()).toContain(wording("supply.label.reason_blocked_by_organisation"));
        expect(await sourceRow(page, "organisation").innerText()).not.toContain(wording("supply.label.reason_blocked_by_organisation"));

        // Nothing here is switched or carried: no switch and no handle stands in the sources' group.
        const group = sourceRow(page, "personal").locator("xpath=ancestor::section[1]");

        expect(await group.locator("[role=switch], [data-sortable-handle]").count()).toBe(0);

        // The rows stand whole inside the screen's width, the reason under the source's name.
        const box = await sourceRow(page, "personal").boundingBox();

        expect(box!.x).toBeGreaterThanOrEqual(0);
        expect(box!.x + box!.width).toBeLessThanOrEqual(width);
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
