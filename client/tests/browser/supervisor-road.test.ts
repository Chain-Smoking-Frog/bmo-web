import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, BrowserContext, Locator, Page } from "playwright-core";

// A supervisor's road in use (docs/web.md, 「Agent management screen」 and 「Agent screen」): the reader's own agents
// table stands it on one line, its settings hold the road list and no road field of their own, the new road's field
// takes an advisor, and a supervisor's screen marks a road that cannot take a send now. A road on an outside engine
// warns where the supervisor runs as the owner's own user, and nowhere else. No call the screen makes names a route of
// the console's that reads a stand-in. It drives the console tests/support/browser-console.ts stands up; the suite
// stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "supervisor-road", password: "fixture-password-2921" };
// The owner's account, the fixture's first (tests/support/browser-console.ts): a supervisor it adds is filed under it.
const OWNER = { name: "agent-topbar", password: "fixture-password-1558" };
const CLAUDE = wording("agents.label.provider_claude_code");
const DEEPSEEK = wording("agents.label.provider_deepseek");

let browser: Browser | null = null;
let cookie = "";
let ownerCookie = "";

// What `read` answers once it holds, read again until it does or the time is up.
// A supervisor's road as its row's cell in the reader's own agents shows it.
function roadCell(page: Page, label: string): Locator {
  return page.locator("[data-own-agents-table] tbody tr", { hasText: label }).locator("[data-own-supervisor-road]");
}

async function until<T>(read: () => Promise<T>, holds: (value: T) => boolean, ms = 10_000): Promise<T> {
  const end = Date.now() + ms;
  let value = await read();

  while (!holds(value) && Date.now() < end) {
    await new Promise((done) => setTimeout(done, 50));
    value = await read();
  }

  return value;
}

// A supervisor's settings opened from its row's settings button, and the new road's field in them.
async function openNewRoad(page: Page, label: string): Promise<Locator> {
  await page.getByRole("button", { name: wording("agents.aria.settings_of", { name: label }), exact: true }).click();

  const field = page.getByRole("dialog").locator("[data-agent-road-new]");

  await field.waitFor({ timeout: 15_000 });

  return field;
}

// Whether the screen made a call on the console's route ending in `route`, by that method.
const called = (asked: readonly string[], method: string, route: string): boolean => asked.some((one) => one.startsWith(`${method} `) && one.endsWith(route));

