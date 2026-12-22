import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { contrast } from "./contrast";
import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { pageOpen, platformTabs } from "./platform-tabs";
import { leaveFocus, pickUp } from "./row-carry";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, BrowserContext, Locator, Page } from "playwright-core";

// The settings dialog holds what a person sets for themselves alone, and the merged screen the organisation, the
// people in it and what is set for the platform itself at its platform node, a tab to a section;
// the organisation's units tab stands the units as a tree beside the unit chosen, the tree a bottom drawer on a narrow
// screen (docs/web.md, 「Settings」, 「System and organisation」).
// The tree opens and closes each branch in place, three levels deep, without choosing. Several people chosen at once,
// a run of them by Shift, move into another unit with their roles in one act after its preview, and a preview
// closed moves nobody. The tree and the unit chosen are regions of their own behind a splitter, every name and path
// whole, and every other tab stands in a reading column centred in the body. Each is read at a desk's width
// and a phone's, in light and in dark, by the administrator and by a member who heads
// a unit and one who heads none.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ADMINISTRATOR = { name: "org-settings", password: "fixture-password-2666" };
const MEMBER = { name: "org-member", password: "fixture-password-2667" };
// The people moved together, who stand in the console's fixture and never sign in.
const MOVERS = ["org-move-a", "org-move-b", "org-move-c"];
const RUN = Date.now().toString(36);

// The names the settings dialog is asked about: the reader's own sections, in the order the list stands them, then the
// labels of the tabs of the organisation screen and of the administrator's screen that the dialog holds no section
// for. A name standing in the dialog that no reader's expectation lists is a finding (docs/web.md, 「Settings」).
const SECTION_POOL = [
  "settings.label.account",
  "settings.label.authentication",
  "settings.label.sign_ins",
  "org_memory.label.shared_mine",
  "settings.label.machine",
  "settings.label.personal_apps",
  "settings.label.skills",
  "settings.label.theme",
  "settings.label.palette",
  "settings.label.notifications",
  "settings.label.briefing",
  "settings.label.hearing",
  "settings.label.secrets",
  "organization.label.tab_supervisors",
  "organization.label.tab_declarations",
  "organization.label.tab_agent_rules",
  "apps.label.tab",
  "supply.label.tab",
  "settings.label.invites",
  "settings.label.permissions",
  "settings.label.providers",
  "secrets.label.kinds",
  "research.title.supervisor"
];
const PERSONAL = ["settings.label.account", "settings.label.authentication", "settings.label.sign_ins", "org_memory.label.shared_mine", "settings.label.machine", "settings.label.personal_apps", "settings.label.skills", "settings.label.theme", "settings.label.palette"];

let browser: Browser | null = null;
const cookies = new Map<string, string>();
let company = 0;
let team = 0;
let part = 0;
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

  expect({ path, status: answer.status, ok: answer.ok }).toMatchObject({ path, ok: true });

  return (answer.status === 204 ? null : await answer.json().catch(() => null)) as T;
}

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  cookies.set(ADMINISTRATOR.name, await login(ADMINISTRATOR));
  cookies.set(MEMBER.name, await login(MEMBER));

  // A company, a team under it and a part under the team, named for this run, with the member standing in the team.
  company = (await administer<{ id: number }>("/api/organization/units", "POST", { name: `company-${RUN}`, parent: null })).id;
  team = (await administer<{ id: number }>("/api/organization/units", "POST", { name: `team-${RUN}`, parent: company })).id;
  part = (await administer<{ id: number }>("/api/organization/units", "POST", { name: `part-${RUN}`, parent: team })).id;
  member = (await administer<{ user: string; name: string }[]>("/api/users", "GET")).find((one) => one.name === MEMBER.name)!.user;
  await administer(`/api/organization/users/${encodeURIComponent(member)}/unit`, "PUT", { unit: team });

  // The member heads nothing to begin with: a unit an earlier run of this file left them heading would choose its
  // company and its pages for them on a screen asked with no company.
  for (const unit of await administer<{ id: number; heads: string[] }[]>("/api/organization/units", "GET")) {
    if (unit.heads.includes(member)) await administer(`/api/organization/units/${unit.id}/heads/${encodeURIComponent(member)}`, "DELETE");
  }

  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  if (member !== "" && team !== 0) await administer(`/api/organization/units/${team}/heads/${encodeURIComponent(member)}`, "DELETE").catch(() => null);
  await browser?.close();
}, BROWSER_HOOK_MS);

