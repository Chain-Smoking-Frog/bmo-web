import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { choosePage, platformTabs } from "./platform-tabs";
import { CONSOLE_LANGUAGE_TAGS, wordsStandWhole } from "./delegation-words";
import { wording, wordingIn } from "../../apps/web/shared/wording";

import type { Browser, BrowserContext, Locator, Page } from "playwright-core";

// The sidebar's organisation entry and the policies page (docs/web.md, 「Sidebar」 and 「System and organisation」, the
// policies and supply pages), and what a company decided read at a person's own node. The entry stands among the
// administrator services by its name, under their heading beside the store for a member who opens no other of them, and
// opens the organisation screen, which keeps its own settings menu; the policies page sets a company's instructions,
// persona and repositories for its people's agents, each with what the units below may do; and a person under the company reads the persona it locked as decided by the company,
// named, with nothing to change, and the supply its policy closed as closed by the organisation. Each is worked as a hand
// works it at a phone's width and a desk's: what a press lands on is the control it names, nothing runs off the side,
// and what a press does is read back off the screen after the page is read again.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ADMINISTRATOR = { name: "org-group", password: "fixture-password-3903" };
const PERSON = { name: "org-group-person", password: "fixture-password-3904" };
const HEAD = { name: "group-head", password: "fixture-password-3906" };
const RUN = Date.now().toString(36);
const WIDTHS = [1280, 360] as const;
const COMPANY_NAME = `group-${RUN}`;

let browser: Browser | null = null;
const cookies = new Map<string, string>();
let company = 0;
let team = 0;
let person = "";
let head = "";

async function login(account: { name: string; password: string }): Promise<string> {
  const answer = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(account) });

  expect(answer.ok).toBe(true);

  return answer.headers.get("set-cookie")!.split(";")[0]!;
}

// A call of the console's own API as the account named.
async function call<T>(account: string, path: string, method: string, body?: unknown): Promise<T> {
  const answer = await fetch(`${origin}${path}`, {
    method,
    headers: { cookie: cookies.get(account)!, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });

  expect({ path, status: answer.status, ok: answer.ok }).toMatchObject({ path, ok: true });

  return (answer.status === 204 ? null : await answer.json().catch(() => null)) as T;
}

async function administer<T>(path: string, method: string, body?: unknown): Promise<T> {
  return await call<T>(ADMINISTRATOR.name, path, method, body);
}

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  for (const account of [ADMINISTRATOR, PERSON, HEAD]) cookies.set(account.name, await login(account));

  // A company and a team under it, named for this run, with a head of the company keeping its settings, since the
  // administrator heads no unit of another company, and the person standing in the team and let personalise their BMO.
  company = (await administer<{ id: number }>("/api/organization/units", "POST", { name: COMPANY_NAME, parent: null })).id;
  team = (await administer<{ id: number }>("/api/organization/units", "POST", { name: `team-${RUN}`, parent: company })).id;
  const users = await administer<{ user: string; name: string }[]>("/api/users", "GET");

  person = users.find((one) => one.name === PERSON.name)!.user;
  head = users.find((one) => one.name === HEAD.name)!.user;
  await administer(`/api/organization/units/${company}/heads/${encodeURIComponent(head)}`, "PUT");
  await administer(`/api/organization/users/${encodeURIComponent(person)}/unit`, "PUT", { unit: team });
  // A person's permission is set by a head of their unit, a head of the company above it among them.
  await call(HEAD.name, `/api/organization/users/${encodeURIComponent(person)}/agent-permission`, "PUT", { setting: "allow" });

  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  if (person !== "" && team !== 0) await administer(`/api/organization/units/${team}/heads/${encodeURIComponent(person)}`, "DELETE").catch(() => null);
  if (head !== "" && company !== 0) await administer(`/api/organization/units/${company}/heads/${encodeURIComponent(head)}`, "DELETE").catch(() => null);
  await browser?.close();
}, BROWSER_HOOK_MS);

