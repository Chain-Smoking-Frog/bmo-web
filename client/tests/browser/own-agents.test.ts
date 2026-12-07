import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, Locator, Page } from "playwright-core";
import type { Attachments, AttachmentHolder } from "../../apps/web/shared/attachments";

// The reader's own agents (docs/web.md, 「System and organisation」, the agents tab with the reader's own node chosen), worked by hand at a desk's width and a
// phone's: the agents the reader's organisation supplies stand with where they came from and their road; an agent
// added to a role stands as the reader's own; a road a supply does not carry stands disabled in the road's form, and
// one it carries is saved and makes the seat the reader's own change, which its way back puts back; a supplied agent is
// switched off and on; a role the organisation turned off and the instructions it withholds say so, the organisation's
// instructions read only; an agent's skills and MCP button opens the skills and MCP servers it is given, the group its line takes
// none of disabled and saying so, the built-ins the system hands it first and marked, a skill installed from its
// repository in the box checked for it, the boxes held where the organisation withholds the change, and saves what is
// checked, the agency's refusal said in the form. Every press lands on the control it says, nothing standing over it and nothing running off
// the side. It drives the console tests/support/browser-console.ts stands up, whose agency stand-in keeps the
// reader's agents; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "own-agents", password: "fixture-password-4114" };

let browser: Browser | null = null;
let cookie = "";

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

// Pressed as a hand presses it once what closed has faded away: the control in view and inside the screen's width, the
// point at its centre holding the control itself, then a tap on a phone and a click at a desk.
async function press(page: Page, control: Locator, phone: boolean): Promise<void> {
  await page.waitForFunction(() => document.querySelector("[data-slot='overlay'][data-state='closed']") === null, undefined, { timeout: 10_000 });
  await control.scrollIntoViewIfNeeded();

  const box = (await control.boundingBox())!;
  const viewport = page.viewportSize()!;

  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);

  const covered = await control.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const top = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);

    return top === null || element === top || element.contains(top) ? null : top.outerHTML.slice(0, 300);
  });

  expect(covered).toBeNull();
  if (phone) await control.tap();
  else await control.click();
}

// A choice picked from a select the way a hand picks it: the select pressed, then the choice in the list it opened.
async function pick(page: Page, select: Locator, choice: string, phone: boolean): Promise<void> {
  await press(page, select, phone);

  const option = page.getByRole("option", { name: choice, exact: false }).first();

  await option.waitFor({ timeout: 10_000 });
  if (phone) await option.tap();
  else await option.click();
}

