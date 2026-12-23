import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, BrowserContext, Locator, Page, Route } from "playwright-core";

// A console dialog holds a change only while its values differ from what it opened with (docs/web.md, 「Forms」;
// bmo-ui's docs/components.md, its forms): text is read trimmed and every kind of nothing alike, so a dialog left
// untouched, or one whose change was put back, closes at once on Esc and on the back gesture, while one holding a
// change asks before it is thrown away, and Esc on that question keeps the dialog. A form whose data lands after the
// reader began reads its change against what it opened with, and one the reader left alone takes what landed and still
// holds no change; a read that lands once its dialog has closed leaves the next opening its own. The dialogs read are
// an organisation post, opened from the chart and from a person's manage menu; a supervisor's persona; a machine's CPU
// limit; and a role's and a repository's settings. A desktop's width and a phone's. The post dialog's close is read
// too, standing on its head's centre line at the head's trailing end.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up, and serves
// what the console's stand-ins do not answer — a supervisor's settings, a machine's reading — through the page's own
// routes.

// The roles share the agents page with the other agent sections, so their add stands at their own section's head
// (docs/web.md, 「System and organisation」).
const ROLE_ADD = '[data-organization-head] [data-tab-add]';
const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "opened-with", password: "fixture-password-3376" };
const RUN = Date.now().toString(36);
const WIDTHS = [
  { width: 1280, height: 800 },
  { width: 360, height: 780 }
];
// The company's one role, the post dialog's role to change to.
const ROLE = { key: "lead", name: "Lead" };
// The room-scope supervisor the agency's stand-in holds, whose settings carry a persona, and the file it reads that
// persona from while it keeps none of its own.
const SUPERVISOR = { name: "agent-c", label: "Agent C" };
const PERSONA_FILE = "A persona read from its file.";
// What the agency answers once a dialog has opened, where it has changed meanwhile.
const LANDED = "Read after opening";

let browser: Browser | null = null;
let cookie = "";
let self = "";
// Long enough that a phone's post dialog cuts its path in the unit select, so the line's tooltip stands
// ready for every focus that select takes, the one the discard question hands back among them.
let subunit = { id: 0, name: `post-${RUN}-of-the-second-floor` };

async function call<T>(path: string, method: string, body?: unknown): Promise<T> {
  const answer = await fetch(`${origin}${path}`, {
    method,
    headers: { cookie, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });

  expect({ path, ok: answer.ok }).toEqual({ path, ok: true });

  return (answer.status === 204 ? null : await answer.json().catch(() => null)) as T;
}

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ACCOUNT) });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;

  // A company of this run with the account standing in it, a unit under it to give the account a post in, and one role.
  const company = (await call<{ id: number }>("/api/organization/units", "POST", { name: `opened-${RUN}`, parent: null })).id;

  subunit = { id: (await call<{ id: number }>("/api/organization/units", "POST", { name: subunit.name, parent: company })).id, name: subunit.name };
  self = (await call<{ user: string; name: string }[]>("/api/users", "GET")).find((one) => one.name === ACCOUNT.name)!.user;
  await call(`/api/organization/users/${encodeURIComponent(self)}/unit`, "PUT", { unit: company });
  await call(`/api/organization/companies/${company}/roles`, "PUT", { roles: [ROLE] });

  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