async function contextFor(account: string, width: number, locale = "ko-KR"): Promise<BrowserContext> {
  const context = await browser!.newContext({ viewport: { width, height: width < 600 ? 780 : 900 }, serviceWorkers: "block", reducedMotion: "reduce", locale });
  const cookie = cookies.get(account)!;
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

  return context;
}

async function standing(page: Page): Promise<void> {
  await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false, null, { timeout: 30_000 });
}

// Whether a press at the control's centre lands on the control itself, nothing standing over it, once what was open
// over the page has gone: a dialog closing fades for a moment over what it leaves.
async function reachable(control: Locator): Promise<boolean> {
  await control.scrollIntoViewIfNeeded();

  const lands = async (): Promise<boolean> =>
    await control.evaluate((element) => {
      const box = element.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);

      return hit !== null && (hit === element || element.contains(hit) || hit.contains(element));
    });

  for (let look = 0; look < 20; look += 1) {
    if (await lands()) return true;
    await control.page().waitForTimeout(100);
  }

  return await lands();
}

// Whether the page runs off its side: the document wider than the screen.
async function overflows(page: Page): Promise<boolean> {
  return await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
}

// The sidebar's administrator services, the section the organisation entry stands in, the phone's drawer opened
// first; the title bar's toggle answers only once the page has hydrated, so a press that opened nothing is made again.
async function organizationSection(page: Page, width: number): Promise<Locator> {
  const section = page.getByRole("navigation", { name: wording("screens.label.section_administration"), exact: true });
  const entry = section.getByRole("link", { name: wording("screens.label.organization"), exact: true });

  for (let press = 0; width < 1024 && press < 10 && !(await entry.isVisible()); press += 1) {
    await page.locator("[data-title-bar] [data-slot='toggle']").first().click();
    await entry.waitFor({ timeout: 2_000 }).catch(() => undefined);
  }
  await entry.waitFor({ timeout: 20_000 });

  return section;
}

// The names the sidebar's sections are called by, in their order.
async function sectionNames(page: Page): Promise<string[]> {
  const named = [wording("screens.label.section_administration"), wording("screens.label.organization"), wording("screens.label.section_application")];

  return await page.evaluate(
    (names) => [...document.querySelectorAll<HTMLElement>("nav[aria-label]")].filter((one) => one.checkVisibility()).map((one) => one.getAttribute("aria-label")!).filter((name) => names.includes(name)),
    named
  );
}