async function contextFor(account: string, width: number, height: number, scheme: "light" | "dark"): Promise<BrowserContext> {
  const context = await browser!.newContext({ viewport: { width, height }, locale: "ko-KR", colorScheme: scheme, serviceWorkers: "block", reducedMotion: "reduce" });
  const cookie = cookies.get(account)!;
  const at = cookie.indexOf("=");

  await context.addCookies([
    { name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! },
    { name: "nuxt-color-mode", value: scheme, url: origin! }
  ]);

  return context;
}

// The console's app standing on the page once it has taken it over.
async function standing(page: Page): Promise<void> {
  await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false, null, { timeout: 30_000 });
}

// The section names the settings dialog lists, opened at its account section over the reader's home.
async function dialogSections(page: Page, home: string): Promise<string[]> {
  await page.goto(`${origin}${home}?settings=account`, { waitUntil: "load" });
  await standing(page);

  // On a phone the address goes into the section, over the list; its back arrow returns to the list.
  const back = page.getByRole("button", { name: wording("settings.action.back"), exact: true });

  if (await back.waitFor({ timeout: 5_000 }).then(() => true, () => false)) await back.click();

  const dialog = page.getByRole("dialog").first();

  await dialog.waitFor({ timeout: 20_000 });
  await dialog.getByText(wording("settings.label.account"), { exact: true }).first().waitFor({ timeout: 10_000 });

  const named = SECTION_POOL.map((key) => wording(key));
  const shown: string[] = [];

  for (const name of named) {
    if ((await dialog.getByRole("link", { name, exact: true }).or(dialog.getByRole("button", { name, exact: true })).count()) > 0) shown.push(name);
  }

  return shown;
}

// The pages of the organisation screen as its settings tree names them.
async function tabNames(page: Page): Promise<string[]> {
  return await platformTabs(page);
}

