import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, Page } from "playwright-core";

// The organisation's structure on the organisation page (docs/web.md, 「System and organisation」): a unit added,
// renamed, moved and deleted from the tree's menus is saved, and the head below edits their own units only once allowed
// and is refused a unit where people stand. Every change is read back from the account service's answer. It drives the
// console tests/support/browser-console.ts stands up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ADMINISTRATOR = { name: "qa-admin", password: "fixture-password-3765" };
const HEAD = { name: "editor-head", password: "fixture-password-4622" };
const MEMBER = "editor-member";
const RUN = Date.now().toString(36);
const TEST_MS = 120_000;

interface Row {
  id: number;
  name: string;
  parent: number | null;
  open: boolean;
}

let browser: Browser | null = null;
let cookie = "";
let headCookie = "";
let edited = { company: 0, team: 0, other: 0 };
// A company of its own whose team the head heads, with a unit under the team where a person stands.
let headed = { company: 0, team: 0, inner: 0 };

async function administer<T>(path: string, method: string, body?: unknown): Promise<T> {
  const answer = await fetch(`${origin}${path}`, { method, headers: { cookie, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

  expect(answer.ok).toBe(true);

  return (await answer.json().catch(() => null)) as T;
}

async function structure(company: number): Promise<Row[]> {
  return await administer<Row[]>(`/api/organization/companies/${company}/unit-tree`, "GET");
}

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ADMINISTRATOR) });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;

  const unit = async (name: string, parent: number | null): Promise<number> => (await administer<{ id: number }>("/api/organization/units", "POST", { name: `${name}-${RUN}`, parent })).id;
  const company = await unit("editor", null);

  edited = { company, team: await unit("editor-team", company), other: await unit("editor-other", company) };

  const headCompany = await unit("headed", null);
  const headTeam = await unit("headed-team", headCompany);

  headed = { company: headCompany, team: headTeam, inner: await unit("headed-inner", headTeam) };

  const headLogin = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(HEAD) });

  expect(headLogin.ok).toBe(true);
  headCookie = headLogin.headers.get("set-cookie")!.split(";")[0]!;

  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

async function signedIn(as = cookie): Promise<Page> {
  const context = await browser!.newContext({ viewport: { width: 1280, height: 900 }, locale: "ko-KR" });
  const [name, value] = as.split("=");

  await context.addCookies([{ name: name!, value: value!, url: origin! }]);

  return context.newPage();
}

// A page of the console opened, once the browser has taken it over, so a press lands on a control that answers.
async function visit(page: Page, path: string): Promise<void> {
  await page.goto(`${origin}${path}`, { waitUntil: "load" });
  await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false, null, { timeout: 30_000 });
}

// The menu of a unit's row opened, and one of its items chosen.
async function fromMenu(page: Page, unit: number, item: string): Promise<void> {
  await page.locator(`[data-unit-tree-row="${unit}"] [data-unit-tree-actions]`).click();
  await page.getByRole("menuitem", { name: item }).click();
}

// A name written into the dialog the menu opened, and saved.
async function named(page: Page, name: string): Promise<void> {
  const dialog = page.getByRole("dialog").last();
  const field = dialog.locator("[data-unit-tree-name]");

  await field.fill(name);
  await dialog.getByRole("button", { name: wording("common.action.save") }).click();
  await dialog.waitFor({ state: "detached", timeout: 10_000 });
}