// A choice made in a select: the select pressed, then the option it opens.
async function choose(page: Page, select: Locator, option: string): Promise<void> {
  expect(await reachable(select)).toBe(true);
  await select.click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

describe.skipIf(!origin || !touchReady())("the organisation entry and the policies page", () => {
  for (const width of WIDTHS) {
    test(`the administrator's sidebar stands the organisation screen among the administrator services by its name, and the entry opens the screen with its settings menu, at ${width}px`, async () => {
      const context = await contextFor(ADMINISTRATOR.name, width);

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/rooms`, { waitUntil: "load" });
        await standing(page);

        const name = wording("screens.label.organization");
        const section = await organizationSection(page, width);

        // An entry among the administrator services, which stand by their names; no section of its own stands for it.
        const names = (await section.getByRole("link").allInnerTexts()).map((one) => one.trim());

        expect(names).toContain(name);
        expect(names).toEqual([...names].sort(new Intl.Collator("en").compare));
        expect(await sectionNames(page)).toEqual([wording("screens.label.section_administration"), wording("screens.label.section_application")]);
        expect(await section.locator('a[aria-current="page"]').count()).toBe(0);

        const entry = section.getByRole("link", { name, exact: true });

        expect(await reachable(entry)).toBe(true);
        await entry.click();
        await page.waitForURL((url) => url.pathname.endsWith("/organization"), { timeout: 15_000 });

        // The screen keeps its settings tree, every page of it the administrator's, and the entry is lit on any of them.
        // The tree holds the people page under the organisation's branch, and the policies page under the agents' branch,
        // where what a company sets for its people's agents stands.
        expect(await platformTabs(page)).toEqual(expect.arrayContaining([wording("roster.label.tab"), wording("organization.label.page_policies")]));

        const lit = await organizationSection(page, width);

        expect(await lit.locator('a[aria-current="page"]').allInnerTexts()).toEqual([name]);
        if (width < 1024) await page.keyboard.press("Escape");
        await choosePage(page, wording("organization.label.page_policies"));
        await page.waitForURL((url) => url.searchParams.get("tab") === "policies", { timeout: 15_000 });
        await page.locator("[data-org-agents]").waitFor({ timeout: 20_000 });

        const still = await organizationSection(page, width);

        expect(await still.locator('a[aria-current="page"]').allInnerTexts()).toEqual([name]);
        expect(await overflows(page)).toBe(false);
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`the company's head sets its instructions, persona, supply source and repositories on the policies page, each with what the units below may do, at ${width}px`, async () => {
      const context = await contextFor(HEAD.name, width);

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/organization?company=${company}&tab=policies`, { waitUntil: "load" });
        await standing(page);

        // The company's instructions, typed in their form and read back under the row after the page is read again.
        const words = `Keep every record of ${RUN} in the folder of ${width}.`;
        const change = page.locator("[data-org-instructions-change]");

        await change.waitFor({ timeout: 20_000 });
        expect(await reachable(change)).toBe(true);
        await change.click();

        const dialog = page.getByRole("dialog");

        await dialog.locator("[data-org-instructions-text]").fill(words);
        await dialog.getByRole("button", { name: wording("common.action.save"), exact: true }).click();
        await dialog.waitFor({ state: "hidden", timeout: 15_000 });
        await page.locator("[data-org-instructions-own]").getByText(words, { exact: true }).waitFor({ timeout: 15_000 });

        // The form closes at once untouched and with a change taken back, and asks before a change is thrown away.
        const discard = page.getByRole("button", { name: wording("common.action.discard"), exact: true });
        const text = dialog.locator("[data-org-instructions-text]");

        await change.click();
        await text.waitFor({ timeout: 10_000 });
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "hidden", timeout: 10_000 });
        await change.click();
        await text.fill(`${words} More.`);
        await text.fill(words);
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "hidden", timeout: 10_000 });
        expect(await discard.count()).toBe(0);
        await change.click();
        await text.fill(`${words} More.`);
        await page.keyboard.press("Escape");
        await discard.waitFor({ timeout: 10_000 });
        await discard.click();
        await text.waitFor({ state: "hidden", timeout: 10_000 });
        await page.locator("[data-org-instructions-own]").getByText(words, { exact: true }).waitFor({ timeout: 15_000 });

        // The persona left out, and locked for every unit below, in the one form the supervisor row's settings button
        // opens; its cells show both as words.
        const signup = page.locator("[data-signup-supervisors-table] [data-row-settings]");
        const signupForm = page.locator("[data-signup-supervisor-settings]").first();

        expect(await reachable(signup)).toBe(true);
        await signup.click();
        await choose(page, page.locator("[data-org-persona-field]"), wording("org_agents.label.persona_none"));
        await choose(page, page.locator("[data-org-delegation-field]"), wording("org_agents.label.delegation_lock"));
        // A width before may have left both so already, which leaves the form holding no change and closed as it is.
        const signupSave = page.locator("[data-signup-supervisor-save]");

        if (await signupSave.isEnabled()) await signupSave.click();
        else await page.getByRole("dialog").getByRole("button", { name: wording("common.action.cancel"), exact: true }).click();
        await signupSave.waitFor({ state: "detached", timeout: 10_000 });
        expect(await signupForm.count()).toBe(0);
        await page.waitForFunction((none) => document.querySelector("[data-org-persona-choice]")?.textContent?.includes(none) === true, wording("org_agents.label.persona_none"), { timeout: 15_000 });
        await page.waitForFunction((lock) => document.querySelector('[data-org-delegation="persona"]')?.textContent?.includes(lock) === true, wording("org_agents.label.delegation_lock"), { timeout: 15_000 });

        // The sign-up table of supervisors taken empty and given its row back: a person here signs up with no supervisor
        // while it stands empty.
        await page.locator("[data-signup-supervisor-remove]").click();
        await page.locator("[data-signup-supervisors-empty]").waitFor({ timeout: 15_000 });
        expect(await page.locator("[data-signup-supervisors-table]").count()).toBe(0);
        await page.locator("[data-signup-supervisor-add]").click();
        await page.locator("[data-signup-supervisors-table]").waitFor({ timeout: 15_000 });

        // Read again, everything stands as it was left.
        await page.reload({ waitUntil: "load" });
        await standing(page);
        await page.locator("[data-org-instructions-own]").getByText(words, { exact: true }).waitFor({ timeout: 20_000 });
        expect(await page.locator("[data-org-persona-choice]").textContent()).toContain(wording("org_agents.label.persona_none"));
        expect(await page.locator('[data-org-delegation="persona"]').textContent()).toContain(wording("org_agents.label.delegation_lock"));

        // The company's repositories stand on a page of their own, apart from the rules: one added there stands as a row
        // by its name and path.
        await page.goto(`${origin}/organization?company=${company}&tab=unit-repositories`, { waitUntil: "load" });
        await page.waitForURL((url) => url.searchParams.get("tab") === "repositories", { timeout: 15_000 });
        expect(await page.locator("[data-org-instructions-own]").count()).toBe(0);

        const name = `team-tools-${width}-${RUN}`;
        const add = page.locator('[data-organization-section="unit-repositories"] [data-section-add]');

        await add.waitFor({ timeout: 20_000 });
        await page.waitForFunction(() => document.querySelector('[data-organization-section="unit-repositories"] [data-section-add]')?.hasAttribute("disabled") === false, null, { timeout: 20_000 });

        expect(await reachable(add)).toBe(true);
        await add.click();
        await dialog.locator("[data-org-repository-name]").fill(name);
        await dialog.locator("[data-org-repository-path]").fill(`/srv/checkouts/${name}`);
        await dialog.getByRole("button", { name: wording("common.action.add"), exact: true }).click();

        const row = page.locator(`[data-org-repository="${name}"]`);

        await row.waitFor({ timeout: 15_000 });
        expect(await row.innerText()).toContain(`/srv/checkouts/${name}`);
        expect(await overflows(page)).toBe(false);

        // Read again, the row stands.
        await page.reload({ waitUntil: "load" });
        await row.waitFor({ timeout: 20_000 });

        // A removal is no head's, whatever the unit's link allows: the row offers its settings and nothing to take the
        // repository away (docs/web.md, 「Access」; the agency's `docs/repositories.md`, 「Removing a repository」).
        expect(await row.getByRole("button", { name: wording("org_agents.aria.repository_settings", { name }), exact: true }).count()).toBe(1);
        expect(await row.getByRole("button", { name: wording("org_agents.aria.repository_remove", { name }), exact: true }).count()).toBe(0);
        expect(await overflows(page)).toBe(false);
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`a person under the company reads the persona and the supply it decided as the company's, with nothing to change, and the sidebar stands the organisation entry for them before and after they head a unit, at ${width}px`, async () => {
      const context = await contextFor(PERSON.name, width);

      try {
        const page = await context.newPage();

        // Personal supply closed by the company's policy, the platform's own sources standing as they are.
        await administer(`/api/supply/org/${company}`, "PUT", { allowed: [], order: ["stop"] });

        // Their own agents at their own node: the persona's choice the company locked stands as the company's, off and not
        // theirs to change, read by the route the own BMO row's persona cell reads (a person with no BMO of their own has
        // no such row, and the console stands them none).
        await page.goto(`${origin}/organization?company=me&tab=agents`, { waitUntil: "load" });
        await standing(page);

        const persona = (await (await page.request.get(`${origin}/api/account/agent-persona`)).json()) as { on: boolean; decided: unknown };

        expect(persona.on).toBe(false);
        expect(persona.decided).not.toBeNull();
        expect(await page.locator("[data-persona-follow]").count()).toBe(0);
        expect(await overflows(page)).toBe(false);

        // Their own supply at their own node: personal supply the company's policy closed reads closed by the organisation, with no
        // control on its row.
        await page.goto(`${origin}/organization?company=me&tab=supply`, { waitUntil: "load" });
        await standing(page);

        const source = page.locator('[data-supply-source="personal"]');

        await source.waitFor({ timeout: 20_000 });
        expect(await source.innerText()).toContain(wording("supply.label.reason_blocked_by_organisation"));
        expect(await source.locator("button, [role='switch'], input").count()).toBe(0);
        expect(await overflows(page)).toBe(false);

        // The entry stands for them already, heading nothing of the company: the screen holds their own link of the
        // chain, whose agents and supply pages they have just read (docs/web.md, 「Sidebar」).
        await page.goto(`${origin}/rooms`, { waitUntil: "load" });
        await standing(page);
        await organizationSection(page, width);

        // A head of the team who opens no other administrator service: the section stands for them under its heading
        // with the organisation entry and the store, every reader with a user's two rows.
        await administer(`/api/organization/units/${team}/heads/${encodeURIComponent(person)}`, "PUT");
        await page.goto(`${origin}/rooms`, { waitUntil: "load" });
        await standing(page);

        const section = await organizationSection(page, width);
        const rows = [wording("screens.label.catalogue"), wording("screens.label.organization")];

        expect((await section.getByRole("link").allInnerTexts()).map((one) => one.trim())).toEqual(rows);
        expect((await section.innerText()).split("\n").map((one) => one.trim()).filter((one) => one !== "")).toEqual([wording("screens.label.section_administration"), ...rows]);
        expect(await sectionNames(page)).not.toContain(wording("screens.label.organization"));
      } finally {
        await context.close();
        await administer(`/api/organization/units/${team}/heads/${encodeURIComponent(person)}`, "DELETE").catch(() => null);
        await administer(`/api/supply/org/${company}`, "DELETE").catch(() => null);
      }
    }, 120_000);
  }

  for (const width of WIDTHS) {
    for (const { language, locale } of CONSOLE_LANGUAGE_TAGS) {
      test(`the sign-up supervisor's settings dialog reads the delegation row's three words whole in ${language} at ${width}px`, async () => {
        const context = await contextFor(HEAD.name, width, locale);

        try {
          const page = await context.newPage();

          await page.goto(`${origin}/organization?company=${company}&tab=policies`, { waitUntil: "load" });
          await standing(page);

          // The row's settings form, its two fields one above the other below md; the choices are drafts, so the
          // dialog is closed over them and nothing of the company is written.
          const signup = page.locator("[data-signup-supervisors-table] [data-row-settings]");

          await signup.waitFor({ timeout: 20_000 });
          expect(await reachable(signup)).toBe(true);
          await signup.click();
          await page.locator("[data-org-delegation-field]").waitFor({ timeout: 10_000 });

          await wordsStandWhole(page, { selector: '[role="dialog"] [data-delegation-select]', phone: false, language });

          // The choices are drafts: the dialog is closed over them by its foot's cancel, the change thrown away where
          // it asks, so nothing of the company is written from here. The screen speaks the test's language, so its
          // buttons are named in that language's pack.
          const words = wordingIn(language);

          await page.getByRole("dialog").getByRole("button", { name: words("common.action.cancel"), exact: true }).click();
          const discard = page.getByRole("button", { name: words("common.action.discard"), exact: true });

          if (await discard.isVisible().catch(() => false)) await discard.click();
          await page.locator("[data-org-delegation-field]").waitFor({ state: "detached", timeout: 10_000 });
        } finally {
          await context.close();
        }
      }, 120_000);
    }
  }
});
