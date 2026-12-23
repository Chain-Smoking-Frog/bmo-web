import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { standingStill } from "./row-carry";
import { BROWSER_HOOK_MS, fingerOn, touchReady } from "./touch";

import type { Browser, Locator, Page } from "playwright-core";
import type { Attachments, AttachmentHolder } from "../../apps/web/shared/attachments";

// The reader's own agents (docs/web.md, 「System and organisation」, the agents tab with the reader's own node chosen), worked by hand at a desk's width and a
// phone's: the agents the reader's organisation supplies stand with where they came from and their road; an agent
// added to a role stands as the reader's own; a standing agent's settings hold its road list and no road field over it,
// a road a supply does not carry standing disabled in the field that adds one, and each road added or taken away saved
// at once, which makes the seat the reader's own change that its way back puts back; a supplied agent is switched off
// and on; each road's advisor and the list's order are sent at once, and a fixed seat's list takes no change; a role the
// organisation turned off and the instructions it withholds say so, the organisation's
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
        const changes: { path: string; body: unknown }[] = [];

        page.on("request", (request) => {
          const path = new URL(request.url()).pathname;
          const at = path.indexOf("/api/account/own-agents/");

          if (request.method() === "PATCH" && at >= 0) changes.push({ path: path.slice(at), body: request.postDataJSON() });
        });

        // The stand-in's providers and one more, the one the reader's own read says the owner switched off.
        await page.route(/\/api\/providers$/, async (route) => {
          const listed = (await (await route.fetch()).json()) as Record<string, unknown>[];

          await route.fulfill({ json: [...listed, { ...listed[0], name: "openrouter", label: "OpenRouter", lines: ["chat", "worker"], takesAdvisor: false, reason: null }] });
        });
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

        // A seat of a declaration the organisation fixed says so beside where it came from, and neither its road list
        // nor its switches take a change in its settings.
        const scout = list.locator("tr:has([data-own-agent^='scout-u'])").first();
        const dialog = page.locator("[data-road-dialog]");
        const toggle = (key: string) => dialog.locator(`[data-road-dialog-switch="${key}"] [role="switch"], [role="switch"][data-road-dialog-switch="${key}"]`).first();

        await scout.scrollIntoViewIfNeeded();
        await expect(scout.locator("[data-own-agent-origin]").textContent()).resolves.toBe(`${wording("own_agents.label.from_unit_unnamed")} · ${wording("own_agents.label.fixed")}`);
        // Its cells show its values and take no press.
        await expect(scout.locator("[data-own-agent-road]").evaluate((cell) => cell.closest("button") === null)).resolves.toBe(true);
        await press(page, scout.locator("[data-row-settings]"), phone);
        await dialog.waitFor({ timeout: 10_000 });
        // The box is titled by what the reader calls the seat, never by its registration.
        expect(await page.getByRole("dialog").filter({ has: dialog }).innerText()).not.toMatch(/-u\d+\b/);
        await expect(dialog.locator("[data-road-dialog-provider]").count()).resolves.toBe(0);
        await expect(dialog.locator("[data-agent-road-edit]").count()).resolves.toBe(0);
        await expect(dialog.locator("[data-agent-road-words]").first().textContent()).resolves.toContain(wording("agents.label.road_advisor", { advisor: "opus" }));
        await expect(dialog.locator("[data-agent-road-remove]").first().isDisabled()).resolves.toBe(true);
        await expect(dialog.locator("[data-sortable-handle]").count()).resolves.toBe(0);
        await expect(dialog.locator("[data-agent-road-new]").count()).resolves.toBe(0);
        await expect(toggle("enabled").isDisabled()).resolves.toBe(true);
        await expect(toggle("projectUse").isDisabled()).resolves.toBe(true);
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "detached", timeout: 10_000 });

        // A seat whose declaration holds only its switch fixed says so, and its road takes a change while its switches
        // do not.
        const partly = list.locator("tr:has([data-own-agent$='-2'][data-own-agent^='scout-u'])").first();

        await partly.scrollIntoViewIfNeeded();
        await expect(partly.locator("[data-own-agent-origin]").textContent()).resolves.toBe(`${wording("own_agents.label.from_unit_unnamed")} · ${wording("own_agents.label.fixed_some")}`);
        await press(page, partly.locator("[data-row-settings]"), phone);
        await dialog.waitFor({ timeout: 10_000 });
        await expect(dialog.locator("[data-agent-road-remove]").first().isDisabled()).resolves.toBe(false);
        await expect(dialog.locator("[data-agent-road-new]").count()).resolves.toBe(1);
        await expect(toggle("enabled").isDisabled()).resolves.toBe(true);
        await expect(toggle("projectUse").isDisabled()).resolves.toBe(true);
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "detached", timeout: 10_000 });

        // A standing agent's settings hold its road list and no road field over it: the one road field is the new
        // road's.
        await press(page, worker.locator("[data-row-settings]"), phone);
        await dialog.waitFor({ timeout: 10_000 });

        const roads = dialog.locator("[data-agent-roads]");
        const fresh = roads.locator("[data-agent-road-new]");

        await expect(dialog.locator("[data-road-dialog-provider]").count()).resolves.toBe(0);
        await expect(dialog.locator("[data-road-provider]").count()).resolves.toBe(1);
        await expect(fresh.locator("[data-road-provider]").count()).resolves.toBe(1);
        await expect(roads.locator("[data-agent-road]").count()).resolves.toBe(2);

        // A provider stood off for the reader stands in the choice marked off with who closed it, unpickable
        // (docs/web.md, 「Settings」, the own-agents section).
        await press(page, fresh.locator("[data-road-provider]").getByRole("button"), phone);

        const closed = page.getByRole("option", { name: "OpenRouter", exact: false }).first();

        await closed.waitFor({ timeout: 10_000 });
        // Disabled as the list marks a choice no hand may pick.
        await expect(closed.evaluate((element) => element.hasAttribute("data-disabled") || element.getAttribute("aria-disabled") === "true")).resolves.toBe(true);
        await expect(closed.textContent()).resolves.toContain(wording("own_agents.label.provider_off"));
        await expect(closed.textContent()).resolves.toContain(wording("org_agents.label.decided_platform"));

        // One stood open is picked from the same opened list, and a model the reader's supply does not carry stands
        // disabled among its models.
        const deepseek = page.getByRole("option", { name: "DeepSeek", exact: false }).first();

        await deepseek.waitFor({ timeout: 10_000 });
        if (phone) await deepseek.tap();
        else await deepseek.click();
        await page.getByRole("listbox").waitFor({ state: "detached", timeout: 10_000 });
        await press(page, fresh.getByRole("button", { name: wording("common.label.model") }), phone);

        const flash = page.getByRole("option", { name: /deepseek-flash/ }).first();

        await flash.waitFor({ timeout: 10_000 });
        await expect(flash.evaluate((element) => element.hasAttribute("data-disabled") || element.getAttribute("aria-disabled") === "true")).resolves.toBe(true);
        await expect(flash.textContent()).resolves.toContain(wording("own_agents.label.not_supplied"));

        const pro = page.getByRole("option", { name: /deepseek-v4-pro/ }).first();

        if (phone) await pro.tap();
        else await pro.click();
        await page.getByRole("listbox").waitFor({ state: "detached", timeout: 10_000 });

        // The road is added at once, and taking the first away leaves the seat on the next: the reader's own change,
        // with nothing left to save.
        const listed = async (count: number) => await page.waitForFunction((held) => document.querySelectorAll("[data-road-dialog] [data-agent-road]").length === held, count, { timeout: 10_000 });

        await press(page, roads.locator("[data-agent-road-add]"), phone);
        await listed(3);
        await press(page, roads.locator("[data-agent-road='0'] [data-agent-road-remove]"), phone);
        await listed(2);
        await expect(page.locator("[data-road-dialog-save]").isDisabled()).resolves.toBe(true);
        await press(page, page.getByRole("button", { name: wording("common.action.cancel"), exact: true }), phone);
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
          await press(page, toggle("enabled"), phone);
          await press(page, page.locator("[data-road-dialog-save]"), phone);
          await dialog.waitFor({ state: "detached", timeout: 10_000 });
          await page.waitForFunction((held) => (document.querySelector("tr:has([data-own-agent^='worker-u']) [data-own-agent-back]") !== null) === held, changed, { timeout: 10_000 });
        }

        // Project use switched off is sent on its own in the row's change, and switched on again sends its opposite.
        const workerName = (await worker.locator("[data-own-agent]").getAttribute("data-own-agent"))!;

        for (const projectUse of [false, true]) {
          await page.waitForFunction(() => getComputedStyle(document.body).pointerEvents !== "none", undefined, { timeout: 10_000 });
          await press(page, worker.locator("[data-row-settings]"), phone);
          await dialog.waitFor({ timeout: 10_000 });
          await expect(toggle("projectUse").getAttribute("aria-checked")).resolves.toBe(String(!projectUse));
          await press(page, toggle("projectUse"), phone);
          await press(page, page.locator("[data-road-dialog-save]"), phone);
          await dialog.waitFor({ state: "detached", timeout: 10_000 });
          expect(changes.at(-1)).toEqual({ path: `/api/account/own-agents/${workerName}`, body: { projectUse } });
          await page.waitForFunction((changed) => (document.querySelector("tr:has([data-own-agent^='worker-u']) [data-own-agent-back]") !== null) === changed, !projectUse, { timeout: 10_000 });
        }

        // An agent added to a role in the add's window under a name of the reader's stands as the reader's own, shown by
        // that name, with its delete, and the window says in a notice that it was added; the same name again is
        // refused under the name, the window staying open.
        const before = await list.locator("[data-own-agent]").count();
        // A name of this run alone, so a console that served an earlier run still takes it.
        const name = `helper-${width}-${process.pid}`;

        await press(page, page.locator("[data-tab-add]"), phone);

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
        await press(page, page.locator("[data-tab-add]"), phone);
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

        // An agent that names no road holds an empty list, which says it follows its asker.
        await page.waitForFunction(() => getComputedStyle(document.body).pointerEvents !== "none", undefined, { timeout: 10_000 });
        await press(page, added.locator("[data-row-settings]"), phone);
        await dialog.waitFor({ timeout: 10_000 });
        await expect(dialog.locator("[data-agent-roads-none]").textContent()).resolves.toContain(wording("agents.label.agent_follows"));
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "detached", timeout: 10_000 });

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
        await page.goto(`${origin}/organization?company=me&tab=own-instructions`, { waitUntil: "load" });

        const organisation = page.locator("[data-own-org-instructions]");

        await organisation.getByText("Never share a customer's files outside the company.").waitFor({ timeout: 15_000 });
        await expect(organisation.textContent()).resolves.toContain("Never share a customer's files outside the company.");

        const own = page.locator("[data-own-instructions]");

        await expect(own.locator("[data-own-instructions-decided]").textContent()).resolves.toContain(wording("org_agents.label.decided_unit"));
        await expect(own.locator("[data-own-instruction='all'] [data-own-instruction-change]").isDisabled()).resolves.toBe(true);
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`lists a standing agent's roads in its settings, each with its advisor sent at once, ${width}px wide`, async () => {
      const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, locale: "ko-KR", serviceWorkers: "block", reducedMotion: "reduce" });
      const at = cookie.indexOf("=");

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

      try {
        const page = await context.newPage();
        const sent: { method: string; path: string; body: unknown }[] = [];

        page.on("request", (request) => {
          const path = new URL(request.url()).pathname;

          if (path.includes("/api/role-agents/")) sent.push({ method: request.method(), path: path.replace(/^.*\/api\/role-agents\/worker-u\d+/, ""), body: request.postDataJSON() });
        });
        await page.goto(`${origin}/organization?company=me&tab=agents`, { waitUntil: "load" });

        const list = page.locator("[data-own-agents-list]");
        const worker = list.locator("tr:has([data-own-agent^='worker-u'])").first();
        const dialog = page.locator("[data-road-dialog]");
        const roads = dialog.locator("[data-agent-roads]");
        const row = roads.locator("[data-agent-road='0']");
        const advisor = row.locator("[data-agent-road-editor] [data-road-advisor]");
        const none = wording("agents.label.default_marked", { value: wording("agents.label.switch_off") });
        const chosen = async (name: string) => await page.waitForFunction((word) => document.querySelector("[data-road-dialog] [data-agent-road='0'] [data-agent-road-words]")?.textContent?.includes(word) === true, name, { timeout: 10_000 });
        const change = async (name: string) => {
          await press(page, row.locator("[data-agent-road-edit]"), phone);
          await pick(page, advisor.getByRole("button"), name, phone);
          await press(page, row.locator("[data-agent-road-save]"), phone);
          await row.locator("[data-agent-road-editor]").waitFor({ state: "detached", timeout: 10_000 });
        };

        await worker.waitFor({ timeout: 30_000 });
        await press(page, worker.locator("[data-row-settings]"), phone);
        await roads.waitFor({ timeout: 10_000 });
        await expect(roads.locator("[data-agent-road]").count()).resolves.toBe(2);
        // No road carries a select of its own: the advisor is held in the edit form.
        await expect(roads.locator("[data-agent-road-advisor]").count()).resolves.toBe(0);
        await expect(roads.locator("[data-agent-road-account]").count()).resolves.toBe(0);
        // The road's remove button stands at the row's right end, on a phone's own line as much as beside the words.
        const held = (await roads.locator("[data-agent-road='0']").boundingBox())!;
        const remove = (await roads.locator("[data-agent-road='0'] [data-agent-road-remove]").boundingBox())!;

        expect(held.x + held.width - (remove.x + remove.width)).toBeLessThanOrEqual(8);

        await change("opus");
        await chosen(wording("agents.label.road_advisor", { advisor: "opus" }));
        expect(sent).toEqual([{ method: "PATCH", path: "/roads/0", body: { advisor: "opus" } }]);

        // Saved already, so the box closes with no question, and it opens again on what was chosen.
        await press(page, page.getByRole("button", { name: wording("common.action.cancel"), exact: true }), phone);
        await dialog.waitFor({ state: "detached", timeout: 10_000 });
        await press(page, worker.locator("[data-row-settings]"), phone);
        await chosen(wording("agents.label.road_advisor", { advisor: "opus" }));
        await change(none);
        expect(sent[1]).toEqual({ method: "PATCH", path: "/roads/0", body: { advisor: null } });
        await expect(row.locator("[data-agent-road-words]").textContent()).resolves.not.toContain(wording("agents.label.road_advisor", { advisor: "opus" }));

        // The subagent model stands beside the advisor in the edit form of a road whose provider takes one, and is saved
        // with the form's one change, its pick shown in the road's words.
        const subagent = row.locator("[data-agent-road-editor] [data-road-subagent-model]");

        await expect(roads.locator("[data-agent-road-subagent-model]").count()).resolves.toBe(0);
        await press(page, row.locator("[data-agent-road-edit]"), phone);
        await expect(subagent.count()).resolves.toBe(1);

        const boxes = await Promise.all([advisor.getByRole("button"), subagent.getByRole("button")].map(async (one) => (await one.boundingBox())!));

        for (const box of boxes) expect(box.x + box.width).toBeLessThanOrEqual(width);
        expect(boxes[0]!.x + boxes[0]!.width <= boxes[1]!.x || boxes[1]!.x + boxes[1]!.width <= boxes[0]!.x || boxes[0]!.y + boxes[0]!.height <= boxes[1]!.y || boxes[1]!.y + boxes[1]!.height <= boxes[0]!.y).toBe(true);
        await pick(page, subagent.getByRole("button"), "haiku", phone);
        await press(page, row.locator("[data-agent-road-save]"), phone);
        await row.locator("[data-agent-road-editor]").waitFor({ state: "detached", timeout: 10_000 });
        await chosen(wording("agents.label.road_subagent_model", { model: "haiku" }));
        expect(sent[2]).toEqual({ method: "PATCH", path: "/roads/0", body: { subagentModel: "haiku" } });

        // Every road's words read whole, however narrow the screen: none is cut.
        expect(await roads.locator("[data-agent-road-words]").evaluateAll((all) => all.filter((one) => one.scrollWidth > one.clientWidth).length)).toBe(0);

        // The list's order is changed by its handle alone, no road being put in use beside it: the road carried to the
        // top is the agent's road, which its row shows.
        await expect(roads.locator("[data-agent-road-use-now]").count()).resolves.toBe(0);

        const finger = phone ? await fingerOn(page) : null;

        for (const [at, word] of [[3, "DeepSeek"], [4, "Claude Code"]] as const) {
          await roads.locator("[data-agent-road-list]").scrollIntoViewIfNeeded();
          await standingStill(page);

          const from = (await roads.locator("[data-sortable-handle]").nth(1).boundingBox())!;
          const onto = (await roads.locator("[data-sortable-item]").first().boundingBox())!;

          if (finger !== null) {
            await finger.swipe({ x: from.x + from.width / 2, y: from.y + from.height / 2 }, { x: from.x + from.width / 2, y: onto.y + 4 }, { holdMs: 700, steps: 12, restMs: 250 });
          } else {
            await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
            await page.mouse.down();
            await page.mouse.move(from.x + from.width / 2, onto.y + 4, { steps: 12 });
            await page.mouse.up();
          }

          await page.waitForFunction((shown) => document.querySelector("tr:has([data-own-agent^='worker-u']) [data-own-agent-road]")?.textContent?.includes(shown) === true, word, { timeout: 10_000 });
          expect(sent[at]).toEqual({ method: "POST", path: "/roads/1/move", body: { to: 0 } });
        }
        await expect(page.locator("[data-road-dialog-save]").isDisabled()).resolves.toBe(true);

        // A road opened in its row with a change keeps the box from closing unasked; the row cancelled, it closes at once.
        const editor = roads.locator("[data-agent-road-editor]");
        const question = page.getByText(wording("common.title.discard_changes"));

        await press(page, roads.locator("[data-agent-road='0'] [data-agent-road-edit]"), phone);

        const model = editor.getByRole("button", { name: wording("common.label.model"), exact: true });
        const before = (await model.innerText()).trim();

        await press(page, model, phone);

        const other = page.getByRole("option").filter({ hasNotText: before }).first();

        await other.waitFor({ timeout: 10_000 });
        if (phone) await other.tap();
        else await other.click();
        await page.getByRole("listbox").waitFor({ state: "detached", timeout: 10_000 });
        await page.keyboard.press("Escape");
        await question.waitFor({ timeout: 10_000 });
        await page.keyboard.press("Escape");
        await question.waitFor({ state: "detached", timeout: 10_000 });
        await press(page, roads.locator("[data-agent-road-cancel]"), phone);
        await editor.waitFor({ state: "detached", timeout: 10_000 });
        expect(sent).toHaveLength(5);

        await press(page, page.getByRole("button", { name: wording("common.action.cancel"), exact: true }), phone);
        await dialog.waitFor({ state: "detached", timeout: 10_000 });
      } finally {
        await context.close();
      }
    }, 90_000);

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
        const tabOf = (group: "skills" | "mcp"): Locator => page.getByRole("tab", { name: wording(`attachments.label.${group}`), exact: true });

        await press(page, tabOf("mcp"), phone);
        await expect(mcp.locator("[data-attachments-takes-none]").textContent()).resolves.toBe(wording("attachments.label.takes_no_mcp"));
        await expect(mcp.getByRole("checkbox", { name: "Tickets" }).isDisabled()).resolves.toBe(true);
        await press(page, tabOf("skills"), phone);
        await expect(skills.getByRole("checkbox", { name: "Notes" }).getAttribute("aria-checked")).resolves.toBe("true");
        await expect(skills.getByRole("checkbox", { name: "review-steps" }).getAttribute("aria-checked")).resolves.toBe("false");
        await expect(form.locator("[data-attachments-takes-none]").count()).resolves.toBe(1);

        // The built-ins stand first in each group, marked as built-ins, used or held off as the agent is; the MCP tools the
        // system hands stand even where the line takes no attached MCP server.
        await expect(skills.locator("[data-pick='built-in:planning']").textContent()).resolves.toContain(wording("attachments.label.built_in"));
        await expect(skills.getByRole("checkbox", { name: "planning" }).getAttribute("aria-checked")).resolves.toBe("true");
        await press(page, tabOf("mcp"), phone);
        await expect(mcp.getByRole("checkbox", { name: "Mail ko" }).getAttribute("aria-checked")).resolves.toBe("false");
        await expect(mcp.getByRole("checkbox", { name: "Mail ko" }).isDisabled()).resolves.toBe(false);
        await expect(form.locator("[data-attachments-locked]").count()).resolves.toBe(0);
        await expect(form.locator("[data-attachments-github]").isDisabled()).resolves.toBe(false);

        // Nothing changed, nothing to save; a skill checked opens the save.
        await expect(page.locator("[data-attachments-save]").isDisabled()).resolves.toBe(true);
        await press(page, mcp.getByRole("checkbox", { name: "Mail ko" }), phone);
        await press(page, tabOf("skills"), phone);
        await press(page, skills.getByRole("checkbox", { name: "review-steps" }), phone);
        await press(page, skills.getByRole("checkbox", { name: "planning" }), phone);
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
        extension,
        parts: [{ kind: "skill", name: "minutes", titles: {}, descriptions: {}, permissions: { network: [], secrets: [] }, server: null, tools: [], hooks: [] }],
        leftOut: [],
        listing: { category: null, details: {}, icon: null, links: { documentation: null, support: null, website: null, privacy: null }, developer: null },
        reach: { network: true, secrets: true, held: [] }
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
        await route.fulfill({ json: { id: "17-minutes", key: "shared-3-17-minutes", kind: "skill", name: "minutes", title: "Minutes", extension, parts: [{ kind: "skill", name: "minutes" }] } });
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
        await press(page, ask.getByRole("button", { name: wording("app_catalogue.action.install") }), phone);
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
