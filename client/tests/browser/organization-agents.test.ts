import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { CONSOLE_LANGUAGE_TAGS, wordsStandWhole } from "./delegation-words";
import { wording, wordingIn } from "../../apps/web/shared/wording";

import type { Browser, BrowserContext, Locator, Page } from "playwright-core";

// An organisation's agents and its own supply (docs/web.md, 「System and organisation」, the policies and supply sections, and 「The join
// page」): the supply tab's group of the unit's own supply and its keys, the providers and models its people may use, the policies section's declarations with a road for each agent it declares, and what
// its people may change of the agents it supplies. Each is worked as a hand works it at a phone's width and a desk's: what a
// press lands on is the control it names, nothing runs off the side, and what a press does is read back off the screen
// after the page is read again.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up, whose
// agency stand-in keeps a unit's keys and its declarations as the agency does.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ADMINISTRATOR = { name: "org-agents", password: "fixture-password-3901" };
const HEAD = { name: "agents-head", password: "fixture-password-3907" };
const RUN = Date.now().toString(36);
const WIDTHS = [360, 1280] as const;

let browser: Browser | null = null;
const cookies = new Map<string, string>();
let company = 0;
let head = "";

async function login(account: { name: string; password: string }): Promise<string> {
  const answer = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(account) });

  expect(answer.ok).toBe(true);

  return answer.headers.get("set-cookie")!.split(";")[0]!;
}

// A call of the console's own API as the administrator.
async function administer(path: string, method: string, body?: unknown): Promise<Response> {
  const answer = await fetch(`${origin}${path}`, {
    method,
    headers: { cookie: cookies.get(ADMINISTRATOR.name)!, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });

  expect({ path, status: answer.status, ok: answer.ok }).toMatchObject({ path, ok: true });

  return answer;
}

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  for (const account of [ADMINISTRATOR, HEAD]) cookies.set(account.name, await login(account));

  // A company of this run's, with a head keeping its settings, since the administrator heads no unit of another company.
  company = ((await (await administer("/api/organization/units", "POST", { name: `agents-${RUN}`, parent: null })).json()) as { id: number }).id;
  head = ((await (await administer("/api/users", "GET")).json()) as { user: string; name: string }[]).find((one) => one.name === HEAD.name)!.user;
  await administer(`/api/organization/units/${company}/heads/${encodeURIComponent(head)}`, "PUT");
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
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

// Whether a press at the control's centre lands on the control itself, nothing standing over it.
async function reachable(control: Locator): Promise<boolean> {
  await control.scrollIntoViewIfNeeded();

  return await control.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);

    return hit !== null && (hit === element || element.contains(hit) || hit.contains(element));
  });
}

// Whether the page runs off its side: the document wider than the screen.
async function overflows(page: Page): Promise<boolean> {
  return await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
}

// A choice picked from a select: the select pressed, the choice in the one list it opened, and that list gone before
// anything under it is pressed.
async function choose(page: Page, select: Locator, choice: string): Promise<void> {
  await select.click();

  const list = page.getByRole("listbox");

  await list.getByRole("option", { name: choice, exact: true }).click();
  await list.waitFor({ state: "detached", timeout: 10_000 });
}

async function tab(page: Page, name: string): Promise<void> {
  await page.goto(`${origin}/organization?company=${company}&tab=${name}`, { waitUntil: "load" });
  await standing(page);
}