// Wide enough that the own agents' table keeps its road column beside the console's side panels.
async function signedIn(as = cookie): Promise<{ context: BrowserContext; asked: string[] }> {
  const context = await browser!.newContext({ viewport: { width: 1920, height: 1080 }, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = as.indexOf("=");
  const asked: string[] = [];

  await context.addCookies([{ name: as.slice(0, at), value: as.slice(at + 1), url: origin! }]);
  context.on("request", (request) => {
    const path = new URL(request.url()).pathname;

    if (path.includes("/api/")) asked.push(`${request.method()} ${path}`);
  });

  return { context, asked };
}

// The session cookie of a login.
async function signIn(account: { name: string; password: string }): Promise<string> {
  const login = await fetch(`${origin}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(account)
  });

  expect(login.ok).toBe(true);

  return login.headers.get("set-cookie")!.split(";")[0]!;
}

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  cookie = await signIn(ACCOUNT);
  ownerCookie = await signIn(OWNER);
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

describe.skipIf(!origin || !touchReady())("a supervisor's road", () => {
  test("stands in the own agents' table on one line, and in its form as the marked road of the list alone", async () => {
    const { context, asked } = await signedIn();

    try {
      const page = await context.newPage();
      const cellA = roadCell(page, "Agent A");
      const cellC = roadCell(page, "Agent C");

      await page.goto(`${origin}/organization?company=me&tab=agents`, { waitUntil: "load" });
      await cellA.waitFor({ timeout: 15_000 });
      expect((await cellA.innerText()).trim()).toBe(`${CLAUDE} · claude-opus-5-5 · high`);
      expect((await cellC.innerText()).trim()).toBe(`${DEEPSEEK} · deepseek-v4-pro`);
      // The cell shows the road and is not pressed; the row's settings change it.
      expect(await cellA.locator("xpath=ancestor-or-self::button").count()).toBe(0);

      const field = await openNewRoad(page, "Agent A");
      const form = page.getByRole("dialog");
      const provider = { name: wording("agents.label.agent_provider"), exact: true } as const;

      expect(await form.locator("[data-agent-road='0'] [data-agent-road-use-now][role='switch'], [data-agent-road='0'] [data-agent-road-use-now] [role='switch']").first().getAttribute("aria-checked")).toBe("true");
      expect(await form.getByRole("button", provider).count()).toBe(1);
      expect(await field.getByRole("button", provider).count()).toBe(1);
      expect(asked.filter((one) => one.includes("stand-in"))).toEqual([]);
    } finally {
      await context.close();
    }
  }, 60_000);

  test("names an advisor on the new road where its provider takes one, sends it with the add, and fits a phone", async () => {
    const { context } = await signedIn();
    const bodies: unknown[] = [];

    await context.route(/\/api\/supervisors\/agent-a\/roads$/, async (route) => {
      bodies.push(route.request().postDataJSON());
      await route.fulfill({ json: { roads: [], roadInUse: 0 } });
    });

    try {
      const page = await context.newPage();

      // Galaxy S25 in portrait.
      await page.setViewportSize({ width: 412, height: 915 });
      await page.goto(`${origin}/organization?company=me&tab=agents`, { waitUntil: "load" });

      const field = await openNewRoad(page, "Agent A");
      const form = page.getByRole("dialog");
      const provider = field.getByRole("button", { name: wording("agents.label.agent_provider"), exact: true });
      const advisor = field.getByRole("button", { name: wording("agents.label.advisor"), exact: true });

      await provider.click();
      await page.getByRole("option", { name: CLAUDE }).click();

      // It stands at none, marked as the default, and its box stays inside the dialog at a phone's width.
      await advisor.waitFor({ timeout: 10_000 });
      expect((await advisor.innerText()).trim()).toContain(wording("agents.label.switch_off"));

      const box = (await advisor.boundingBox())!;
      const frame = (await form.boundingBox())!;

      expect(box.x >= frame.x && box.x + box.width <= frame.x + frame.width).toBe(true);

      await advisor.click();
      await page.getByRole("option", { name: "opus", exact: true }).click();
      await page.getByRole("listbox").waitFor({ state: "detached", timeout: 10_000 });
      expect(await form.getByText(wording("agents.label.advisor_tokens")).count()).toBe(1);
      await form.locator("[data-agent-road-add]").click();
      expect(await until(async () => bodies.length, (count) => count === 1)).toBe(1);
      expect(bodies[0]).toMatchObject({ provider: "claude-code", advisor: "opus" });

      // On a provider that takes none, the field gives way to the line under the provider naming the one that does.
      await provider.click();
      await page.getByRole("option", { name: DEEPSEEK }).click();
      await advisor.waitFor({ state: "detached", timeout: 10_000 });
      expect(await field.locator("[data-road-provider]").innerText()).toContain(wording("agents.message.advisor_only_on", { providers: "Claude Code" }));
    } finally {
      await context.close();
    }
  }, 90_000);

  test("changes a standing road's model and effort in its row, sending what moved alone, on a phone", async () => {
    const { context } = await signedIn();
    const changes: { url: string; body: Record<string, unknown> }[] = [];
    let road: Record<string, unknown> = {};

    // The stand-in's models take no effort, so they are served with the levels a catalogue names.
    await context.route(/\/api\/provider-models\/claude-code$/, async (route) => {
      try {
        const answer = (await (await route.fetch()).json()) as { models: Record<string, unknown>[] };

        await route.fulfill({ json: { ...answer, models: answer.models.map((one) => ({ ...one, efforts: ["low", "medium", "high"] })) } });
      } catch {
        await route.abort().catch(() => undefined);
      }
    });
    // The road stands with an advisor, and every later read of the supervisor answers it as it was changed.
    await context.route(/\/api\/supervisors\/agent-a$/, async (route) => {
      if (route.request().method() !== "GET") return await route.fallback();

      try {
        const answer = (await (await route.fetch()).json()) as { roads: Record<string, unknown>[] };

        if (changes.length === 0) road = { ...answer.roads[0], advisor: "opus" };
        await route.fulfill({ json: { ...answer, roads: [road] } });
      } catch {
        await route.abort().catch(() => undefined);
      }
    });
    await context.route(/\/api\/supervisors\/agent-a\/roads\/0$/, async (route) => {
      const body = route.request().postDataJSON() as Record<string, unknown>;

      changes.push({ url: `${route.request().method()} ${new URL(route.request().url()).pathname}`, body });
      road = { ...road, ...body };
      await route.fulfill({ json: { roads: [road], roadInUse: 0 } });
    });

    try {
      const page = await context.newPage();

      await page.setViewportSize({ width: 412, height: 915 });
      await page.goto(`${origin}/organization?company=me&tab=agents`, { waitUntil: "load" });
      await openNewRoad(page, "Agent A");

      const form = page.getByRole("dialog");
      const row = form.locator("[data-agent-road='0']");
      const editor = row.locator("[data-agent-road-editor]");

      await row.locator("[data-agent-road-edit]").click();
      await editor.waitFor({ timeout: 10_000 });
      expect(await editor.getByRole("button", { name: wording("agents.label.agent_provider"), exact: true }).isDisabled()).toBe(true);
      expect(await row.locator("[data-agent-road-remove]").isDisabled()).toBe(true);
      expect(await form.locator("[data-agent-road-add]").isDisabled()).toBe(true);

      const frame = (await form.boundingBox())!;
      const box = (await editor.boundingBox())!;

      expect(box.x >= frame.x && box.x + box.width <= frame.x + frame.width).toBe(true);

      const model = editor.getByRole("button", { name: wording("common.label.model"), exact: true });
      const before = (await model.innerText()).trim();

      await model.click();

      const other = page.getByRole("option").filter({ hasNotText: before }).first();
      const picked = (await other.innerText()).trim().split("\n")[0]!;

      await other.click();
      await page.getByRole("listbox").waitFor({ state: "detached", timeout: 10_000 });
      await editor.getByRole("button", { name: wording("agents.label.effort"), exact: true }).click();
      await page.getByRole("option", { name: "low", exact: true }).click();
      await page.getByRole("listbox").waitFor({ state: "detached", timeout: 10_000 });

      // Closing over the open change asks first, and staying keeps the row as written.
      const question = page.getByText(wording("common.title.discard_changes"));

      await page.keyboard.press("Escape");
      await question.waitFor({ timeout: 10_000 });
      await page.keyboard.press("Escape");
      await question.waitFor({ state: "detached", timeout: 10_000 });
      expect((await model.innerText()).trim().split("\n")[0]).toBe(picked);
      await editor.locator("[data-agent-road-save]").click();
      await editor.waitFor({ state: "detached", timeout: 10_000 });
      expect(changes.length).toBe(1);
      expect(changes[0]!.url).toMatch(/^PATCH .*\/api\/supervisors\/agent-a\/roads\/0$/);
      expect(changes[0]!.body.model).toBe(picked);
      expect(changes[0]!.body.effort).toBe("low");
      expect("provider" in changes[0]!.body || "account" in changes[0]!.body).toBe(false);
      expect(changes[0]!.body.advisor).toBeNull();
      expect(await row.locator("[data-agent-road-words]").innerText()).toContain(picked);
    } finally {
      await context.close();
    }
  }, 90_000);

  test("is marked on a supervisor's screen while it cannot take a send now, and not while it can", async () => {
    const { context, asked } = await signedIn();

    try {
      const page = await context.newPage();

      await page.goto(`${origin}/agents/agent-c`, { waitUntil: "load" });
      await page.locator("[data-road-closed]").waitFor({ timeout: 15_000 });
      expect((await page.locator("[data-road-closed]").innerText()).trim()).toBe(wording("agents.status.road_closed"));
      // Why it cannot is the agency's sentence, read in the shared tooltip.
      await page.locator("[data-road-closed]").hover();
      await page.locator("[data-reka-popper-content-wrapper]").filter({ hasText: "The provider's quota is spent." }).first().waitFor({ timeout: 5_000 });

      await page.goto(`${origin}/agents/agent-a`, { waitUntil: "load" });
      expect(await until(async () => called(asked, "GET", "/api/supervisors/agent-a/road"), (seen) => seen, 15_000)).toBe(true);
      expect(await page.locator("[data-road-closed]").count()).toBe(0);
      expect(asked.filter((one) => one.includes("stand-in"))).toEqual([]);
    } finally {
      await context.close();
    }
  }, 60_000);

  test("warns on an outside engine for a supervisor that runs as the owner's own user, and not for another", async () => {
    const warned = wording("agents.message.road_outside_owner", { provider: DEEPSEEK });
    const { context } = await signedIn();

    // Each supervisor as the console answers one the agency files under no account.
    await context.route(/\/api\/supervisors(\/agent-[ac])?$/, async (route) => {
      if (route.request().method() !== "GET") return await route.fallback();

      const asOwner = (one: Record<string, unknown>) => ({ ...one, runsAsOwner: true });

      try {
        const answer = (await (await route.fetch()).json()) as Record<string, unknown> | Record<string, unknown>[];

        await route.fulfill({ json: Array.isArray(answer) ? answer.map(asOwner) : asOwner(answer) });
      } catch {
        await route.abort().catch(() => undefined);
      }
    });

    try {
      const page = await context.newPage();
      const warning = page.getByRole("dialog").getByRole("note").filter({ hasText: warned.split("\n")[0]! });

      await page.goto(`${origin}/organization?company=me&tab=agents`, { waitUntil: "load" });

      // Agent C holds a road on DeepSeek, which declares its engine not the owner's own.
      await roadCell(page, "Agent C").waitFor({ timeout: 15_000 });
      await openNewRoad(page, "Agent C");
      await warning.waitFor({ timeout: 10_000 });
      expect((await warning.innerText()).trim()).toBe(warned);
      // The accessibility tree names it a note, holding the warning's words.
      const snapshot = await page.getByRole("dialog").ariaSnapshot();

      expect(snapshot).toContain("- note");
      expect(snapshot).toContain(warned.split("\n")[0]!);
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({ state: "hidden", timeout: 10_000 });

      // Agent A holds one on Claude Code, the owner's own; the warning follows the new road's provider as it is picked.
      const field = await openNewRoad(page, "Agent A");
      const provider = field.getByRole("button", { name: wording("agents.label.agent_provider"), exact: true });

      await provider.waitFor({ timeout: 10_000 });
      expect(await warning.count()).toBe(0);
      await provider.click();
      await page.getByRole("option", { name: DEEPSEEK }).click();
      await warning.waitFor({ timeout: 10_000 });
      await provider.click();
      await page.getByRole("option", { name: CLAUDE }).click();
      await warning.waitFor({ state: "detached", timeout: 10_000 });
    } finally {
      await context.close();
    }

    // A supervisor filed under an account works on its own node: the same road carries no warning.
    const { context: filed } = await signedIn();

    try {
      const page = await filed.newPage();

      await page.goto(`${origin}/organization?company=me&tab=agents`, { waitUntil: "load" });

      const field = await openNewRoad(page, "Agent C");

      await field.getByRole("button", { name: wording("agents.label.agent_provider"), exact: true }).click();
      await page.getByRole("option", { name: DEEPSEEK }).click();
      await field.getByRole("button", { name: wording("common.label.model"), exact: true }).waitFor({ timeout: 10_000 });
      expect(await page.getByRole("dialog").getByRole("note").count()).toBe(0);
    } finally {
      await filed.close();
    }
  }, 90_000);

  test("warns in the add dialog for the owner's login alone, whose new supervisor runs as the owner's user", async () => {
    // What the add dialog shows once DeepSeek is picked, for a login: whether the warning stands.
    const warnsFor = async (as: string): Promise<boolean> => {
      const { context } = await signedIn(as);

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/organization?company=me&tab=agents`, { waitUntil: "load" });
        await page.getByRole("button", { name: wording("agents.title.supervisor_add"), exact: true }).click();

        const form = page.getByRole("dialog");
        const provider = form.getByRole("button", { name: wording("agents.label.agent_provider"), exact: true });

        // The dialog opens on the default answerer's road, Claude Code, which never warns.
        await provider.waitFor({ timeout: 15_000 });
        expect(await until(async () => (await provider.innerText()).trim(), (text) => text === CLAUDE)).toBe(CLAUDE);
        expect(await form.getByRole("note").count()).toBe(0);
        await provider.click();
        await page.getByRole("option", { name: DEEPSEEK }).click();

        const model = form.getByRole("button", { name: wording("common.label.model"), exact: true });

        await until(async () => (await model.innerText()).trim(), (text) => text.includes("deepseek-v4-pro"));

        return (await form.getByRole("note").count()) === 1;
      } finally {
        await context.close();
      }
    };

    expect(await warnsFor(ownerCookie)).toBe(true);
    // Another administrator's supervisor is filed under their own account, which works on its own node.
    expect(await warnsFor(cookie)).toBe(false);
  }, 90_000);
});