describe.skipIf(!origin || !touchReady())("the reader's own agents tab", () => {
  for (const [width, height, phone] of [[1280, 900, false], [360, 780, true]] as const) {
    test(`shows the supplied agents and lays the reader's changes over them, ${width}px wide`, async () => {
      const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, locale: "ko-KR", serviceWorkers: "block", reducedMotion: "reduce" });
      const at = cookie.indexOf("=");

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/organization?company=me&tab=agents`, { waitUntil: "load" });

        const list = page.locator("[data-own-agents-list]");
        const worker = list.locator("tr:has([data-own-agent^='worker-u'])").first();

        await worker.waitFor({ timeout: 30_000 });

        // Each seat stands under what the reader calls it, never the registration the agency keys it by, which carries
        // their account: the table, its rows' controls and its menus' names alike.
        expect(await list.innerText()).not.toMatch(/-u\d+\b/);
        expect(await list.evaluate((one) => [...one.querySelectorAll("[aria-label],[title]")].map((node) => `${node.getAttribute("aria-label") ?? ""} ${node.getAttribute("title") ?? ""}`).join(" "))).not.toMatch(/-u\d+\b/);

        // Nothing runs off the side of the section.
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

        expect(overflow).toBeLessThanOrEqual(0);

        // The worker seat stands as received from the organisation, on the road it supplies; the role the organisation
        // turned off says so, named by who decided it.
        await expect(worker.locator("[data-own-agent-road]").textContent()).resolves.toContain("Claude Code · claude-opus-5-5 · high");
        await expect(worker.locator("[data-own-agent-origin]").textContent()).resolves.toBe(wording("own_agents.label.from_unit_unnamed"));
        await expect(list.locator("[data-own-role-off='producer']").textContent()).resolves.toContain(wording("own_agents.label.role_off"));
        await expect(worker.locator("[data-own-agent-back]").count()).resolves.toBe(0);

        // A seat of a declaration the organisation fixed says so beside where it came from, and neither its road nor
        // its switch takes a change in its settings.
        const scout = list.locator("tr:has([data-own-agent^='scout-u'])").first();
        const dialog = page.locator("[data-road-dialog]");

        await scout.scrollIntoViewIfNeeded();
        await expect(scout.locator("[data-own-agent-origin]").textContent()).resolves.toBe(`${wording("own_agents.label.from_unit_unnamed")} · ${wording("own_agents.label.fixed")}`);
        // Its cells show its values and take no press.
        await expect(scout.locator("[data-own-agent-road]").evaluate((cell) => cell.closest("button") === null)).resolves.toBe(true);
        await press(page, scout.locator("[data-row-settings]"), phone);
        await dialog.waitFor({ timeout: 10_000 });
        // The box is titled by what the reader calls the seat, never by its registration.
        expect(await page.getByRole("dialog").filter({ has: dialog }).innerText()).not.toMatch(/-u\d+\b/);
        await expect(dialog.locator("[data-road-dialog-provider] button, button[data-road-dialog-provider]").first().isDisabled()).resolves.toBe(true);
        await expect(dialog.getByRole("switch").isDisabled()).resolves.toBe(true);
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "detached", timeout: 10_000 });

        // A seat whose declaration holds only its switch fixed says so, and its road takes a change while its switch
        // does not.
        const partly = list.locator("tr:has([data-own-agent$='-2'][data-own-agent^='scout-u'])").first();

        await partly.scrollIntoViewIfNeeded();
        await expect(partly.locator("[data-own-agent-origin]").textContent()).resolves.toBe(`${wording("own_agents.label.from_unit_unnamed")} · ${wording("own_agents.label.fixed_some")}`);
        await press(page, partly.locator("[data-row-settings]"), phone);
        await dialog.waitFor({ timeout: 10_000 });
        await expect(dialog.locator("[data-road-dialog-provider] button, button[data-road-dialog-provider]").first().isDisabled()).resolves.toBe(false);
        await expect(dialog.getByRole("switch").isDisabled()).resolves.toBe(true);
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "detached", timeout: 10_000 });

        // A road the reader's supply does not carry stands disabled in the row's settings; one it carries is saved,
        // and the seat becomes the reader's own change.
        await press(page, worker.locator("[data-row-settings]"), phone);

        await dialog.waitFor({ timeout: 10_000 });
        // A provider stood off for the reader stands in the choice marked off with who closed it, unpickable
        // (docs/web.md, 「Settings」, the own-agents section).
        const providerSelect = dialog.locator("[data-road-dialog-provider] button, button[data-road-dialog-provider]").first();
        await press(page, providerSelect, phone);

        const closed = page.getByRole("option", { name: "OpenRouter", exact: false }).first();

        await closed.waitFor({ timeout: 10_000 });
        // Disabled as the list marks a choice no hand may pick.
        await expect(closed.evaluate((element) => element.hasAttribute("data-disabled") || element.getAttribute("aria-disabled") === "true")).resolves.toBe(true);
        await expect(closed.textContent()).resolves.toContain(wording("own_agents.label.provider_off"));
        await expect(closed.textContent()).resolves.toContain(wording("org_agents.label.decided_platform"));

        // One stood open is picked from the same opened list.
        const deepseek = page.getByRole("option", { name: "DeepSeek", exact: false }).first();

        await deepseek.waitFor({ timeout: 10_000 });
        if (phone) await deepseek.tap();
        else await deepseek.click();
        await press(page, dialog.locator("[data-road-dialog-model] button, button[data-road-dialog-model]").first(), phone);

        const flash = page.getByRole("option", { name: /deepseek-flash/ }).first();

        await flash.waitFor({ timeout: 10_000 });
        // Disabled as the list marks a choice no hand may pick.
        await expect(flash.evaluate((element) => element.hasAttribute("data-disabled") || element.getAttribute("aria-disabled") === "true")).resolves.toBe(true);
        await expect(flash.textContent()).resolves.toContain(wording("own_agents.label.not_supplied"));

        const pro = page.getByRole("option", { name: /deepseek-v4-pro/ }).first();

        if (phone) await pro.tap();
        else await pro.click();
        await press(page, page.locator("[data-road-dialog-save]"), phone);
        await dialog.waitFor({ state: "detached", timeout: 10_000 });
        await page.waitForFunction(() => document.querySelector("tr:has([data-own-agent^='worker-u']) [data-own-agent-road]")?.textContent?.includes("DeepSeek") === true, undefined, { timeout: 10_000 });
        await expect(worker.locator("[data-own-agent-origin]").textContent()).resolves.toBe(wording("own_agents.label.changed"));

        // The way back puts the seat back as supplied.
        await press(page, worker.locator("[data-own-agent-back]"), phone);
        await page.waitForFunction(() => document.querySelector("tr:has([data-own-agent^='worker-u']) [data-own-agent-road]")?.textContent?.includes("claude-opus-5-5") === true, undefined, { timeout: 10_000 });
        await expect(worker.locator("[data-own-agent-back]").count()).resolves.toBe(0);

        // A supplied agent switched off in its settings is the reader's own change, and switched on again it stands as
        // supplied.
        for (const changed of [true, false]) {
          await press(page, worker.locator("[data-row-settings]"), phone);
          await dialog.waitFor({ timeout: 10_000 });
          await press(page, dialog.getByRole("switch"), phone);
          await press(page, page.locator("[data-road-dialog-save]"), phone);
          await dialog.waitFor({ state: "detached", timeout: 10_000 });
          await page.waitForFunction((held) => (document.querySelector("tr:has([data-own-agent^='worker-u']) [data-own-agent-back]") !== null) === held, changed, { timeout: 10_000 });
        }

        // An agent added to a role in the add's window under a name of the reader's stands as the reader's own, shown by
        // that name, with its delete, and the window says in a notice that it was added; the same name again is
        // refused under the name, the window staying open.
        const before = await list.locator("[data-own-agent]").count();
        // A name of this run alone, so a console that served an earlier run still takes it.
        const name = `helper-${width}-${process.pid}`;

        await press(page, list.locator("[data-own-agent-add]"), phone);

        const form = page.locator("[data-agent-add-form]");

        await form.waitFor({ timeout: 10_000 });
        await pick(page, form.locator("[data-agent-add-kind]"), "Builder", phone);
        await form.locator("[data-agent-add-name]").fill(name);
        await press(page, page.locator("[data-agent-add-save]"), phone);
        await form.waitFor({ state: "detached", timeout: 10_000 });
        await page.waitForFunction((count) => document.querySelectorAll("[data-own-agents-list] [data-own-agent]").length === count + 1, before, { timeout: 10_000 });
        await page.getByText(wording("own_agents.message.added", { name })).first().waitFor({ timeout: 10_000 });

        const added = list.locator("tr:has([data-own-agent^='builder-u'])").last();

        await expect(added.locator("[data-own-agent]").textContent()).resolves.toContain(name);
        await expect(added.locator("[data-own-agent-origin]").textContent()).resolves.toBe(wording("own_agents.label.own"));

        await page.waitForFunction(() => getComputedStyle(document.body).pointerEvents !== "none", undefined, { timeout: 10_000 });
        await press(page, list.locator("[data-own-agent-add]"), phone);
        await form.waitFor({ timeout: 10_000 });
        await pick(page, form.locator("[data-agent-add-kind]"), "Builder", phone);
        await form.locator("[data-agent-add-name]").fill(name);
        await press(page, page.locator("[data-agent-add-save]"), phone);
        await form.getByText(wording("own_agents.error.label_taken")).waitFor({ timeout: 10_000 });
        // The picker's list stands as the top layer until it has closed, and an Escape before then is its own.
        await page.getByRole("listbox").waitFor({ state: "detached", timeout: 10_000 });
        await page.keyboard.press("Escape");
        await press(page, page.getByRole("button", { name: wording("common.action.discard"), exact: true }), phone);
        await form.waitFor({ state: "detached", timeout: 10_000 });
        await expect(added.locator("[data-own-agent-remove]").count()).resolves.toBe(1);

        // The question asked before it is taken away names it as its row does, never by its registration; the way out
        // takes nothing. Pressed once the add's menu has let the page go.
        await page.waitForFunction(() => getComputedStyle(document.body).pointerEvents !== "none", undefined, { timeout: 10_000 });
        await press(page, added.locator("[data-own-agent-remove]"), phone);

        const asked = page.getByRole("dialog").filter({ hasText: wording("own_agents.message.remove") });

        await asked.waitFor({ timeout: 10_000 });
        expect(await asked.innerText()).not.toMatch(/-u\d+\b/);
        await press(page, asked.getByRole("button", { name: wording("common.action.cancel"), exact: true }), phone);
        await asked.waitFor({ state: "detached", timeout: 10_000 });

        // The organisation's instructions read only, and the reader's own withheld with who decided it.
        const organisation = page.locator("[data-own-org-instructions]");

        await expect(organisation.textContent()).resolves.toContain("Never share a customer's files outside the company.");

        const own = page.locator("[data-own-instructions]");

        await expect(own.locator("[data-own-instructions-decided]").textContent()).resolves.toContain(wording("org_agents.label.decided_unit"));
        await expect(own.locator("[data-own-instruction='all'] [data-own-instruction-change]").isDisabled()).resolves.toBe(true);
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`gives an agent the reader's skills and keeps a group its line takes none of off, ${width}px wide`, async () => {
      const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, locale: "ko-KR", serviceWorkers: "block", reducedMotion: "reduce" });
      const at = cookie.indexOf("=");

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

      // The worker seat the agency's stand-in supplies, by its name, as the section reads it.
      const own = (await (await context.request.get(`${origin}/api/account/own-agents`)).json()) as { roles: { agents: { name: string }[] }[] };
      const worker = own.roles.flatMap((role) => role.agents).find((agent) => agent.name.startsWith("worker-u"))!.name;
      const builtIn = {
        skills: [{ name: "planning", title: null, titles: {}, description: "Plan the work.", on: true }],
        mcp: [{ name: "mail", title: "Mail", titles: { ko: "Mail ko" }, description: null, on: false }]
      };
      const holder: AttachmentHolder = { kind: "agent", name: worker, label: null, role: "worker", line: "worker", takes: { skills: true, mcp: false }, skills: ["notes"], mcp: [], builtIn, builtInFixed: false };
      const listed: Attachments = {
        holders: [holder],
        skills: [
          { name: "notes", title: "Notes", titles: {}, origin: "own" },
          { name: "review-steps", title: null, titles: {}, origin: "installed" }
        ],
        mcp: [{ name: "tickets", title: "Tickets", titles: {}, origin: "installed" }],
        may: { allowed: true, decided: null }
      };
      const written: unknown[] = [];
      let refuse = true;

      await context.route(/\/api\/account\/attachments(?:\/|$|\?)/, async (route) => {
        const request = route.request();

        if (request.method() === "GET") return await route.fulfill({ json: listed });

        written.push({ path: new URL(request.url()).pathname.replace(/^.*\/api\/account\/attachments/, ""), body: request.postDataJSON() });

        // The first save is refused as the console answers the agency's refusal; the second goes through.
        if (refuse) {
          refuse = false;

          return await route.fulfill({ status: 409, json: { statusCode: 409, message: wording("attachments.error.takes_no_mcp") } });
        }

        // Answered as the console answers a holder: each built-in item whole, used where the save named it.
        const asked = request.postDataJSON() as { skills: string[]; mcp: string[]; builtIn: { skills: string[]; mcp: string[] } };
        const used = (kind: "skills" | "mcp") => builtIn[kind].map((item) => ({ ...item, on: asked.builtIn[kind].includes(item.name) }));

        await route.fulfill({ json: { ...holder, skills: asked.skills, mcp: asked.mcp, builtIn: { skills: used("skills"), mcp: used("mcp") } } });
      });

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/organization?company=me&tab=agents`, { waitUntil: "load" });

        const row = page.locator(`[data-own-agents-list] tr:has([data-own-agent='${worker}'])`);

        await row.locator("[data-own-attachments]").waitFor({ timeout: 30_000 });
        await press(page, row.locator("[data-own-attachments]"), phone);

        const form = page.locator("[data-attachments-form]");
        const skills = form.locator("[data-attachments-group='skills']");
        const mcp = form.locator("[data-attachments-group='mcp']");

        await form.waitFor({ timeout: 10_000 });
        // The box names the agent as its row does, never by its registration.
        expect(await page.getByRole("dialog").filter({ has: form }).innerText()).not.toMatch(/-u\d+\b/);

        // The MCP group stands disabled, saying the agent's line takes none; the skills group holds what is given.
        await expect(mcp.locator("[data-attachments-takes-none]").textContent()).resolves.toBe(wording("attachments.label.takes_no_mcp"));
        await expect(mcp.getByRole("checkbox", { name: "Tickets" }).isDisabled()).resolves.toBe(true);
        await expect(skills.getByRole("checkbox", { name: "Notes" }).getAttribute("aria-checked")).resolves.toBe("true");
        await expect(skills.getByRole("checkbox", { name: "review-steps" }).getAttribute("aria-checked")).resolves.toBe("false");
        await expect(form.locator("[data-attachments-takes-none]").count()).resolves.toBe(1);

        // The built-ins stand first in each group, marked as built-ins, used or held off as the agent is; the MCP tools the
        // system hands stand even where the line takes no attached MCP server.
        await expect(skills.locator("[data-attachments-built-in='planning'] [data-attachments-built-in-mark]").textContent()).resolves.toBe(wording("attachments.label.built_in"));
        await expect(skills.getByRole("checkbox", { name: "planning" }).getAttribute("aria-checked")).resolves.toBe("true");
        await expect(mcp.getByRole("checkbox", { name: "Mail ko" }).getAttribute("aria-checked")).resolves.toBe("false");
        await expect(mcp.getByRole("checkbox", { name: "Mail ko" }).isDisabled()).resolves.toBe(false);
        await expect(form.locator("[data-attachments-locked]").count()).resolves.toBe(0);
        await expect(form.locator("[data-attachments-github]").isDisabled()).resolves.toBe(false);

        // Nothing changed, nothing to save; a skill checked opens the save.
        await expect(page.locator("[data-attachments-save]").isDisabled()).resolves.toBe(true);
        await press(page, skills.getByRole("checkbox", { name: "review-steps" }), phone);
        await press(page, skills.getByRole("checkbox", { name: "planning" }), phone);
        await press(page, mcp.getByRole("checkbox", { name: "Mail ko" }), phone);
        await press(page, page.locator("[data-attachments-save]"), phone);

        // The refusal stands in the form with the choice kept; the save again goes through and closes it.
        await expect(form.locator("[data-attachments-refusal]").textContent()).resolves.toBe(wording("attachments.error.takes_no_mcp"));
        await expect(skills.getByRole("checkbox", { name: "review-steps" }).getAttribute("aria-checked")).resolves.toBe("true");
        await press(page, page.locator("[data-attachments-save]"), phone);
        await form.waitFor({ state: "detached", timeout: 10_000 });
        expect(written).toEqual([
          { path: `/agent/${worker}`, body: { skills: ["notes", "review-steps"], mcp: [], builtIn: { skills: [], mcp: ["mail"] } } },
          { path: `/agent/${worker}`, body: { skills: ["notes", "review-steps"], mcp: [], builtIn: { skills: [], mcp: ["mail"] } } }
        ]);
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`installs a skill from its repository in the box and checks it for the agent, ${width}px wide`, async () => {
      const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, locale: "ko-KR", serviceWorkers: "block", reducedMotion: "reduce" });
      const at = cookie.indexOf("=");

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

      const own = (await (await context.request.get(`${origin}/api/account/own-agents`)).json()) as { roles: { agents: { name: string }[] }[] };
      const worker = own.roles.flatMap((role) => role.agents).find((agent) => agent.name.startsWith("worker-u"))!.name;
      const builtIn = { skills: [{ name: "planning", title: null, titles: {}, description: null, on: true }], mcp: [] };
      const holder: AttachmentHolder = { kind: "agent", name: worker, label: null, role: "worker", line: "worker", takes: { skills: true, mcp: true }, skills: [], mcp: [], builtIn, builtInFixed: false };
      const notes = { name: "notes", title: "Notes", titles: {}, origin: "own" as const };
      const minutes = { name: "minutes", title: "Minutes", titles: {}, origin: "installed" as const };
      let installed = false;
      const written: unknown[] = [];
      const extension = { publisher: "team", version: "1.2.0", iconSvg: null, iconName: null, categories: ["skill"], repository: "https://github.com/team/minutes", engines: {}, dependencies: [], contributes: { skills: ["SKILL.md"] }, about: {} };
      const preview = {
        repository: "https://github.com/team/minutes",
        gitRef: "v1.2.0",
        commit: "0123456789abcdef0123456789abcdef01234567",
        fileCount: 2,
        readme: null,
        kind: "skill",
        name: "minutes",
        title: { en: "Minutes" },
        description: { en: "Turns a recording into a note." },
        language: "en",
        permissions: { network: [], secrets: [] },
        memories: [],
        extension
      };

      // The reader's items are read again once the install is done, the installed skill among them.
      await context.route(/\/api\/account\/attachments(?:\/|$|\?)/, async (route) => {
        const request = route.request();

        if (request.method() === "GET") {
          const listed: Attachments = { holders: [holder], skills: installed ? [notes, minutes] : [notes], mcp: [], may: { allowed: true, decided: null } };

          return await route.fulfill({ json: listed });
        }

        written.push(request.postDataJSON());
        await route.fulfill({ json: { ...holder, ...(request.postDataJSON() as { skills: string[]; mcp: string[] }), builtIn } });
      });
      await context.route(/\/api\/account\/app-catalogue\/github\/(preview|install)/, async (route) => {
        if (route.request().url().includes("/github/preview")) return await route.fulfill({ json: preview });

        installed = true;
        await route.fulfill({ json: { id: "17-minutes", key: "shared-3-17-minutes", kind: "skill", name: "minutes", title: "Minutes", extension } });
      });

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/organization?company=me&tab=agents`, { waitUntil: "load" });

        const row = page.locator(`[data-own-agents-list] tr:has([data-own-agent='${worker}'])`);

        await row.locator("[data-own-attachments]").waitFor({ timeout: 30_000 });
        await press(page, row.locator("[data-own-attachments]"), phone);

        const form = page.locator("[data-attachments-form]");

        await form.waitFor({ timeout: 10_000 });
        // A choice made before the install stands after it.
        await press(page, form.getByRole("checkbox", { name: "Notes" }), phone);
        await press(page, form.locator("[data-attachments-github]"), phone);
        await page.locator("[data-catalogue-github-form]").waitFor({ timeout: 10_000 });
        await page.locator("[data-catalogue-github-url]").fill("github.com/team/minutes@v1.2.0");
        await page.locator("[data-catalogue-github-read]").click();
        await page.locator("[data-catalogue-github-preview]").waitFor({ timeout: 30_000 });
        await press(page, page.locator("[data-catalogue-github-install]"), phone);

        const ask = page.getByRole("dialog").filter({ hasText: wording("app_catalogue.message.install_github_effect") });

        await ask.waitFor({ timeout: 10_000 });
        await press(page, ask.getByRole("button", { name: wording("app_catalogue.action.install_github") }), phone);
        await page.waitForFunction(() => document.querySelector("[data-catalogue-github-form]") === null, undefined, { timeout: 10_000 });

        // The box stays open, the installed skill listed and checked beside the reader's own choice.
        const minutesBox = form.getByRole("checkbox", { name: "Minutes" });

        await minutesBox.waitFor({ timeout: 10_000 });
        await expect(minutesBox.getAttribute("aria-checked")).resolves.toBe("true");
        await expect(form.getByRole("checkbox", { name: "Notes" }).getAttribute("aria-checked")).resolves.toBe("true");
        await press(page, page.locator("[data-attachments-save]"), phone);
        await form.waitFor({ state: "detached", timeout: 10_000 });
        expect(written).toEqual([{ skills: ["notes", "minutes"], mcp: [], builtIn: { skills: ["planning"], mcp: [] } }]);
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`keeps every item of an agent as it stands where the organisation withholds the change, ${width}px wide`, async () => {
      const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, locale: "ko-KR", serviceWorkers: "block", reducedMotion: "reduce" });
      const at = cookie.indexOf("=");

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

      const own = (await (await context.request.get(`${origin}/api/account/own-agents`)).json()) as { roles: { agents: { name: string }[] }[] };
      const worker = own.roles.flatMap((role) => role.agents).find((agent) => agent.name.startsWith("worker-u"))!.name;
      const builtIn = { skills: [{ name: "planning", title: null, titles: {}, description: null, on: true }], mcp: [] };
      const holder: AttachmentHolder = { kind: "agent", name: worker, label: null, role: "worker", line: "worker", takes: { skills: true, mcp: true }, skills: [], mcp: [], builtIn, builtInFixed: true };
      const listed: Attachments = {
        holders: [holder],
        skills: [{ name: "notes", title: "Notes", titles: {}, origin: "own" }],
        mcp: [],
        may: { allowed: false, decided: { by: "unit", name: "tester team" } }
      };

      await context.route(/\/api\/account\/attachments(?:\/|$|\?)/, async (route) => await route.fulfill({ json: listed }));

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/organization?company=me&tab=agents`, { waitUntil: "load" });

        const row = page.locator(`[data-own-agents-list] tr:has([data-own-agent='${worker}'])`);

        await row.locator("[data-own-attachments]").waitFor({ timeout: 30_000 });
        await press(page, row.locator("[data-own-attachments]"), phone);

        const form = page.locator("[data-attachments-form]");

        await form.waitFor({ timeout: 10_000 });

        // The line names who decided; the built-in, the reader's own item and the repository install stand disabled.
        const decided = wording("org_agents.label.decided_named", { name: "tester team" });

        await expect(form.locator("[data-attachments-locked]").textContent()).resolves.toBe(wording("attachments.label.withheld", { decided }));
        await expect(form.getByRole("checkbox", { name: "planning" }).isDisabled()).resolves.toBe(true);
        await expect(form.getByRole("checkbox", { name: "Notes" }).isDisabled()).resolves.toBe(true);
        await expect(form.locator("[data-attachments-github]").isDisabled()).resolves.toBe(true);
        await expect(page.locator("[data-attachments-save]").isDisabled()).resolves.toBe(true);
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