describe.skipIf(!origin || !touchReady())("an organisation's agents", () => {
  for (const width of WIDTHS) {
    test(`the company's head closes a person's local AI there, the administrator opens organisation supply to it, and the head adds a key of its own at ${width}px`, async () => {
      const context = await contextFor(HEAD.name, width);
      const page = await context.newPage();

      // The sources stand on the policies page; the company's own keys on the supply page.
      await tab(page, "supply-policy");

      const sources = page.locator("[data-agent-supply]");

      await sources.locator("[data-agent-supply-organisation]").waitFor({ timeout: 20_000 });
      expect(await sources.locator("[data-agent-source]").evaluateAll((rows) => rows.map((row) => (row as HTMLElement).dataset.agentSource))).toEqual(["organisation", "personal-local-ai"]);

      // A person's own local AI stands open until a link closes it; closed at the company it reads closed again, and
      // opened again it follows above.
      const local = sources.locator('[data-agent-source="personal-local-ai"]');
      const localSwitch = '[data-agent-source="personal-local-ai"] [role="switch"]';

      expect(await local.innerText()).toContain(wording("org_agents.label.source_personal_local_ai"));
      await page.waitForFunction((at) => document.querySelector(at)?.getAttribute("aria-checked") === "true", localSwitch, { timeout: 15_000 });
      expect(await reachable(local.getByRole("switch"))).toBe(true);
      await local.getByRole("switch").click();
      await page.waitForFunction((at) => document.querySelector(at)?.getAttribute("aria-checked") === "false", localSwitch, { timeout: 15_000 });
      await page.reload({ waitUntil: "load" });
      await standing(page);
      await page.waitForFunction((at) => document.querySelector(at)?.getAttribute("aria-checked") === "false", localSwitch, { timeout: 20_000 });
      await sources.locator('[data-agent-source="personal-local-ai"]').getByRole("switch").click();
      await page.waitForFunction((at) => document.querySelector(at)?.getAttribute("aria-checked") === "true", localSwitch, { timeout: 15_000 });
      expect(await overflows(page)).toBe(false);

      // Organisation supply stands closed until the administrator gives the company it, and the key's add with it; the
      // company's switch is his alone.
      const administration = await contextFor(ADMINISTRATOR.name, width);

      try {
        const platform = await administration.newPage();

        await tab(platform, "supply-credentials");
        await platform.locator("[data-unit-supply-keys]").waitFor({ timeout: 20_000 });

        const closedAdd = await platform.locator("[data-agent-key-add]").isDisabled();

        await tab(platform, "supply-policy");

        const given = platform.locator("[data-agent-supply]");
        const organisation = given.locator('[data-agent-source="organisation"]');
        const opened = given.locator("[data-agent-supply-company]").getByRole("switch");

        await given.locator("[data-agent-supply-organisation]").waitFor({ timeout: 20_000 });
        if ((await opened.getAttribute("aria-checked")) !== "true") {
          await expect(organisation.getByText(wording("org_agents.label.not_provided"), { exact: true }).count()).resolves.toBe(1);
          expect(closedAdd).toBe(true);
          expect(await reachable(opened)).toBe(true);
          await opened.click();
          await platform.waitForFunction(() => document.querySelector('[data-agent-supply-company] [role="switch"]')?.getAttribute("aria-checked") === "true", null, { timeout: 15_000 });
        }
      } finally {
        await administration.close();
      }

      // The head reads it open once the page is read again, and the key's add open on the supply page.
      await page.reload({ waitUntil: "load" });
      await standing(page);
      await page.waitForFunction(() => document.querySelector('[data-agent-source="organisation"] [role="switch"]')?.getAttribute("aria-checked") === "true", null, { timeout: 20_000 });
      await tab(page, "supply-credentials");

      const keys = page.locator("[data-unit-supply-keys]");
      const add = keys.locator("[data-agent-key-add]");

      await add.waitFor({ timeout: 20_000 });
      await page.waitForFunction(() => document.querySelector("[data-agent-key-add]")?.hasAttribute("disabled") === false, null, { timeout: 20_000 });

      // A key added through the dialog stands as a row by its name alone; its value shows nowhere.
      const secret = `team-${width}-${RUN}`;
      const value = `sk-never-shown-${RUN}`;

      expect(await reachable(add)).toBe(true);
      await add.click();

      const dialog = page.getByRole("dialog");

      await dialog.locator("[data-agent-key-name]").fill(secret);
      await dialog.locator("[data-agent-key-value]").fill(value);
      await dialog.getByRole("button", { name: wording("common.action.add"), exact: true }).click();
      await keys.locator(`[data-agent-key="${secret}"]`).waitFor({ timeout: 15_000 });
      expect(await page.content()).not.toContain(value);

      const row = keys.locator(`[data-agent-key="${secret}"]`);

      expect(await reachable(row.getByRole("switch"))).toBe(true);
      expect(await reachable(row.getByRole("button", { name: wording("org_agents.aria.key_remove", { name: secret }), exact: true }))).toBe(true);
      expect(await overflows(page)).toBe(false);

      // Read again, it stands as it was left.
      await page.reload({ waitUntil: "load" });
      await standing(page);
      await page.locator(`[data-agent-key="${secret}"]`).waitFor({ timeout: 20_000 });

      await context.close();
    }, 120_000);

    test(`the company's head closes a provider there and withholds a model of another, a model withheld at the platform standing chosen at ${width}px`, async () => {
      const context = await contextFor(HEAD.name, width);
      const page = await context.newPage();
      const rowOf = (provider: string) => page.locator(`tr:has([data-agent-provider="${provider}"])`);
      const enabledOf = (provider: string) => rowOf(provider).locator("[data-agent-provider-enabled]");
      const dialog = page.getByRole("dialog");
      const models = () => dialog.getByRole("button", { name: wording("org_agents.aria.withheld_models", { name: "DeepSeek" }), exact: true });
      const on = wording("agents.label.switch_on");
      const off = wording("agents.label.switch_off");
      // A provider's settings opened from its row's settings button.
      const open = async (provider: string): Promise<void> => {
        const settings = rowOf(provider).locator("[data-row-settings]");

        expect(await reachable(settings)).toBe(true);
        await settings.click();
        await dialog.waitFor({ timeout: 10_000 });
      };
      // The form saved, which writes the provider, and closed.
      const save = async (provider: string): Promise<void> => {
        const written = page.waitForResponse((one) => one.url().endsWith(`/supply/providers/${provider}`) && one.request().method() === "PUT", { timeout: 15_000 });

        await page.locator("[data-agent-provider-save]").click();
        expect((await written).ok()).toBe(true);
        await dialog.waitFor({ state: "detached", timeout: 10_000 });
      };
      // A model picked or let go in the open list, and the list closed.
      const toggle = async (model: string): Promise<void> => {
        await models().click();
        await page.getByRole("listbox").getByRole("option", { name: model }).click();
        await page.keyboard.press("Escape");
        await page.getByRole("listbox").waitFor({ state: "detached", timeout: 10_000 });
      };

      await tab(page, "supply-policy");
      await page.getByRole("heading", { name: wording("org_agents.title.providers"), exact: true }).waitFor({ timeout: 20_000 });

      // A provider stands offered until a link turns it off, its cell saying so; closed at the company in its settings,
      // it reads closed once read again.
      await page.waitForFunction((word) => document.querySelector('tr:has([data-agent-provider="claude-code"]) [data-agent-provider-enabled]')?.textContent?.trim() === word, on, { timeout: 15_000 });
      expect(await rowOf("deepseek").locator('[data-agent-withheld="deepseek"]').innerText()).not.toContain("deepseek-v4-pro");
      await open("claude-code");
      await dialog.getByRole("switch").click();
      await save("claude-code");
      await page.waitForFunction((word) => document.querySelector('tr:has([data-agent-provider="claude-code"]) [data-agent-provider-enabled]')?.textContent?.trim() === word, off, { timeout: 15_000 });

      // One DeepSeek model withheld at the company through its list; the one the platform withholds stands chosen and
      // cannot be let go, its line naming who decided it.
      await open("deepseek");
      await toggle("deepseek-v4-pro");
      expect(await overflows(page)).toBe(false);
      await save("deepseek");

      await page.reload({ waitUntil: "load" });
      await standing(page);
      await page.getByRole("heading", { name: wording("org_agents.title.providers"), exact: true }).waitFor({ timeout: 20_000 });
      await expect(enabledOf("claude-code").innerText()).resolves.toBe(off);
      expect(await rowOf("deepseek").locator('[data-agent-withheld="deepseek"]').innerText()).toContain("deepseek-v4-pro");
      await open("deepseek");
      await models().click();

      const list = page.getByRole("listbox");
      const own = list.getByRole("option", { name: "deepseek-v4-pro" });
      const above = list.getByRole("option", { name: "deepseek-flash" });

      await expect(own.getAttribute("aria-selected")).resolves.toBe("true");
      await expect(above.getAttribute("aria-selected")).resolves.toBe("true");
      // The library's list marks a choice it will not take by its `disabled` mark alone, no `aria-disabled`.
      await expect(above.getAttribute("data-disabled")).resolves.not.toBeNull();
      expect(await above.innerText()).toContain(wording("org_agents.label.decided_platform"));
      expect(await overflows(page)).toBe(false);

      // A press on the platform's model leaves it chosen.
      await above.click({ force: true });
      await expect(above.getAttribute("aria-selected")).resolves.toBe("true");
      await page.keyboard.press("Escape");
      await list.waitFor({ state: "detached", timeout: 10_000 });

      // Put back as it was, for the next width: the model let go and the provider following above again.
      await toggle("deepseek-v4-pro");
      await save("deepseek");
      await open("claude-code");
      await dialog.getByRole("switch").click();
      await save("claude-code");
      await page.waitForFunction((word) => document.querySelector('tr:has([data-agent-provider="claude-code"]) [data-agent-provider-enabled]')?.textContent?.trim() === word, on, { timeout: 15_000 });

      await context.close();
    }, 120_000);

    test(`a declared agent switched off, its road held fixed and its role locked stays so when the tab is read again, and goes when removed at ${width}px`, async () => {
      const context = await contextFor(HEAD.name, width);
      const page = await context.newPage();

      await tab(page, "policies");

      // An agent of the worker role declared for the unit's people, from the add menu.
      const add = page.locator("[data-declaration-add]");

      await add.waitFor({ timeout: 20_000 });
      expect(await reachable(add)).toBe(true);

      // The line above the table keeps its width: at a phone's it stands over the add press, never squeezed beside it.
      const note = await page.locator("[data-declarations-note]").boundingBox();
      const pressed = await add.boundingBox();

      expect(note !== null && pressed !== null).toBe(true);
      if (width < 640) expect(note!.y + note!.height).toBeLessThanOrEqual(pressed!.y + 1);
      await add.click();
      await page.getByRole("menuitem", { name: "Worker", exact: true }).click();

      const row = page.locator('tr:has([data-declaration^="worker-"])');

      await row.waitFor({ timeout: 15_000 });
      expect(await overflows(page)).toBe(false);
      // A new one leaves every group to its people and locks nothing.
      expect((await row.locator("[data-declaration-editable]").innerText()).trim()).toBe(wording("org_agents.label.free_all"));
      expect((await row.locator("[data-declaration-locked]").innerText()).trim()).toBe(wording("agents.label.switch_off"));

      // Switched off, its road no longer its people's to change, and its role locked against the units below, in the
      // one form its row's settings button opens; its cells show each as words.
      const off = wording("agents.label.switch_off");
      const settings = row.locator("[data-row-settings]");
      const dialog = page.locator("[data-road-dialog]");
      const toggle = (key: string) => dialog.locator(`[data-road-dialog-switch="${key}"] [role="switch"], [role="switch"][data-road-dialog-switch="${key}"]`).first();

      expect(await reachable(settings)).toBe(true);
      await settings.click();
      await dialog.waitFor({ timeout: 10_000 });

      // The five groups stand under one title, each its own switch, on while its people may change it; the skills and
      // MCP servers a group apart from the prompt.
      const groups = dialog.getByRole("group", { name: wording("org_agents.label.column_editable"), exact: true });

      expect(await groups.getByRole("switch").count()).toBe(5);
      expect(await groups.getByRole("switch", { checked: true }).count()).toBe(5);
      expect(await groups.getByRole("switch", { name: wording("org_agents.label.group_roads"), exact: true }).count()).toBe(1);
      expect(await groups.getByRole("switch", { name: wording("org_agents.label.group_extensions"), exact: true }).count()).toBe(1);
      for (const key of ["enabled", "free:roads", "locked"]) {
        expect(await reachable(toggle(key))).toBe(true);
        await toggle(key).click();
      }
      expect(await overflows(page)).toBe(false);
      // The save stands at the dialog's foot, under the form.
      await page.locator("[data-road-dialog-save]").click();
      await dialog.waitFor({ state: "detached", timeout: 10_000 });
      await page.waitForFunction((word) => document.querySelector('tr:has([data-declaration^="worker-"]) [data-declaration-enabled]')?.textContent?.trim() === word, off, { timeout: 15_000 });
      expect((await row.locator("[data-declaration-editable]").innerText()).trim()).toBe(wording("org_agents.label.free_some"));
      expect((await row.locator("[data-declaration-locked]").innerText()).trim()).toBe(wording("agents.label.switch_on"));

      await page.reload({ waitUntil: "load" });
      await standing(page);

      const kept = page.locator('tr:has([data-declaration^="worker-"])');

      await kept.waitFor({ timeout: 20_000 });
      await expect(kept.locator("[data-declaration-enabled]").innerText()).resolves.toBe(off);
      await expect(kept.locator("[data-declaration-editable]").innerText()).resolves.toBe(wording("org_agents.label.free_some"));
      await expect(kept.locator("[data-declaration-locked]").innerText()).resolves.toBe(wording("agents.label.switch_on"));

      // Its form opens again on what was saved: the road's switch alone off among the groups.
      await kept.locator("[data-row-settings]").click();
      await dialog.waitFor({ timeout: 10_000 });
      expect(await groups.getByRole("switch", { checked: false }).count()).toBe(1);
      expect(await toggle("free:roads").getAttribute("aria-checked")).toBe("false");
      expect(await toggle("locked").getAttribute("aria-checked")).toBe("true");
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "detached", timeout: 10_000 });

      // Removed, for the next width.
      expect(await reachable(kept.locator("[data-declaration-remove]"))).toBe(true);
      await kept.locator("[data-declaration-remove]").click();
      await kept.waitFor({ state: "detached", timeout: 15_000 });

      await context.close();
    }, 120_000);

    test(`a unit's declaration of a role the platform locks is refused, and the refusal said under the table at ${width}px`, async () => {
      // The platform declares the producer role and locks it against every unit below.
      await administer("/api/organization/platform/declarations", "POST", { role: "producer" });

      const held = (await (await administer("/api/organization/platform/declarations", "GET")).json()) as { items: { name: string; role: string }[] };
      const locking = held.items.find((one) => one.role === "producer")!.name;
      const context = await contextFor(HEAD.name, width);

      try {
        await administer(`/api/organization/platform/declarations/${encodeURIComponent(locking)}`, "PATCH", { locked: true });

        const page = await context.newPage();

        await tab(page, "policies");

        const add = page.locator("[data-declaration-add]");

        await add.waitFor({ timeout: 20_000 });
        await add.click();
        await page.getByRole("menuitem", { name: "Producer", exact: true }).click();

        const failure = page.locator("[data-declarations-failure]");

        await failure.waitFor({ timeout: 15_000 });
        expect((await failure.innerText()).trim()).toBe(wording("org_agents.error.declaration_locked"));
        expect(await page.locator('tr:has([data-declaration^="producer-"])').count()).toBe(0);
        expect(await overflows(page)).toBe(false);
      } finally {
        await context.close();
        await administer(`/api/organization/platform/declarations/${encodeURIComponent(locking)}`, "DELETE");
      }
    }, 120_000);

    test(`the unit declares a role's agent on a road of its own and withholds a change its people may make at ${width}px`, async () => {
      const context = await contextFor(HEAD.name, width);
      const page = await context.newPage();

      await tab(page, "policies");

      // An agent of the builder role, following the asker until the unit chooses its road.
      const add = page.locator("[data-declaration-add]");

      await add.waitFor({ timeout: 20_000 });
      await add.click();
      await page.getByRole("menuitem", { name: "Builder", exact: true }).click();

      const seat = page.locator('tr:has([data-declaration^="builder-"])');

      await seat.getByText(wording("agents.label.agent_follows"), { exact: true }).waitFor({ timeout: 15_000 });

      // Its road chosen in the row's settings, read back off the row.
      const change = seat.locator("[data-row-settings]");

      expect(await reachable(change)).toBe(true);
      await change.click();

      const dialog = page.locator("[data-road-dialog]");

      await dialog.waitFor({ timeout: 10_000 });
      await dialog.locator("button[data-road-dialog-provider], [data-road-dialog-provider] button").first().click();
      await page.getByRole("option", { name: "Claude Code", exact: true }).click();
      await page.waitForFunction(() => document.querySelector("[data-road-dialog-save]")?.hasAttribute("disabled") === false, null, { timeout: 15_000 });
      await page.locator("[data-road-dialog-save]").click();
      await dialog.waitFor({ state: "detached", timeout: 15_000 });
      await seat.getByText("Claude Code · claude-opus-5-5", { exact: true }).waitFor({ timeout: 15_000 });
      expect(await overflows(page)).toBe(false);

      // What the people may change: road choice withheld at the company, said and kept when read again.
      const road = page.locator('[data-org-person-change="roadChoice"]');

      await road.waitFor({ timeout: 15_000 });
      expect(await reachable(road.locator("[data-org-person-change-choice]"))).toBe(true);
      // The skills and MCP servers their agents use stand as a row of their own.
      expect(await page.locator('[data-org-person-change="agentExtensions"]').innerText()).toContain(wording("org_agents.label.person_change_extensions"));
      await choose(page, road.locator("[data-org-person-change-choice]"), wording("org_agents.label.choice_off"));
      await page.waitForFunction((off) => document.querySelector('[data-org-person-change="roadChoice"] [data-org-person-change-choice]')?.textContent?.includes(off) === true, wording("org_agents.label.choice_off"), { timeout: 15_000 });

      await page.reload({ waitUntil: "load" });
      await standing(page);
      await page.locator('[data-org-person-change="roadChoice"]').waitFor({ timeout: 20_000 });
      expect(await page.locator('[data-org-person-change="roadChoice"] [data-org-person-change-choice]').textContent()).toContain(wording("org_agents.label.choice_off"));
      await page.locator('tr:has([data-declaration^="builder-"])').getByText("Claude Code · claude-opus-5-5", { exact: true }).waitFor({ timeout: 15_000 });
      expect(await overflows(page)).toBe(false);

      // Put back to following above, for the next width.
      await choose(page, page.locator('[data-org-person-change="roadChoice"] [data-org-person-change-choice]'), wording("org_agents.label.choice_inherit"));
      await page.locator('[data-org-person-change="roadChoice"]').getByText(wording("org_agents.label.manage_stands_allow"), { exact: true }).waitFor({ timeout: 15_000 });
      await page.locator('tr:has([data-declaration^="builder-"]) [data-declaration-remove]').click();
      await page.locator('tr:has([data-declaration^="builder-"])').waitFor({ state: "detached", timeout: 15_000 });

      await context.close();
    }, 120_000);
  }

  for (const width of WIDTHS) {
    for (const { language, locale } of CONSOLE_LANGUAGE_TAGS) {
      test(`every delegation row on the policies page reads its three words whole in ${language} at ${width}px`, async () => {
        const context = await contextFor(HEAD.name, width, locale);

        try {
          const page = await context.newPage();

          // The agents' own rows, the two choices of the people-may-change rows stacked one above the other among them.
          await tab(page, "policies");
          await page.locator("[data-org-agents] [data-delegation-select]").first().waitFor({ timeout: 20_000 });
          await wordsStandWhole(page, { selector: "[data-org-agents] [data-delegation-select]", phone: false, language });

          // The personal apps section, its switch and own choice above each delegation row. The company's head reads
          // no chain link of these kinds, so the rows with a word to choose stand for the administrator alone.
          const administration = await contextFor(ADMINISTRATOR.name, width, locale);
          const adminPage = await administration.newPage();

          try {
            await tab(adminPage, "personal-apps");
            await adminPage.locator("[data-organization-section=\"personal-apps\"] [data-org-personal-apps]").waitFor({ timeout: 20_000 });
            await wordsStandWhole(adminPage, { selector: "[data-organization-section=\"personal-apps\"] [data-delegation-select]", phone: false, language });
          } finally {
            await administration.close();
          }

          // The supply rows beside their switches, and the provider's settings dialog opened on its own choice. The
          // section's three parts — the sources, the accounts rule and the credit allowance — each read on their own
          // and may answer at a different time, so the read waits for all four selects to stand before it measures.
          await tab(page, "supply-policy");
          await wordsStandWhole(page, { selector: "[data-org-supply-policy] [data-delegation-select]", phone: false, language, expect: 4 });

          await page.locator("[data-agent-providers-table] [data-row-settings]").first().click();

          const providerDialog = page.getByRole("dialog");

          await providerDialog.waitFor({ timeout: 10_000 });
          await wordsStandWhole(page, { selector: '[role="dialog"] [data-delegation-select]', phone: false, language });

          // The choices are drafts: the dialog is closed over them by its foot's cancel, the change thrown away where
          // it asks, so nothing of the company is written from here. The screen speaks the test's language, so its
          // buttons are named in that language's pack.
          const words = wordingIn(language);

          await providerDialog.getByRole("button", { name: words("common.action.cancel"), exact: true }).click();
          const discard = page.getByRole("button", { name: words("common.action.discard"), exact: true });

          if (await discard.isVisible().catch(() => false)) await discard.click();
          await page.locator("[data-agent-provider-save]").waitFor({ state: "detached", timeout: 10_000 });
        } finally {
          await context.close();
        }
      }, 240_000);
    }
  }
});