// Nothing on the page runs past the screen's edge sideways.
async function overflow(page: Page): Promise<number> {
  return await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

// The organisation tree where it stands: in the dialog the scope bar's organisation button opens, at every width.
async function unitTree(page: Page, width: number): Promise<Locator> {
  void width;
  await page.locator("[data-organization-scope-node='organization']").click();

  const drawer = page.getByRole("dialog").last();

  await drawer.waitFor({ timeout: 10_000 });

  return drawer;
}

describe.skipIf(!origin || !touchReady())("the settings dialog and the organisation settings screen", () => {
  for (const [width, height] of [[1280, 900], [360, 780]] as const) {
    // The server draws the page before it knows the reader heads a company, so the tab asked for is drawn only once
    // who reads is known, and the page then holds that tab alone (docs/web.md, 「System and organisation」).
    test(`a company head opening the roles and kinds tab by its address finds that tab alone, at ${width}px`, async () => {
      await administer(`/api/organization/units/${company}/heads/${encodeURIComponent(member)}`, "PUT");

      const context = await contextFor(MEMBER.name, width, height, "light");
      const column = (page: Page) => page.locator("[data-organization-column]");

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/organization?company=${company}&tab=catalogue`, { waitUntil: "load" });

        for (const pass of ["opened", "reloaded"]) {
          if (pass === "reloaded") await page.reload({ waitUntil: "load" });

          await standing(page);
          await page.locator("[data-organization-tabs]").getByText(wording("catalogue.label.kinds"), { exact: true }).waitFor({ timeout: 20_000 });
          // A head of a company edits the units under it, writes the org memory of the units they head, sets the policies
          // of their people's agents and manages that company's supply, so the chart, policies, org memory and supply
          // pages stand for them too (docs/web.md, 「System and organisation」).
          expect({ pass, tabs: await tabNames(page) }).toEqual({ pass, tabs: ["organization.label.chart", "roster.label.tab", "catalogue.label.tab", "settings.label.invites", "agents.label.tab_repositories", "org_memory.label.tab", "organization.label.page_supply", "apps.label.tab", "org_storage.label.tab", "organization.label.page_mail", "security.label.security_tab", "organization.label.page_credentials", "organization.label.page_agent_policies", "organization.label.page_use_policies"].map((key) => wording(key)) });
          expect(await pageOpen(page)).toBe(wording("catalogue.label.tab"));
          expect({ pass, invites: await column(page).getByText(wording("invites.label.open"), { exact: true }).count() }).toEqual({ pass, invites: 0 });
        }

        // With no tab named, the company arrives on its first page, the chart, which holds the head's unit tree.
        await page.goto(`${origin}/organization?company=${company}`, { waitUntil: "load" });
        await standing(page);
        await page.locator(`[data-unit-tree-row="${team}"]`).waitFor({ timeout: 20_000 });
        expect(await page.locator("[data-organization-waiting]").count()).toBe(0);
        expect(await pageOpen(page)).toBe(wording("organization.label.chart"));
      } finally {
        await context.close();
        await administer(`/api/organization/units/${company}/heads/${encodeURIComponent(member)}`, "DELETE").catch(() => null);
      }
    }, 120_000);

    for (const scheme of ["light", "dark"] as const) {
      test(`a member's, heading a unit and heading none, at ${width}px in ${scheme}`, async () => {
        await administer(`/api/organization/units/${team}/heads/${encodeURIComponent(member)}`, "DELETE").catch(() => null);

        const context = await contextFor(MEMBER.name, width, height, scheme);

        try {
          const page = await context.newPage();

          expect(await dialogSections(page, "/rooms")).toEqual(PERSONAL.map((key) => wording(key)));

          // The sidebar's organisation entry, among the administrator services: it stands for every reader with a
          // user of the account service, a member who heads nothing among them, the screen holding their own link of
          // the chain for each of them (docs/web.md, 「Sidebar」, 「System and organisation」).
          // An invitation's dialog may still stand over the page as the entry is looked for, which hides the sidebar from
          // the page's roles, so the entry is found by its section's own label and its address.
          const entry = page.locator(`nav[aria-label="${wording("screens.label.section_administration")}"] a[href$="/organization"]`);

          if (width >= 1024) {
            expect(await entry.count()).toBe(1);

            // Chosen at their own link of the chain, the screen holds exactly the tabs declaring a view of that link,
            // arrives on the first of them and draws that view (docs/web.md, 「System and organisation」, a link node's row).
            await page.goto(`${origin}/organization?company=me`, { waitUntil: "load" });
            await standing(page);
            const row = await tabNames(page);

            expect(row).toEqual([wording("organization.label.page_agents"), wording("agents.label.tab_repositories"), wording("organization.label.page_supply"), wording("apps.label.tab"), wording("organization.label.page_credentials"), wording("organization.label.page_agent_policies")]);
            expect(await pageOpen(page)).toBe(wording("organization.label.page_agents"));
            expect(await page.locator("[data-own-agents]").count()).toBe(1);
            expect(await page.locator("[data-organization-body]").count()).toBe(1);
            expect(await overflow(page)).toBeLessThanOrEqual(0);
          }

          await administer(`/api/organization/units/${team}/heads/${encodeURIComponent(member)}`, "PUT");
          // A head reading no agent section holds no agents page at a company: once who reads is known, the address naming
          // it opens the first page they hold, and the menu holds no page that could only say it has nothing to set, the
          // org memory and the supply among the pages a unit's head holds (docs/web.md, 「System and organisation」).
          await page.goto(`${origin}/organization?company=${company}&tab=agents`, { waitUntil: "load" });
          await standing(page);
          await page.waitForURL((url) => url.searchParams.get("tab") !== "agents", { timeout: 20_000 });

          const deadline = Date.now() + 20_000;

          while (!(await tabNames(page)).includes(wording("organization.label.page_supply")) && Date.now() < deadline) await page.waitForTimeout(500);
          expect(await tabNames(page)).toEqual([wording("organization.label.chart"), wording("roster.label.tab"), wording("settings.label.invites"), wording("agents.label.tab_repositories"), wording("org_memory.label.tab"), wording("organization.label.page_supply"), wording("apps.label.tab"), wording("org_storage.label.tab"), wording("organization.label.page_mail"), wording("security.label.security_tab"), wording("organization.label.page_credentials"), wording("organization.label.page_agent_policies"), wording("organization.label.page_use_policies")]);

          // A head asks for a link into their unit from the invitations page's add and its dialog, and the service
          // takes the ask as theirs: a link stands among the open ones, or, where the deployment names no machine hub
          // to bind the new account to, the service's refusal says so in the pack's words rather than that they may
          // not invite.
          const drop = page.locator("[data-invite-drop]");

          await page.goto(`${origin}/organization?company=${company}&tab=invites`, { waitUntil: "load" });
          await standing(page);
          await page.locator(`[aria-label="${wording("invites.status.loading")}"]`).waitFor({ state: "detached", timeout: 20_000 });

          const open = await drop.count();
          const create = page.getByRole("button", { name: wording("invites.label.make"), exact: true });

          await create.and(page.locator(":enabled")).waitFor({ timeout: 10_000 });
          await create.click();
          // Opened on the organisation itself, the dialog chooses no unit: one is pressed for the link.
          await page.getByRole("dialog").getByRole("treeitem").first().click();
          await page.getByRole("button", { name: wording("invites.action.make"), exact: true }).click();

          const answered = await page.waitForFunction(
            ([before, refusal]) => {
              const made = document.querySelectorAll("[data-invite-drop]").length === before + 1;
              const refused = document.querySelector('[role="dialog"] [role="alert"]')?.textContent?.trim() === refusal;

              return made ? "made" : refused ? "refused" : false;
            },
            [open, wording("invites.error.no_hub")] as const,
            { timeout: 10_000 }
          );

          if ((await answered.jsonValue()) === "made") {
            await drop.last().click();
            await page.waitForFunction((before) => document.querySelectorAll("[data-invite-drop]").length === before, open, { timeout: 10_000 });
          }

          if (width >= 1024) await entry.first().waitFor({ timeout: 20_000 });

          expect(await overflow(page)).toBeLessThanOrEqual(0);
        } finally {
          await context.close();
          await administer(`/api/organization/units/${team}/heads/${encodeURIComponent(member)}`, "DELETE").catch(() => null);
        }
      }, 120_000);
    }
  }

  test("a unit's head is taken off by its own button, spinning until the answer lands", async () => {
    await administer(`/api/organization/units/${team}/heads/${encodeURIComponent(member)}`, "PUT");

    const context = await contextFor(ADMINISTRATOR.name, 1280, 900, "light");

    try {
      const page = await context.newPage();
      let release: () => void = () => undefined;
      const held = new Promise<void>((resolve) => (release = resolve));

      await page.goto(`${origin}/organization?tab=unit-detail&unit=${team}`, { waitUntil: "load" });
      await standing(page);
      await page.route(/\/api\/organization\/units\/\d+\/heads\//, async (route) => {
        await held;
        await route.continue();
      });

      const remove = page.locator(`[data-unit-chosen="${team}"] [data-unit-head] button`).first();

      await remove.click();
      await remove.locator(".animate-spin").waitFor({ timeout: 10_000 });
      release();
      await remove.waitFor({ state: "detached", timeout: 10_000 });
    } finally {
      await context.close();
    }
  }, 90_000);

  for (const [width, height] of [[1280, 800], [360, 780]] as const) {
    test(`the org memory tab stands for the node chosen in the tree, saying so where the reader writes none of it, at ${width}px`, async () => {
      // The member heads the team, so they write its memory and none of the company's own.
      await administer(`/api/organization/units/${team}/heads/${encodeURIComponent(member)}`, "PUT");
      const context = await contextFor(MEMBER.name, width, height, "light");

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/organization?tab=memory&company=${company}`, { waitUntil: "load" });
        await standing(page);
        expect(await page.locator("[data-org-memory-not-writer]").innerText({ timeout: 20_000 })).toBe(wording("org_memory.label.choose_unit"));
        expect(await page.locator("[data-org-memory-own]").count()).toBe(0);

        // The team chosen in the tree is the unit the tab stands for: its memory is asked for, and the line goes.
        // The brain behind that read is no part of this console, so what it answers is not read here.
        const tree = await unitTree(page, width);
        const asked = page.waitForRequest((request) => new URL(request.url()).pathname.endsWith(`/api/organization/memory/${team}`), { timeout: 20_000 });

        await tree.locator('[role="treeitem"]', { hasText: `team-${RUN}` }).locator("[data-choice-tree-row]").click();
        await page.waitForURL((url) => url.searchParams.get("unit") === String(team) && url.searchParams.get("tab") === "memory", { timeout: 15_000 });
        await asked;
        await page.locator("[data-org-memory-not-writer]").waitFor({ state: "detached", timeout: 10_000 });
        expect(await overflow(page)).toBeLessThanOrEqual(0);
      } finally {
        await context.close();
        await administer(`/api/organization/units/${team}/heads/${encodeURIComponent(member)}`, "DELETE").catch(() => null);
      }
    }, 120_000);
  }

  for (const [width, height] of [[1280, 800], [360, 780]] as const) {
    test(`several people move into another unit with their roles in one confirmed act, at ${width}px`, async () => {
      // Two units of this run and width, the three people standing in the first, the first of them its head.
      const from = (await administer<{ id: number }>("/api/organization/units", "POST", { name: `from-${width}-${RUN}`, parent: company })).id;
      const to = (await administer<{ id: number }>("/api/organization/units", "POST", { name: `to-${width}-${RUN}`, parent: company })).id;
      const everyone = await administer<{ user: string; name: string }[]>("/api/users", "GET");
      const [first, second, third] = MOVERS.map((name) => everyone.find((one) => one.name === name)!.user);

      for (const user of [first!, second!, third!]) await administer(`/api/organization/users/${encodeURIComponent(user)}/unit`, "PUT", { unit: from });
      await administer(`/api/organization/units/${from}/heads/${encodeURIComponent(first!)}`, "PUT");

      const unitRow = async (id: number) => (await administer<{ id: number; heads: string[]; members: string[] }[]>("/api/organization/units", "GET")).find((one) => one.id === id)!;
      const context = await contextFor(ADMINISTRATOR.name, width, height, "light");

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/organization?tab=unit-members&unit=${from}`, { waitUntil: "load" });
        await standing(page);

        const rowOf = (name: string) => page.locator(":is(tr, li):has([data-unit-member])").filter({ hasText: name });

        await rowOf(MOVERS[2]!).waitFor({ timeout: 20_000 });

        // The first pressed, the third pressed with Shift: the run of three is chosen.
        await rowOf(MOVERS[0]!).locator("[data-member-check]").click();
        await rowOf(MOVERS[2]!).locator("[data-member-check]").click({ modifiers: ["Shift"] });
        expect(await page.locator("[data-unit-chosen-count]").innerText()).toBe(wording("organization.label.chosen", { count: "3" }));

        // The unit they go to and the second made its head, then who goes where, shown before anything is written.
        const preview = async (): Promise<void> => {
          await page.locator("[data-unit-move]").click();

          const dialog = page.getByRole("dialog").last();

          await dialog.locator("[data-move-to]").click();
          await page.getByRole("option", { name: `company-${RUN} › to-${width}-${RUN}`, exact: true }).click();
          await dialog.locator("[data-move-person]").filter({ hasText: MOVERS[1]! }).locator("[data-move-role]").click();
          await page.getByRole("option", { name: wording("organization.label.role_head"), exact: true }).click();
          await dialog.locator("[data-move-preview-open]").click();
          await dialog.locator("[data-move-row]").nth(2).waitFor({ timeout: 10_000 });
        };

        await preview();

        const rows = page.getByRole("dialog").last().locator("[data-move-row]");
        const said = await rows.allInnerTexts();

        expect(said).toHaveLength(3);
        for (const row of said) expect(row).toContain(`company-${RUN} › from-${width}-${RUN} → company-${RUN} › to-${width}-${RUN}`);
        expect(said[0]).toContain(wording("organization.label.head_dropped", { unit: `from-${width}-${RUN}` }));
        expect(said[0]).toContain(`${wording("organization.label.role_head")} → ${wording("organization.label.role_member")}`);
        expect(said[1]).toContain(`${wording("organization.label.role_member")} → ${wording("organization.label.role_head")}`);
        expect((await contrast(page, "[data-move-row] > span, [data-unit-chosen-count]")).filter((one) => one.ratio < 4.5)).toEqual([]);
        expect(await overflow(page)).toBeLessThanOrEqual(0);

        // Closed at the preview, the move writes nothing.
        await page.getByRole("dialog").last().locator("[data-move-cancel]").click();
        await page.getByRole("button", { name: wording("common.action.discard"), exact: true }).click();
        await page.locator("[data-move-preview]").waitFor({ state: "detached", timeout: 10_000 });
        expect(await unitRow(from)).toMatchObject({ heads: [first], members: [first, second, third] });
        expect(await unitRow(to)).toMatchObject({ heads: [], members: [] });

        // Confirmed, the three move in one act, the second as the head and the first no longer heading the unit left.
        await preview();
        await page.getByRole("dialog").last().locator("[data-move-apply]").click();
        await page.locator("[data-move-preview]").waitFor({ state: "detached", timeout: 10_000 });
        await page.locator("[data-unit-member]").first().waitFor({ state: "detached", timeout: 10_000 });
        expect(await unitRow(to)).toMatchObject({ heads: [second], members: [first, second, third] });
        expect(await unitRow(from)).toMatchObject({ heads: [], members: [] });
        expect(await overflow(page)).toBeLessThanOrEqual(0);
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});

// A company's catalogue list is the layer's sortable list inside its form (docs/web.md, 「Changing an order」): an entry
// carried a place and back leaves nothing to ask on close, one standing moved asks, the question's way back keeps the
// form with the order as it stands, and the save writes that order. The company's lists are served to the page here.
describe.skipIf(!origin || !touchReady())("a company's catalogue carried in its form", () => {
  test("closes asking nothing once an entry is carried back, asks while it stands moved, and saves the order", async () => {
    // The member heads the company, which is what opens its catalogue to them.
    await administer(`/api/organization/units/${company}/heads/${encodeURIComponent(member)}`, "PUT");

    const context = await contextFor(MEMBER.name, 1280, 900, "light");
    const kinds = [
      { key: "team", name: "Team" },
      { key: "group", name: "Group" },
      { key: "office", name: "Office" }
    ];
    const writes: unknown[] = [];

    await context.route(/\/api\/organization\/companies\/[^/]+\/(unit-kinds|roles)$/, async (route) => {
      if (route.request().method() === "PUT") {
        writes.push(route.request().postDataJSON());
        await route.fulfill({ json: {} });

        return;
      }

      await route.fulfill({ json: route.request().url().endsWith("/roles") ? [] : kinds });
    });

    try {
      const page = await context.newPage();
      const discard = page.getByRole("button", { name: wording("common.action.discard"), exact: true });
      const names = async (): Promise<string[]> => await page.locator("[data-catalogue-row] [data-catalogue-name]").evaluateAll((fields) => fields.map((field) => (field as HTMLInputElement).value));
      const handle = (name: string): Locator => page.getByRole("button", { name: wording("common.aria.move_named", { name }), exact: true });
      const carry = async (name: string, key: "ArrowUp" | "ArrowDown"): Promise<void> => {
        await pickUp(handle(name));
        await handle(name).press(key);
        await handle(name).press("Space");
      };
      const open = async (): Promise<void> => {
        // The kinds are the page's second tab.
        await page.locator("[data-organization-tabs]").getByText(wording("catalogue.label.kinds"), { exact: true }).click();
        await page.locator('[data-catalogue-list="unit-kinds"] [data-catalogue-edit]').click();
        await page.locator("[data-catalogue-rows]").waitFor({ timeout: 20_000 });
      };

      await page.goto(`${origin}/organization?company=${company}&tab=catalogue`, { waitUntil: "load" });
      await standing(page);
      await open();
      expect(await names()).toEqual(["Team", "Group", "Office"]);

      // Carried a place and back, the form holds no change, and closing it asks nothing.
      await carry("Team", "ArrowDown");
      expect(await names()).toEqual(["Group", "Team", "Office"]);
      await carry("Team", "ArrowUp");
      expect(await names()).toEqual(["Team", "Group", "Office"]);
      await leaveFocus(page);
      await page.keyboard.press("Escape");
      await page.locator("[data-catalogue-rows]").waitFor({ state: "hidden", timeout: 10_000 });
      expect(await discard.count()).toBe(0);

      // Standing moved, closing asks; the question's way back keeps the form and the order, and the save writes it.
      await open();
      await carry("Team", "ArrowDown");
      expect(await names()).toEqual(["Group", "Team", "Office"]);
      await leaveFocus(page);
      await page.keyboard.press("Escape");
      await discard.waitFor({ timeout: 10_000 });
      await page.keyboard.press("Escape");
      await discard.waitFor({ state: "hidden", timeout: 10_000 });
      expect(await page.locator("[data-catalogue-rows]").count()).toBe(1);
      expect(await names()).toEqual(["Group", "Team", "Office"]);
      await page.locator("[data-catalogue-save]").click();
      await page.waitForFunction(() => document.querySelector("[data-catalogue-rows]") === null, null, { timeout: 10_000 });
      expect(writes).toEqual([{ kinds: [{ key: "group", name: "Group" }, { key: "team", name: "Team" }, { key: "office", name: "Office" }] }]);
    } finally {
      await context.close();
      await administer(`/api/organization/units/${company}/heads/${encodeURIComponent(member)}`, "DELETE").catch(() => null);
    }
  }, 120_000);
});