describe.skipIf(!origin || !touchReady())("the organisation's structure", () => {
  test("adds, renames, moves and deletes a unit from its menu and lets the head below edit", async () => {
    const { company, team, other } = edited;
    const page = await signedIn();

    await visit(page, `/organization?company=${company}&tab=unit-tree`);
    await page.locator(`[data-unit-tree-row="${other}"]`).waitFor({ timeout: 20_000 });

    // A unit added under the team.
    const first = `editor-new-${RUN}`;

    await fromMenu(page, team, wording("organization.action.add_child"));
    await named(page, first);
    await page.locator("[data-unit-tree-row]", { hasText: first }).waitFor({ timeout: 10_000 });

    const added = (await structure(company)).find((row) => row.name === first)!;

    expect(added.parent).toBe(team);

    // Renamed.
    const second = `editor-renamed-${RUN}`;

    await fromMenu(page, added.id, wording("organization.action.rename"));
    await named(page, second);
    await page.locator(`[data-unit-tree-row="${added.id}"]`, { hasText: second }).waitFor({ timeout: 10_000 });
    expect((await structure(company)).find((row) => row.id === added.id)?.name).toBe(second);

    // Moved under the other unit.
    await fromMenu(page, added.id, wording("organization.action.move_unit"));

    const dialog = page.getByRole("dialog").last();

    await dialog.locator("[data-unit-tree-parent]").click();
    await page.getByRole("option", { name: `editor-other-${RUN}` }).click();
    const moved = page.waitForResponse((answer) => answer.url().endsWith(`/api/organization/units/${added.id}`) && answer.request().method() === "PATCH");

    await dialog.getByRole("button", { name: wording("organization.action.move_unit"), exact: true }).click();
    expect((await moved).ok()).toBe(true);
    await dialog.waitFor({ state: "detached", timeout: 10_000 });
    expect((await structure(company)).find((row) => row.id === added.id)?.parent).toBe(other);

    // The head below allowed to edit under the team.
    const opened = page.waitForResponse((answer) => answer.url().endsWith(`/api/organization/units/${team}/tree-edit`) && answer.request().method() === "PUT");

    await page.locator(`[data-unit-tree-row="${team}"] [data-unit-tree-open]`).click();
    expect((await opened).ok()).toBe(true);
    expect((await structure(company)).find((row) => row.id === team)?.open).toBe(true);

    // Deleted for good, once its name is typed.
    await fromMenu(page, added.id, wording("removal.action.delete"));

    const removal = page.getByRole("dialog").last();

    await removal.locator("[data-removal-confirm] input, input[data-removal-confirm]").first().fill(second);
    await removal.locator("[data-removal-run]").click();
    await page.locator(`[data-unit-tree-row="${added.id}"]`).waitFor({ state: "detached", timeout: 20_000 });
    expect((await structure(company)).some((row) => row.id === added.id)).toBe(false);
    await page.close();
  }, TEST_MS);

  test("lets a team's head edit under the team only once the head above allowed it", async () => {
    const { company, team, inner } = headed;
    const users = await administer<{ user: string; name: string }[]>("/api/users", "GET");
    const user = (name: string) => encodeURIComponent(users.find((one) => one.name === name)!.user);

    await administer(`/api/organization/users/${user(HEAD.name)}/unit`, "PUT", { unit: team });
    await administer(`/api/organization/units/${team}/heads/${user(HEAD.name)}`, "PUT");
    await administer(`/api/organization/users/${user(MEMBER)}/unit`, "PUT", { unit: inner });

    const page = await signedIn(headCookie);
    const address = `/organization?company=${company}&unit=${team}&tab=unit-tree`;

    // Not yet allowed: the team and the unit under it carry no menu.
    await visit(page, address);
    await page.locator(`[data-unit-tree-row="${inner}"]`).waitFor({ timeout: 20_000 });
    expect(await page.locator("[data-unit-tree-actions]").count()).toBe(0);

    // Allowed by the administrator above: the team says so by its mark, and its menu adds a unit under it.
    const allowed = await fetch(`${origin}/api/organization/units/${team}/tree-edit`, { method: "PUT", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify({ open: true }) });

    expect(allowed.ok).toBe(true);
    await visit(page, address);
    await page.locator(`[data-unit-tree-row="${team}"] [data-unit-tree-open-mark]`).waitFor({ timeout: 20_000 });

    const added = `headed-new-${RUN}`;

    await fromMenu(page, team, wording("organization.action.add_child"));
    await named(page, added);
    await page.locator("[data-unit-tree-row]", { hasText: added }).waitFor({ timeout: 10_000 });
    expect((await structure(company)).find((row) => row.name === added)?.parent).toBe(team);

    // A unit where a person stands is the administrator's to delete: the head is told so and offered no choice.
    await fromMenu(page, inner, wording("removal.action.delete"));

    const removal = page.getByRole("dialog").last();

    await removal.locator("[data-removal-refused]").waitFor({ timeout: 20_000 });
    expect(await removal.locator("[data-removal-refused]").innerText()).toBe(wording("removal.error.unit_holds_people_head"));
    expect(await removal.locator("[data-removal-with-people], [data-removal-run]").count()).toBe(0);
    await page.keyboard.press("Escape");
    await removal.waitFor({ state: "detached", timeout: 10_000 });
    expect((await structure(company)).some((row) => row.id === inner)).toBe(true);

    // The unit the head added, where nobody stands, the head deletes for good.
    const own = (await structure(company)).find((row) => row.name === added)!;

    await fromMenu(page, own.id, wording("removal.action.delete"));

    const deletion = page.getByRole("dialog").last();

    await deletion.locator("[data-removal-confirm] input, input[data-removal-confirm]").first().fill(added);
    await deletion.locator("[data-removal-run]").click();
    await page.locator(`[data-unit-tree-row="${own.id}"]`).waitFor({ state: "detached", timeout: 20_000 });
    expect((await structure(company)).some((row) => row.id === own.id)).toBe(false);
    await page.close();
  }, TEST_MS);
});