async function contextAt(width: number, height: number): Promise<BrowserContext> {
  const context = await browser!.newContext({ viewport: { width, height }, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

  return context;
}

// The development console builds a screen the first time one is asked for, which may take a while.
async function visit(page: Page, path: string): Promise<void> {
  await page.goto(`${origin}${path}`, { waitUntil: "load", timeout: 60_000 });
  await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false, null, { timeout: 60_000 });
}

function discard(page: Page): Locator {
  return page.getByRole("button", { name: wording("common.action.discard"), exact: true });
}

function saveButton(page: Page): Locator {
  return page.getByRole("dialog").getByRole("button", { name: wording("common.action.save"), exact: true });
}

async function saveIs(page: Page, state: "enabled" | "disabled"): Promise<void> {
  await saveButton(page).and(page.locator(`:${state}`)).waitFor({ timeout: 10_000 });
}

// The dialog marked by one of its fields closes at once, asking nothing: on Esc, or on the back gesture.
async function closesAtOnce(page: Page, field: Locator, by: "escape" | "back" = "escape"): Promise<void> {
  if (by === "escape") await page.keyboard.press("Escape");
  else await page.goBack();

  await field.waitFor({ state: "detached", timeout: 10_000 });
  expect(await discard(page).count()).toBe(0);
}

// The dialog marked by one of its fields asks before its change is thrown away; Esc on the question keeps the
// dialog with its change, and discarding closes it.
async function asksThenDiscards(page: Page, field: Locator): Promise<void> {
  await page.keyboard.press("Escape");
  await discard(page).waitFor({ timeout: 10_000 });
  await page.keyboard.press("Escape");
  await discard(page).waitFor({ state: "detached", timeout: 10_000 });
  expect(await field.count()).toBe(1);

  await field.focus();
  await page.keyboard.press("Escape");
  await discard(page).click();
  await field.waitFor({ state: "detached", timeout: 10_000 });
}

// How far the open dialog's close stands from its head's centre line, where the title, or the title and its
// description, stand as one block (docs/web.md, 「Floating things」), and whether it ends the head's row.
async function closeOffCentre(page: Page): Promise<{ off: number; corner: boolean }> {
  return await page.getByRole("dialog").evaluate((dialog) => {
    const edge = dialog.getBoundingClientRect();
    const title = dialog.querySelector("[data-slot=header] [data-slot=title]")!;
    const line = title.getBoundingClientRect().top + parseFloat(getComputedStyle(title).lineHeight) / 2;
    const close = dialog.querySelector("[data-slot=header] [data-slot=close], [data-slot=header] button[aria-label]")!.getBoundingClientRect();

    return { off: Math.abs((close.top + close.bottom) / 2 - line), corner: Math.abs(close.top - edge.top - (edge.right - close.right)) <= 1 };
  });
}

// One choice of a select or a select menu, the list closed after it.
async function choose(page: Page, select: Locator, option: string | RegExp): Promise<void> {
  await select.click();
  await page.getByRole("option", { name: option, exact: true }).first().click();
  await page.getByRole("listbox").waitFor({ state: "detached", timeout: 10_000 });
}

// One person chosen in a select of people, the list closed after it: a person's row wears their mark and their unit
// beside their name, so the row is found by the name it holds.
async function choosePerson(page: Page, select: Locator, name: string): Promise<void> {
  await select.click();
  await page.getByRole("option").filter({ has: page.getByText(name, { exact: true }) }).first().click();
  await page.getByRole("listbox").waitFor({ state: "detached", timeout: 10_000 });
}

// A route whose answers are held while it is armed until the test lets them land, each laid over by `change` first.
function heldAnswer(change: (body: unknown) => unknown): { armed: { on: boolean }; land: () => void; handle: (route: Route) => Promise<void> } {
  const armed = { on: false };
  let land = (): void => {};
  const landed = new Promise<void>((resolve) => {
    land = resolve;
  });

  return {
    armed,
    land: () => land(),
    handle: async (route) => {
      if (!armed.on) return await route.fallback();

      const answer = await route.fetch();
      const body = change(await answer.json());

      await landed;
      // A request the page dropped meanwhile has no one to answer.
      await route.fulfill({ response: answer, json: body }).catch(() => undefined);
    }
  };
}

// A new record's form opened from a settings tab and closed untouched while the list it read as it opened is held,
// that read let land only once the form has closed, and what landed drawn in the tab, where the record the change
// names shows the text `landed`.
async function addClosedBeforeItsReadLands(page: Page, add: string, list: RegExp, change: (body: unknown) => unknown, field: Locator, landed: string | null, tab?: Locator): Promise<void> {
  const held = heldAnswer(change);

  await page.context().route(list, held.handle);
  held.armed.on = true;
  await page.locator(add).click({ timeout: 30_000 });
  await tab?.click({ timeout: 10_000 });
  await field.waitFor({ timeout: 10_000 });
  await closesAtOnce(page, field);
  held.armed.on = false;
  const landing = page.waitForResponse((answer) => list.test(answer.url()));

  held.land();
  await landing;
  // Null where the tab folds away the column that would show what landed.
  if (landed !== null) await page.getByText(landed, { exact: true }).first().waitFor({ timeout: 10_000 });
  await page.context().unroute(list, held.handle);
}

// A machine's reading with no CPU limit of its own and none its chip names.
function machine(name: string): Record<string, unknown> {
  return {
    name,
    label: name,
    kind: "ssh",
    hardware: {
      host: name, kernel: "6.1", os: "Linux", hostOs: null, wsl: false, sensorLibrary: "ok", uptimeSeconds: 1000, load: [0.1, 0.2, 0.3],
      cpu: { model: "CPU", threadCount: 8, usage: 0.1, celsius: 40, limitCelsius: null, mhz: 3000, peakMhz: 4000, watts: 30, chip: null, sensors: [] },
      memory: { usedKb: 1_000, totalKb: 8_000, share: 0.125, swapUsedKb: 0, swapTotalKb: 0, swapShare: 0 },
      gpus: [], storage: [], board: { sensors: [], fans: [] }, services: { running: 1, failed: [] }
    },
    failure: null,
    readAt: Math.floor(Date.now() / 1000),
    tracking: true,
    cpuLimit: null
  };
}

describe.skipIf(!origin || !touchReady())("a console dialog holds a change only while its values differ from what it opened with", () => {
  for (const { width, height } of WIDTHS) {
    test(`a post opened from the chart asks only once a person or its role is changed, at ${width}px`, async () => {
      const context = await contextAt(width, height);
      const page = await context.newPage();
      const role = page.locator("[data-post-role]");
      const open = async (): Promise<void> => {
        await page.locator("[data-unit-add-post]").click();
        await role.waitFor({ timeout: 10_000 });
      };

      try {
        await visit(page, `/organization?tab=unit-posts&unit=${subunit.id}`);

        await open();
        // The close stands in the dialog's top right corner, as far from the top as from the right, on the title's line.
        expect(await closeOffCentre(page)).toEqual({ off: expect.any(Number), corner: true });
        expect((await closeOffCentre(page)).off).toBeLessThanOrEqual(1);
        await closesAtOnce(page, role);
        await open();
        await closesAtOnce(page, role, "back");

        await open();
        await choosePerson(page, page.locator("[data-post-person]"), ACCOUNT.name);
        await asksThenDiscards(page, role);

        // A role changed asks; changed back to none, the dialog holds nothing again.
        await open();
        await choose(page, role, ROLE.name);
        await page.keyboard.press("Escape");
        await discard(page).waitFor({ timeout: 10_000 });
        await page.keyboard.press("Escape");
        await discard(page).waitFor({ state: "detached", timeout: 10_000 });
        await choose(page, role, wording("organization.label.no_position"));
        await closesAtOnce(page, role);
      } finally {
        await context.close();
      }
    }, 90_000);

    // The manage menu's leaving is drawn after the dialog its item opened has taken the focus, so the menu hands its
    // button no focus while the dialog stands (docs/web.md, 「Focus」): the focus stays in the dialog, and the question
    // hands it back to the unit as it closes.
    test(`a post opened from a person's manage menu asks only once a unit is chosen, at ${width}px`, async () => {
      const context = await contextAt(width, height);
      const page = await context.newPage();
      const unit = page.locator("[data-post-unit]");
      const open = async (): Promise<void> => {
        await page.locator("[data-roster-manage]:visible").click({ timeout: 30_000 });
        await page.getByRole("menuitem", { name: wording("roster.action.add_post"), exact: true }).click();
        await unit.waitFor({ timeout: 10_000 });
      };

      try {
        await visit(page, `/organization?tab=people&user=${encodeURIComponent(self)}`);

        await open();
        await closesAtOnce(page, unit);
        await open();
        await closesAtOnce(page, unit, "back");

        await open();
        await choose(page, unit, new RegExp(`${subunit.name}$`));
        await saveIs(page, "enabled");
        expect(await discard(page).count()).toBe(0);
        await page.getByRole("menu").waitFor({ state: "detached", timeout: 10_000 });
        expect(await page.evaluate(() => document.activeElement?.closest("[role=dialog]") !== null)).toBe(true);
        // At a phone's width the chosen path stands cut, so its tooltip is up when the discard question hands the
        // focus back, and the next Esc must still ask.
        if (width === 360) expect(await unit.evaluate((select) => [...select.querySelectorAll("span")].some((one) => one.scrollWidth > one.clientWidth))).toBe(true);
        await asksThenDiscards(page, unit);
      } finally {
        await context.close();
      }
    }, 90_000);

    // A supervisor's bot accounts are rows saying whether each chat service holds one (docs/web.md, the supervisor's bot
    // accounts), each changed in a dialog of its own over the settings dialog: its value never shown, a half-written new
    // account refused before anything is sent, and each save or removal sent by itself, closing that dialog alone.
    test(`a supervisor's bot accounts are saved from their own dialog, each service as the agency takes it, at ${width}px`, async () => {
      const context = await contextAt(width, height);
      const page = await context.newPage();
      const address = `/api/supervisors/${SUPERVISOR.name}/accounts`;
      const sent: { method: string; path: string; body: unknown }[] = [];
      let rows = [
        { service: "service-a", label: "Service A", account: null as { number: string } | null },
        { service: "service-b", label: "Service B", account: { number: "200" } as { number: string } | null },
        { service: "service-c", label: "Service C", account: { number: "300" } as { number: string } | null }
      ];

      await context.route(`**${address}**`, async (route) => {
        const request = route.request();
        // The console may stand under a base path, so the part after the accounts address is read wherever it stands.
        const pathname = new URL(request.url()).pathname;
        const path = pathname.slice(pathname.indexOf(address) + address.length);

        if (request.method() !== "GET") {
          const body = request.postDataJSON() as { number?: string; value?: string } | null;
          const service = decodeURIComponent(path.slice(1));

          sent.push({ method: request.method(), path, body });
          rows = rows.map((row) => (row.service !== service ? row : { ...row, account: request.method() === "DELETE" ? null : { number: body?.number ?? row.account?.number ?? "" } }));
        }

        return await route.fulfill({ json: { items: rows } });
      });

      try {
        await visit(page, `/organization?company=me&tab=agents`);
        await page.getByRole("button", { name: wording("agents.aria.settings_of", { name: SUPERVISOR.label }), exact: true }).click({ timeout: 30_000 });

        const section = page.locator("[data-supervisor-accounts]");
        const form = page.locator("[data-supervisor-account-form]");
        const number = page.locator("[data-supervisor-account-number]");
        const value = page.locator("[data-supervisor-account-value]");
        const save = page.locator("[data-supervisor-account-save]");
        const row = (service: string) => section.locator(`[data-supervisor-account=${service}]`);
        const open = async (service: string): Promise<void> => {
          await section.getByRole("button", { name: wording("agents.aria.bot_account_change", { service }), exact: true }).click();
          await number.waitFor({ timeout: 10_000 });
        };
        const closed = async (): Promise<void> => {
          await form.waitFor({ state: "detached", timeout: 10_000 });
          expect(await section.count()).toBe(1);
          expect(await discard(page).count()).toBe(0);
        };

        await row("service-c").waitFor({ timeout: 15_000 });
        expect(await section.locator("[data-supervisor-account]").count()).toBe(3);
        expect(await section.locator("input").count()).toBe(0);
        expect(await row("service-a").getByText(wording("agents.label.bot_account_unconnected"), { exact: true }).count()).toBe(1);
        expect(await row("service-b").getByText(wording("agents.label.bot_account_connected"), { exact: true }).count()).toBe(1);

        // Left untouched it closes at once, on Esc and on Back, the settings dialog staying.
        await open("Service B");
        expect(await value.inputValue()).toBe("");
        expect(await value.getAttribute("type")).toBe("password");
        expect(await value.getAttribute("placeholder")).toBe(wording("agents.label.bot_account_value_unchanged"));
        await save.and(page.locator(":disabled")).waitFor({ timeout: 10_000 });
        await page.keyboard.press("Escape");
        await closed();
        await open("Service B");
        await page.goBack();
        await closed();
        // Changed and changed back, it holds no change.
        await open("Service B");
        await number.fill("200x");
        await number.fill("200");
        await page.keyboard.press("Escape");
        await closed();

        // Changed, it asks, and Back on the question keeps it open as written.
        await open("Service A");
        await number.fill("100");
        await page.keyboard.press("Escape");
        await discard(page).waitFor({ timeout: 10_000 });
        await page.goBack();
        await discard(page).waitFor({ state: "detached", timeout: 10_000 });
        expect(await number.inputValue()).toBe("100");

        // A new account with its number alone is refused under its secret value, and nothing is sent.
        await save.click();
        await form.getByText(wording("agents.error.bot_account_incomplete"), { exact: true }).waitFor({ timeout: 10_000 });
        expect(sent).toEqual([]);

        await value.fill("100:value-a");
        await save.click();
        await closed();
        await row("service-a").getByText(wording("agents.label.bot_account_connected"), { exact: true }).waitFor({ timeout: 10_000 });

        await open("Service B");
        await value.fill("200:value-z");
        await save.click();
        await closed();

        await open("Service B");
        expect(await value.inputValue()).toBe("");
        await page.keyboard.press("Escape");
        await closed();

        // The foot keeps the removal at its start and the save at its end, inside the screen.
        await open("Service C");
        const remove = page.locator("[data-supervisor-account-delete]");
        const boxOf = async (button: Locator) => (await button.boundingBox())!;
        const [removeBox, cancelBox, saveBox] = [await boxOf(remove), await boxOf(page.locator("[data-supervisor-account-cancel]")), await boxOf(save)];

        const middle = (box: { y: number; height: number }): number => box.y + box.height / 2;

        expect(Math.abs(middle(removeBox) - middle(cancelBox))).toBeLessThanOrEqual(1);
        expect(Math.abs(middle(cancelBox) - middle(saveBox))).toBeLessThanOrEqual(1);
        expect(removeBox.x).toBeGreaterThanOrEqual(0);
        expect(removeBox.x + removeBox.width).toBeLessThan(cancelBox.x);
        expect(cancelBox.x + cancelBox.width).toBeLessThanOrEqual(saveBox.x);
        expect(saveBox.x + saveBox.width).toBeLessThanOrEqual(width);

        // A removal asks first, and Back on the question keeps the account's dialog with nothing sent.
        const question = page.getByRole("dialog", { name: wording("agents.message.bot_account_delete", { service: "Service C" }), exact: true });

        await remove.click();
        await question.waitFor({ timeout: 10_000 });
        await page.goBack();
        await question.waitFor({ state: "detached", timeout: 10_000 });
        expect(await number.inputValue()).toBe("300");
        expect(sent.length).toBe(2);

        await remove.click();
        await question.getByRole("button", { name: wording("common.action.delete"), exact: true }).click();
        await closed();
        await row("service-c").getByText(wording("agents.label.bot_account_unconnected"), { exact: true }).waitFor({ timeout: 10_000 });

        expect(sent).toEqual([
          { method: "PUT", path: "/service-a", body: { number: "100", value: "100:value-a" } },
          { method: "PATCH", path: "/service-b", body: { value: "200:value-z" } },
          { method: "DELETE", path: "/service-c", body: null }
        ]);
        // Nothing of it is left for the settings dialog to save.
        await saveIs(page, "disabled");
      } finally {
        await context.close();
      }
    }, 90_000);

    test(`a supervisor's name tag shows its default until one is written, and a written one is saved trimmed, at ${width}px`, async () => {
      const context = await contextAt(width, height);
      const page = await context.newPage();
      const tag = page.getByRole("dialog").getByRole("textbox", { name: wording("agents.label.name_tag"), exact: true });
      const sent: unknown[] = [];

      await context.route(`**/api/supervisors/${SUPERVISOR.name}`, async (route) => {
        if (route.request().method() !== "PATCH") return route.fallback();
        const body = route.request().postDataJSON() as Record<string, unknown>;

        sent.push(body);
        return route.fallback();
      });

      try {
        // The supervisor starts with no tag of its own, whatever a run before left.
        await page.request.patch(`${origin}/api/supervisors/${SUPERVISOR.name}`, { data: { nameTag: null } });
        await visit(page, `/organization?company=me&tab=agents`);
        await page.getByRole("button", { name: wording("agents.aria.settings_of", { name: SUPERVISOR.label }), exact: true }).click({ timeout: 30_000 });
        await tag.waitFor({ timeout: 15_000 });

        // Empty, its placeholder the default made of the label, and the line under it saying what it is for.
        expect(await tag.inputValue()).toBe("");
        expect(await tag.getAttribute("placeholder")).toBe(wording("agents.label.name_tag_default", { name: SUPERVISOR.label }));
        await page.getByRole("dialog").getByText(wording("agents.message.name_tag_hint"), { exact: true }).waitFor({ timeout: 10_000 });

        // A tag written, an emoji in it, makes a change, and nothing but spaces makes none.
        await tag.click();
        await page.keyboard.type("   ");
        await saveIs(page, "disabled");
        await tag.fill(" \u{1F916} Agent ");
        await saveIs(page, "enabled");
        const saved = page.waitForRequest((request) => request.method() === "PATCH" && request.url().endsWith(`/api/supervisors/${SUPERVISOR.name}`), { timeout: 10_000 });

        await saveButton(page).click();
        await saved;
        expect(sent.at(-1)).toMatchObject({ nameTag: "\u{1F916} Agent" });

        // Emptied and saved, it goes back to the default, so the next width opens on it again.
        await page.getByRole("button", { name: wording("agents.aria.settings_of", { name: SUPERVISOR.label }), exact: true }).click({ timeout: 30_000 });
        await tag.waitFor({ timeout: 15_000 });
        expect(await tag.inputValue()).toBe("\u{1F916} Agent");
        await tag.fill("");

        const emptied = page.waitForRequest((request) => request.method() === "PATCH" && request.url().endsWith(`/api/supervisors/${SUPERVISOR.name}`), { timeout: 10_000 });

        await saveButton(page).click();
        await emptied;
        expect(sent.at(-1)).toMatchObject({ nameTag: null });
      } finally {
        await context.close();
      }
    }, 90_000);

    test(`a supervisor's persona typed back to its file's text holds no change, at ${width}px`, async () => {
      const context = await contextAt(width, height);
      const page = await context.newPage();
      const persona = page.getByRole("textbox", { name: wording("agents.label.piece_persona"), exact: true });
      const fileMark = page.getByRole("dialog").getByText(wording("agents.label.persona_file"), { exact: true });
      const open = async (): Promise<void> => {
        await page.getByRole("button", { name: wording("agents.aria.settings_of", { name: SUPERVISOR.label }), exact: true }).click({ timeout: 30_000 });
        // The persona stands in the dialog's system prompt tab, shown once that tab is pressed.
        await page.locator("[data-supervisor-tabs]").getByRole("tab", { name: wording("agents.label.agent_prompt") }).click();
        await persona.waitFor({ timeout: 15_000 });
        expect(await persona.inputValue()).toBe(PERSONA_FILE);
      };

      await context.route(`**/api/supervisors/${SUPERVISOR.name}/settings`, (route) =>
        route.fulfill({
          json: {
            name: SUPERVISOR.name, sessions: 0, generation: {}, generationSettings: [], referenceOn: true, persona: null, personaFile: PERSONA_FILE, liveOn: false, liveHearing: null, liveVoice: null, liveSilenceMs: null, livePatienceMs: null, liveWaits: null, messageLanguage: null, voiceLanguage: null, briefingLanguage: null, outputLanguages: { messageLanguage: [], voiceLanguage: [], briefingLanguage: [] }, registrations: [],
            system: { text: PERSONA_FILE, characters: PERSONA_FILE.length, hash: "0".repeat(64) }
          }
        })
      );

      try {
        await visit(page, `/organization?company=me&tab=agents`);

        await open();
        await saveIs(page, "disabled");
        await closesAtOnce(page, persona);

        // Typed onto and put back: the file's text again.
        await open();
        await persona.click();
        await page.keyboard.press("ControlOrMeta+End");
        await page.keyboard.type(" more");
        await saveIs(page, "enabled");
        for (let at = 0; at < 5; at += 1) await page.keyboard.press("Backspace");
        await saveIs(page, "disabled");
        expect(await persona.inputValue()).toBe(PERSONA_FILE);
        await fileMark.waitFor({ timeout: 10_000 });
        await closesAtOnce(page, persona);

        // Emptied, an own empty persona, then written out again as the file's.
        await open();
        await persona.click();
        await page.keyboard.press("ControlOrMeta+a");
        await page.keyboard.press("Backspace");
        await saveIs(page, "enabled");
        await page.keyboard.type(PERSONA_FILE);
        await saveIs(page, "disabled");
        await closesAtOnce(page, persona, "back");

        // A persona of its own asks.
        await open();
        await persona.click();
        await page.keyboard.press("ControlOrMeta+End");
        await page.keyboard.type("abc");
        await saveIs(page, "enabled");
        await asksThenDiscards(page, persona);
      } finally {
        await context.close();
      }
    }, 90_000);

    test(`a supervisor's dialog pressed before its sleep setting lands holds no change, at ${width}px`, async () => {
      const context = await contextAt(width, height);
      const page = await context.newPage();
      const name = page.getByRole("dialog").getByRole("textbox", { name: wording("agents.label.name_tag"), exact: true });
      let land = (): void => {};
      const landed = new Promise<void>((resolve) => {
        land = resolve;
      });

      await context.route(`**/api/supervisors/${SUPERVISOR.name}/sleep`, async (route) => {
        await landed;
        await route.fulfill({ json: { on: true, hour: null, defaultHour: 3, sleptOn: null, triedAt: null } }).catch(() => undefined);
      });

      try {
        await visit(page, `/organization?company=me&tab=agents`);
        await page.getByRole("button", { name: wording("agents.aria.settings_of", { name: SUPERVISOR.label }), exact: true }).click({ timeout: 30_000 });
        await name.waitFor({ timeout: 15_000 });
        await name.click();
        land();
        await page.locator("[data-sleep-fields] [role=switch]").waitFor({ timeout: 10_000 });
        await saveIs(page, "disabled");
        await closesAtOnce(page, name);
      } finally {
        await context.close();
      }
    }, 90_000);

    test(`a CPU limit typed and emptied again on a machine with none holds no change, at ${width}px`, async () => {
      const context = await contextAt(width, height);
      const page = await context.newPage();
      const limit = page.getByRole("dialog").locator("input");
      const open = async (): Promise<void> => {
        await page.getByRole("button", { name: wording("hardware.title.cpu_limit"), exact: true }).click({ timeout: 30_000 });
        await limit.waitFor({ timeout: 10_000 });
        expect(await limit.inputValue()).toBe("");
      };

      await context.route("**/api/nodes", (route) => route.fulfill({ json: [{ name: "node-a", label: "Node A", kind: "ssh", thisMachine: false }] }));
      await context.route((url) => url.pathname.includes("/api/hardware/machines"), async (route) => {
        const rest = new URL(route.request().url()).pathname.split("/api/hardware/machines")[1] ?? "";

        if (rest === "" || rest === "/") return await route.fulfill({ json: [machine("node-a")] });
        if (rest.endsWith("/live")) return await route.fulfill({ json: { at: [], series: {}, now: Math.floor(Date.now() / 1000) } });
        if (rest.endsWith("/history")) return await route.fulfill({ json: { at: [], pointSeconds: 5, series: {} } });

        return await route.fulfill({ json: machine(decodeURIComponent(rest.slice(1))) });
      });

      try {
        await visit(page, `/monitor/node-a`);

        await open();
        await closesAtOnce(page, limit);

        // A number typed, then the box emptied: no limit, as it opened.
        await open();
        await limit.click();
        await page.keyboard.type("80");
        await limit.blur();
        await saveIs(page, "enabled");
        await limit.click();
        await page.keyboard.press("ControlOrMeta+a");
        await page.keyboard.press("Backspace");
        await limit.blur();
        await saveIs(page, "disabled");
        await closesAtOnce(page, limit);

        await open();
        await limit.click();
        await page.keyboard.type("85");
        await limit.blur();
        await saveIs(page, "enabled");
        await asksThenDiscards(page, limit);
      } finally {
        await context.close();
      }
    }, 90_000);

    test(`a role's dialog asks only for a change still standing, at ${width}px`, async () => {
      const context = await contextAt(width, height);
      const page = await context.newPage();
      const description = page.getByRole("dialog").getByRole("textbox", { name: wording("agents.label.description"), exact: true });
      const name = page.getByRole("dialog").getByRole("textbox", { name: wording("common.label.name"), exact: true });
      const open = async (): Promise<void> => {
        await page.locator("tr:has(#setting-role-worker) [data-row-settings]").click({ timeout: 30_000 });
        await description.waitFor({ timeout: 10_000 });
      };

      try {
        await visit(page, `/organization?company=platform&tab=roles`);

        // A new role's empty form, left as it opened.
        await page.locator(ROLE_ADD).click({ timeout: 30_000 });
        await name.waitFor({ timeout: 10_000 });
        await closesAtOnce(page, name);

        await open();
        await closesAtOnce(page, description);
        await open();
        await closesAtOnce(page, description, "back");

        // Typed and taken back, or nothing but spaces: no change.
        await open();
        await description.click();
        await page.keyboard.type("abc");
        await saveIs(page, "enabled");
        for (let at = 0; at < 3; at += 1) await page.keyboard.press("Backspace");
        await saveIs(page, "disabled");
        await closesAtOnce(page, description);

        await open();
        await description.click();
        await page.keyboard.type("   ");
        await saveIs(page, "disabled");
        await closesAtOnce(page, description);

        await open();
        await description.click();
        await page.keyboard.type("abc");
        await asksThenDiscards(page, description);
      } finally {
        await context.close();
      }
    }, 90_000);

    test(`a role's dialog reads its change against what it opened with when the role lands late, at ${width}px`, async () => {
      const context = await contextAt(width, height);
      const page = await context.newPage();
      const description = page.getByRole("dialog").getByRole("textbox", { name: wording("agents.label.description"), exact: true });
      const late = (held: ReturnType<typeof heldAnswer>) => async (): Promise<void> => {
        held.armed.on = true;
        await page.locator("tr:has(#setting-role-worker) [data-row-settings]").click({ timeout: 30_000 });
        await description.waitFor({ timeout: 10_000 });
      };
      const changed = (body: unknown): unknown => {
        const view = body as { roles: { name: string; description: string | null }[] };

        return { ...view, roles: view.roles.map((one) => (one.name === "worker" ? { ...one, description: LANDED } : one)) };
      };

      try {
        await visit(page, `/organization?company=platform&tab=roles`);
        await page.locator("#setting-role-worker").waitFor({ timeout: 20_000 });

        // Written before the role lands: what was written stays, read against the empty description it opened with.
        const first = heldAnswer(changed);

        await context.route(/\/api\/roles$/, first.handle);
        await late(first)();
        await description.click();
        await page.keyboard.type("abc");
        const landing = page.waitForResponse((answer) => /\/api\/roles$/.test(new URL(answer.url()).pathname));

        first.land();
        await landing;
        expect(await description.inputValue()).toBe("abc");
        await page.keyboard.press("Escape");
        await discard(page).waitFor({ timeout: 10_000 });
        await page.keyboard.press("Escape");
        await discard(page).waitFor({ state: "detached", timeout: 10_000 });
        await description.click();
        await page.keyboard.press("End");
        for (let at = 0; at < 3; at += 1) await page.keyboard.press("Backspace");
        await saveIs(page, "disabled");
        await closesAtOnce(page, description);
        await context.unroute(/\/api\/roles$/, first.handle);

        // Pressed but left alone while the role lands changed: the form takes what landed and holds no change.
        const second = heldAnswer(changed);

        await context.route(/\/api\/roles$/, second.handle);
        await late(second)();
        await description.click();
        second.land();
        await page.waitForFunction((text) => [...document.querySelectorAll("[role=dialog] input")].some((one) => (one as HTMLInputElement).value === text), LANDED, { timeout: 10_000 });
        await saveIs(page, "disabled");
        await closesAtOnce(page, description);
      } finally {
        await context.close();
      }
    }, 90_000);

    test(`a role's dialog opened after a new role's form closed before its read landed holds no change, at ${width}px`, async () => {
      const context = await contextAt(width, height);
      const page = await context.newPage();
      const dialog = page.getByRole("dialog");
      const name = dialog.getByRole("textbox", { name: wording("common.label.name"), exact: true });
      const description = dialog.getByRole("textbox", { name: wording("agents.label.description"), exact: true });
      const skill = "landed-skill";
      const changed = (body: unknown): unknown => {
        const view = body as { roles: { name: string }[] };

        return { ...view, roles: view.roles.map((one) => (one.name === "worker" ? { ...one, skills: [skill] } : one)) };
      };

      try {
        await visit(page, `/organization?company=platform&tab=roles`);
        await page.locator("#setting-role-worker").waitFor({ timeout: 20_000 });
        // The skills column folds away, so the answer alone says it landed.
        await addClosedBeforeItsReadLands(page, ROLE_ADD, /\/api\/roles$/, changed, name, null);

        await page.locator("tr:has(#setting-role-worker) [data-row-settings]").click({ timeout: 30_000 });
        await description.waitFor({ timeout: 10_000 });
        await saveIs(page, "disabled");
        await closesAtOnce(page, description);
      } finally {
        await context.close();
      }
    }, 90_000);

    test(`a repository's dialog asks only for a change still standing, at ${width}px`, async () => {
      const context = await contextAt(width, height);
      const page = await context.newPage();
      const dialog = page.getByRole("dialog");
      const label = dialog.getByRole("textbox", { name: wording("agents.label.display_name"), exact: true });
      const preamble = dialog.getByRole("textbox", { name: wording("agents.label.preamble"), exact: true });
      const documents = page.getByRole("tab", { name: wording("common.label.tab_documents"), exact: true });
      const open = async (): Promise<void> => {
        await page.locator("tr:has(#setting-repository-repo-a) [data-row-settings]").click({ timeout: 30_000 });
        await documents.click({ timeout: 10_000 });
        await preamble.waitFor({ timeout: 10_000 });
      };

      try {
        await visit(page, `/organization?company=platform&tab=repositories`);

        // A new repository's empty form, left as it opened.
        await page.locator("[data-tab-add]").click({ timeout: 30_000 });
        await documents.click({ timeout: 10_000 });
        await preamble.waitFor({ timeout: 10_000 });
        await closesAtOnce(page, dialog);

        await open();
        await closesAtOnce(page, dialog);
        await open();
        await closesAtOnce(page, dialog, "back");

        // Typed and taken back, or nothing but spaces: no change.
        await open();
        await dialog.getByRole("tab", { name: wording("common.label.tab_basic"), exact: true }).click();
        await label.click();
        await page.keyboard.type("abc");
        await saveIs(page, "enabled");
        for (let at = 0; at < 3; at += 1) await page.keyboard.press("Backspace");
        await saveIs(page, "disabled");
        await closesAtOnce(page, dialog);

        await open();
        await preamble.click();
        await page.keyboard.type("   ");
        await saveIs(page, "disabled");
        await closesAtOnce(page, dialog);

        // The node it runs on, at the machine the repository stands on: a node chosen and the machine chosen back is no
        // change. The select stands inside the screen, and its list is placed on the screen once it has measured its
        // field.
        await open();
        const node = dialog.locator("[data-repository-node]");
        await dialog.getByRole("tab", { name: wording("common.label.tab_nodes"), exact: true }).click();
        const here = wording("agents.label.this_machine");

        expect((await node.textContent())?.trim()).toBe(here);
        const field = await node.boundingBox();

        expect(field && field.x >= 0 && field.x + field.width <= width).toBe(true);
        await node.click();
        await page.waitForFunction(() => (document.querySelector("[role=listbox]")?.getBoundingClientRect().top ?? -1) >= 0, undefined, { timeout: 10_000 });
        const list = await page.getByRole("listbox").boundingBox();

        expect(list && list.x >= 0 && list.x + list.width <= width && list.y + list.height <= height).toBe(true);
        await page.getByRole("option", { name: /^Node A/ }).first().click();
        await page.getByRole("listbox").waitFor({ state: "detached", timeout: 10_000 });
        await saveIs(page, "enabled");
        await choose(page, node, here);
        await saveIs(page, "disabled");
        await closesAtOnce(page, dialog);

        await open();
        await dialog.getByRole("tab", { name: wording("common.label.tab_nodes"), exact: true }).click();
        await choose(page, node, /^Node B/);
        await asksThenDiscards(page, dialog.first());

        await open();
        await preamble.click();
        await page.keyboard.type("abc");
        await asksThenDiscards(page, dialog.first());
      } finally {
        await context.close();
      }
    }, 90_000);

    test(`a repository's dialog opened after a new repository's form closed before its read landed holds no change, at ${width}px`, async () => {
      const context = await contextAt(width, height);
      const page = await context.newPage();
      const preamble = page.getByRole("dialog").getByRole("textbox", { name: wording("agents.label.preamble"), exact: true });
      const documents = page.getByRole("tab", { name: wording("common.label.tab_documents"), exact: true });
      const changed = (body: unknown): unknown => (body as { name: string }[]).map((one) => (one.name === "repo-a" ? { ...one, label: LANDED } : one));

      try {
        await visit(page, `/organization?company=platform&tab=repositories`);
        await page.locator("#setting-repository-repo-a").waitFor({ timeout: 20_000 });
        await addClosedBeforeItsReadLands(page, "[data-tab-add]", /\/api\/repositories(\?.*)?$/, changed, preamble, LANDED, documents);

        await page.locator("tr:has(#setting-repository-repo-a) [data-row-settings]").click({ timeout: 30_000 });
        await documents.click({ timeout: 10_000 });
        await preamble.waitFor({ timeout: 10_000 });
        await saveIs(page, "disabled");
        await closesAtOnce(page, preamble);
      } finally {
        await context.close();
      }
    }, 90_000);

    test(`a repository's dialog reads its change against what it opened with when the repository lands late, at ${width}px`, async () => {
      const context = await contextAt(width, height);
      const page = await context.newPage();
      const preamble = page.getByRole("dialog").getByRole("textbox", { name: wording("agents.label.preamble"), exact: true });
      const documents = page.getByRole("tab", { name: wording("common.label.tab_documents"), exact: true });
      const late = (held: ReturnType<typeof heldAnswer>) => async (): Promise<void> => {
        held.armed.on = true;
        await page.locator("tr:has(#setting-repository-repo-a) [data-row-settings]").click({ timeout: 30_000 });
        await documents.click({ timeout: 10_000 });
        await preamble.waitFor({ timeout: 10_000 });
      };
      const changed = (body: unknown): unknown => (body as { name: string }[]).map((one) => (one.name === "repo-a" ? { ...one, preamble: LANDED } : one));

      try {
        await visit(page, `/organization?company=platform&tab=repositories`);
        await page.locator("#setting-repository-repo-a").waitFor({ timeout: 20_000 });

        // Written before the repository lands: what was written stays, read against the empty preamble it opened with.
        const first = heldAnswer(changed);

        await context.route(/\/api\/repositories(\?.*)?$/, first.handle);
        await late(first)();
        await preamble.click();
        await page.keyboard.type("abc");
        const landing = page.waitForResponse((answer) => /\/api\/repositories(\?.*)?$/.test(new URL(answer.url()).pathname));

        first.land();
        await landing;
        expect(await preamble.inputValue()).toBe("abc");
        await page.keyboard.press("Escape");
        await discard(page).waitFor({ timeout: 10_000 });
        await page.keyboard.press("Escape");
        await discard(page).waitFor({ state: "detached", timeout: 10_000 });
        await preamble.click();
        await page.keyboard.press("ControlOrMeta+End");
        for (let at = 0; at < 3; at += 1) await page.keyboard.press("Backspace");
        await saveIs(page, "disabled");
        await closesAtOnce(page, preamble);
        await context.unroute(/\/api\/repositories(\?.*)?$/, first.handle);

        // Pressed but left alone while the repository lands changed: the form takes what landed and holds no change.
        const second = heldAnswer(changed);

        await context.route(/\/api\/repositories(\?.*)?$/, second.handle);
        await late(second)();
        await preamble.click();
        second.land();
        await page.waitForFunction((text) => [...document.querySelectorAll("[role=dialog] textarea")].some((one) => (one as HTMLTextAreaElement).value === text), LANDED, { timeout: 10_000 });
        await saveIs(page, "disabled");
        await closesAtOnce(page, preamble);
      } finally {
        await context.close();
      }
    }, 90_000);
  }
});
