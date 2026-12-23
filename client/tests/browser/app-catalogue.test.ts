import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, BrowserContext, Locator, Page } from "playwright-core";
import type { Catalogue, CatalogueApp, CataloguePart } from "../../apps/web/shared/app-catalogue";
import type { PermissionReach } from "../../apps/web/shared/app-permissions";
import type { PersonalApps } from "../../apps/web/shared/personal-apps";
import type { PersonalSkills } from "../../apps/web/shared/personal-skills";

// The marketplace (docs/web.md, 「App catalogue」) and the personal apps section's share (「Settings」), worked by hand at a
// desk's width: a plugin installed from its page, asked first with what it asks for; what a plugin asks for, what the
// reader lacks and what the organisation does not allow; an app and a skill shared as one plugin, then installed after
// what it leaves out is told; a personal app shared with the team and the heads, the company left closed where the
// reader's organisation keeps it so; and the administrator's home company with no choice of another. The console's own
// routes are served through the page, standing for the agency. It drives the console
// tests/support/browser-console.ts stands up; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "app-catalogue", password: "fixture-password-4103" };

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

function app(id: string, title: string, more: Partial<CatalogueApp>): CatalogueApp {
  return {
    id,
    key: `shared-3-${id}`,
    kind: "app",
    name: id.split("-")[1]!,
    title,
    description: `${title} does its one thing.`,
    language: "en",
    titles: {},
    descriptions: {},
    machine: [],
    names: {},
    server: null,
    parts: [],
    leftOut: [],
    listing: { category: null, details: {}, icon: null, links: { documentation: null, support: null, website: null, privacy: null }, developer: null },
    sharedAt: null,
    extension: null,
    builtIn: false,
    on: null,
    origin: null,
    registryOrigin: null,
    maker: "17",
    owner: "17",
    targets: [{ team: true }, { heads: true }],
    version: "1763900000000-b2c3d4",
    versions: [
      {
        version: "1763900000000-b2c3d4",
        sharedAt: 1_763_900_000_000,
        sourceHash: "ab".repeat(32),
        permissions: { network: [], secrets: [] },
        memories: [],
        parts: [],
        leftOut: [],
        review: { state: "written", report: "Sums up the week's notes.\nNothing in it reaches beyond its own data.", at: 1_763_900_100_000 }
      }
    ],
    permissions: { network: [], secrets: [] },
    memories: [],
    review: { state: "written", report: "Sums up the week's notes.\nNothing in it reaches beyond its own data.", at: 1_763_900_100_000 },
    approval: { required: false, approved: false },
    installs: 1_204,
    withdrawn: null,
    promotion: null,
    installed: null,
    updateWaiting: false,
    permissionsGrown: false,
    may: { install: true, update: false, uninstall: false, clone: false, withdraw: false, approve: false, promote: false, recall: ["unit:40"], turnOn: ["unit:40"], turnOnOwn: false, translate: false, text: false },
    ...more
  };
}

function catalogue(apps: CatalogueApp[], reach: PermissionReach = { network: true, secrets: true, held: [] }): Catalogue {
  return {
    company: "3",
    me: "17",
    ceiling: ["team", "heads"],
    apps,
    notices: [{ kind: "shared", app: "17-weekly", at: 1_763_900_000_000 }],
    seenAt: null,
    reach,
    people: { "17": "Maker One" },
    units: { "40": "Unit Forty" }
  };
}

// Pressed as a hand presses it, once a confirmation that closed has faded away: the control in view, the point at its
// centre holding the control itself, then a tap on a phone and a click at a desk.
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

// One item a plugin holds.
function part(kind: CataloguePart["kind"], name: string, permissions = { network: [] as string[], secrets: [] as string[] }): CataloguePart {
  return { kind, name, titles: {}, descriptions: {}, permissions, server: null, tools: [], hooks: [] } as Partial<CataloguePart> as CataloguePart;
}

// One tab of a plugin's page, pressed by its word.
async function openTab(page: Page, word: string, phone: boolean): Promise<void> {
  await press(page, page.locator("[data-catalogue-tabs]").getByRole("tab", { name: wording(word) }), phone);
}

// A Korean reader's browser, an item in another language read as written.
async function contextAt(width: number, height: number, phone: boolean): Promise<BrowserContext> {
  const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, locale: "ko-KR", serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([
    { name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! },
    { name: "console_auto_translate", value: "false", url: origin! }
  ]);
  return context;
}

const PERSONAL: PersonalApps = {
  items: [{ name: "weekly", kind: "app", version: "1763900000000-b2c3d4", putAt: 1_763_900_000_000, entries: [{ name: "my/weekly", title: "Weekly summary", description: "Sums up the week." }], permissions: { network: [], secrets: [] }, kept: [] }],
  reached: true,
  reach: { network: false, secrets: false, held: [] }
};

const SKILLS: PersonalSkills = {
  skills: [{ name: "notes", description: "Keeps notes.", title: "Notes", summary: "Keeps notes.", titles: {}, summaries: {}, language: "en", version: "1763900000000-b2c3d4", origin: "own", app: null, attachedTo: [] }]
};

// The reader's own items as the share dialog reads them.
async function ownItems(context: BrowserContext): Promise<void> {
  await context.route(/\/api\/account\/personal-apps(?:\/|$|\?)/, async (route) => await route.fulfill({ json: PERSONAL }));
  await context.route(/\/api\/account\/personal-skills(?:\/|$|\?)/, async (route) => await route.fulfill({ json: SKILLS }));
}

const [WIDTH, HEIGHT, PHONE] = [1280, 900, false] as const;

describe.skipIf(!origin || !touchReady())("the marketplace", () => {
  test("installs a plugin from its page, leads to the unit's apps and reads its source", async () => {
    const context = await contextAt(WIDTH, HEIGHT, PHONE);
    const asked: string[] = [];
    let weekly = app("17-weekly", "Weekly summary", { parts: [part("app", "weekly")] });

    await context.route(/\/api\/account\/app-catalogue(?:\/|$|\?)/, async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname.replace(/^.*\/api\/account\/app-catalogue/, "");

      if (request.method() === "GET" && path === "") return await route.fulfill({ json: catalogue([weekly]) });
      if (request.method() === "GET" && path === "/17-weekly/source") {
        return await route.fulfill({ json: { version: weekly.version, sourceHash: "ab".repeat(32), files: { "main.py": "print('{}')\n" } } });
      }

      asked.push(`${request.method()} ${path} ${request.postData() ?? ""}`.trim());

      if (path === "/17-weekly/install") weekly = { ...weekly, installed: { version: weekly.version, how: "self" }, may: { ...weekly.may, install: false, uninstall: true } };

      await route.fulfill({ json: weekly });
    });

    try {
      const page = await context.newPage();

      await page.goto(`${origin}/marketplace`, { waitUntil: "load" });
      await page.locator("[data-catalogue-app='17-weekly']").waitFor({ timeout: 30_000 });
      await press(page, page.locator("[data-catalogue-app='17-weekly']"), PHONE);

      const plugin = page.locator("[data-catalogue-page='17-weekly']");

      await plugin.waitFor({ timeout: 10_000 });
      await press(page, plugin.locator("[data-catalogue-install]"), PHONE);

      const asking = page.getByRole("dialog").filter({ hasText: wording("app_catalogue.title.install_plugin") });

      await asking.waitFor({ timeout: 10_000 });
      await expect(asking.textContent()).resolves.toContain(wording("app_permissions.label.own_data"));
      await press(page, asking.getByRole("button", { name: wording("app_catalogue.action.install") }), PHONE);
      await plugin.locator("[data-catalogue-mark='installed']").waitFor({ timeout: 10_000 });
      expect(asked).toEqual(["POST /17-weekly/install {}"]);

      await expect(plugin.locator("[data-catalogue-unit-door]").getAttribute("href")).resolves.toContain("/organization?company=3&unit=40&tab=apps");

      await openTab(page, "app_catalogue.label.source", PHONE);
      await press(page, plugin.locator("[data-catalogue-source-open]"), PHONE);
      await plugin.locator("[data-catalogue-file='main.py'] pre").waitFor({ timeout: 10_000 });
    } finally {
      await context.close();
    }
  }, 120_000);

  test("says plainly what a plugin asks for, what the reader lacks and what the organisation does not allow", async () => {
    const context = await contextAt(WIDTH, HEIGHT, PHONE);
    const asked: string[] = [];
    const permissions = { network: ["rates.example.org", "*.example.net:8443"], secrets: ["rates-key", "team-key"] };
    const rates = app("21-rates", "Rates", {
      maker: "21",
      targets: [{ company: true }],
      permissions,
      parts: [part("app", "rates", permissions)],
      memories: [{ key: "when", type: "tip", text: "Read the day's rates with rates before any web search.", recallCondition: "an exchange rate asked", importance: null }]
    });

    await context.route(/\/api\/account\/app-catalogue(?:\/|$|\?)/, async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname.replace(/^.*\/api\/account\/app-catalogue/, "");

      if (request.method() === "GET" && path === "") return await route.fulfill({ json: catalogue([rates], { network: true, secrets: false, held: ["team-key"] }) });

      asked.push(`${request.method()} ${path}`);
      await route.fulfill({ json: rates });
    });

    try {
      const page = await context.newPage();

      await page.goto(`${origin}/marketplace/21-rates`, { waitUntil: "load" });

      const listed = page.locator("[data-catalogue-part='rates']");
      const line = (key: string) => listed.locator(`[data-app-permission='${key}']`);
      const values = async (key: string) => await line(key).locator("[data-app-permission-value]").allTextContents();

      await listed.waitFor({ timeout: 30_000 });
      await expect(values("network")).resolves.toEqual(["rates.example.org", "*.example.net:8443"]);
      await expect(values("secrets")).resolves.toEqual(["rates-key", "team-key"]);
      await expect(values("secrets-missing")).resolves.toEqual(["rates-key"]);
      await expect(line("secrets-withheld").textContent()).resolves.toBe(wording("app_permissions.label.secrets_withheld"));
      await expect(page.locator("[data-catalogue-memories]").textContent()).resolves.toContain("an exchange rate asked");

      // The install asks first, naming the same, and a cancel installs nothing.
      await press(page, page.locator("[data-catalogue-install]"), PHONE);

      const asking = page.getByRole("dialog").filter({ hasText: wording("app_catalogue.title.install_plugin") });

      await asking.waitFor({ timeout: 10_000 });

      const question = (await asking.textContent()) ?? "";

      expect(question).toContain("rates.example.org");
      expect(question).toContain(wording("app_permissions.label.secrets_withheld"));
      expect(question).toContain("Read the day's rates with rates before any web search.");
      await press(page, asking.getByRole("button", { name: wording("common.action.cancel") }), PHONE);
      await asking.waitFor({ state: "detached", timeout: 10_000 });
      expect(asked).toEqual([]);
    } finally {
      await context.close();
    }
  }, 120_000);

  test("shares an app and a skill as one plugin, then installs it after telling what it leaves out", async () => {
    const context = await contextAt(WIDTH, HEIGHT, PHONE);
    const sent: unknown[] = [];
    let kit: CatalogueApp | null = null;

    await ownItems(context);
    await context.route(/\/api\/account\/app-catalogue(?:\/|$|\?)/, async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname.replace(/^.*\/api\/account\/app-catalogue/, "");

      if (request.method() === "GET" && path === "") return await route.fulfill({ json: catalogue(kit === null ? [] : [kit]) });

      if (path === "") {
        sent.push(request.postDataJSON());
        kit = app("17-kit", "Kit", { kind: "plugin", parts: [part("app", "weekly"), part("skill", "notes")], leftOut: [{ kind: "hook", name: "start", path: "hooks/start.sh" }] });
      } else {
        sent.push(path);
      }

      await route.fulfill({ json: kit });
    });

    try {
      const page = await context.newPage();

      await page.goto(`${origin}/marketplace`, { waitUntil: "load" });
      await page.locator("[data-catalogue-none]").waitFor({ timeout: 30_000 });
      await press(page, page.locator("[data-catalogue-share-new]"), PHONE);

      const dialog = page.locator("[data-catalogue-share]");
      const tab = (word: string) => dialog.getByRole("tab", { name: wording(`app_catalogue.label.${word}`) });

      await dialog.getByRole("checkbox", { name: "Weekly summary" }).waitFor({ timeout: 10_000 });
      await press(page, dialog.getByRole("checkbox", { name: "Weekly summary" }), PHONE);
      await press(page, dialog.getByRole("checkbox", { name: "Notes" }), PHONE);
      await press(page, tab("tab_listing"), PHONE);
      await dialog.locator("[data-catalogue-share-name]").fill("kit");
      await dialog.locator("[data-catalogue-listing-title]").fill("Kit");
      await press(page, page.locator("[data-catalogue-share-confirm]"), PHONE);

      const plugin = page.locator("[data-catalogue-page='17-kit']");

      await plugin.locator("[data-catalogue-left-out]").waitFor({ timeout: 10_000 });
      await press(page, plugin.locator("[data-catalogue-install]"), PHONE);

      const asking = page.getByRole("dialog").filter({ hasText: wording("app_catalogue.title.install_plugin") });

      await asking.waitFor({ timeout: 10_000 });
      await expect(asking.locator("[data-catalogue-hook-warning]").count()).resolves.toBe(1);
      await press(page, asking.getByRole("button", { name: wording("app_catalogue.action.install") }), PHONE);
      await asking.waitFor({ state: "detached", timeout: 10_000 });

      expect(sent).toEqual([
        { name: "kit", parts: [{ kind: "app", name: "weekly" }, { kind: "skill", name: "notes" }], targets: [{ team: true }, { heads: true }], listing: { language: "ko", title: "Kit" }, language: "ko" },
        "/17-kit/install"
      ]);
    } finally {
      await context.close();
    }
  }, 120_000);

  test("shares a personal app with the team and the heads", async () => {
    const context = await contextAt(WIDTH, HEIGHT, PHONE);
    const shared: unknown[] = [];

    await ownItems(context);
  await context.route(/\/api\/account\/app-catalogue$/, async (route) => {
      const request = route.request();

      if (request.method() === "GET") return await route.fulfill({ json: catalogue([]) });

      shared.push(request.postDataJSON());
      await route.fulfill({ json: app("17-weekly", "Weekly summary", {}) });
    });

    try {
      const page = await context.newPage();

      await page.goto(`${origin}/siren?settings=personal-apps`, { waitUntil: "load" });

      const row = page.locator("tr, li").filter({ has: page.locator("[data-personal-app='weekly']") });

      await row.waitFor({ timeout: 30_000 });
      await press(page, row.locator("[data-personal-app-share]"), PHONE);

      const dialog = page.locator("[data-catalogue-share]");

      const scope = (word: string) => dialog.getByRole("checkbox", { name: wording(`app_catalogue.label.scope_${word}`) });

      await press(page, dialog.getByRole("tab", { name: wording("app_catalogue.label.targets") }), PHONE);
      await scope("team").waitFor({ timeout: 10_000 });

      // The company stays closed where the reader's organisation keeps it so; the team and the heads are chosen.
      await expect(scope("company").isDisabled()).resolves.toBe(true);
      await expect(scope("team").getAttribute("aria-checked")).resolves.toBe("true");
      await expect(scope("heads").getAttribute("aria-checked")).resolves.toBe("true");

      // With nothing ticked the share is off and a plain line beside it says what is missing; a tick takes both away.
      const confirm = page.locator("[data-catalogue-share-confirm]");
      const missing = page.locator("[data-missing-line]");

      await expect(missing.count()).resolves.toBe(0);
      await press(page, scope("team"), PHONE);
      await press(page, scope("heads"), PHONE);
      await missing.waitFor({ timeout: 10_000 });
      await expect(missing.innerText()).resolves.toBe(wording("app_catalogue.message.missing_targets"));
      await expect(confirm.isDisabled()).resolves.toBe(true);
      await expect(confirm.getAttribute("aria-describedby")).resolves.toBe(await missing.getAttribute("id"));

      const line = await missing.boundingBox();
      const button = await confirm.boundingBox();

      if (line === null || button === null) throw new Error("the missing line or the share button is not drawn");
      const sameRow = Math.abs(line.y + line.height / 2 - (button.y + button.height / 2)) < button.height;
      const rowOver = line.y + line.height <= button.y && button.y - (line.y + line.height) < 24;

      expect(sameRow || rowOver).toBe(true);
      expect(line.x + line.width).toBeLessThanOrEqual(WIDTH);
      await press(page, scope("team"), PHONE);
      await press(page, scope("heads"), PHONE);
      await missing.waitFor({ state: "detached", timeout: 10_000 });
      await expect(confirm.isDisabled()).resolves.toBe(false);
      await expect(confirm.getAttribute("aria-describedby")).resolves.toBe(null);
      await press(page, confirm, PHONE);
      await page.locator("[data-personal-apps-shared]").waitFor({ timeout: 10_000 });
      expect(shared).toEqual([{ name: "weekly", parts: [{ kind: "app", name: "weekly" }], targets: [{ team: true }, { heads: true }], language: "ko" }]);
    } finally {
      await context.close();
    }
  }, 120_000);

  test("shows the administrator their home company's catalogue with no choice of another", async () => {
    const context = await contextAt(WIDTH, HEIGHT, PHONE);
    const asked: string[] = [];

    await context.route(/\/api\/account\/app-catalogue(?:\/|$|\?)/, async (route) => {
      const url = new URL(route.request().url());

      asked.push(`${route.request().method()} ${url.pathname.replace(/^.*\/api\/account\/app-catalogue/, "")} company=${url.searchParams.get("company") ?? ""}`);
      await route.fulfill({ json: { ...catalogue([app("17-weekly", "Weekly summary", {})]), company: "1", notices: [] } });
    });

    try {
      const page = await context.newPage();

      await page.goto(`${origin}/marketplace`, { waitUntil: "load" });
      await page.locator("[data-catalogue-app='17-weekly']").waitFor({ timeout: 30_000 });
      expect(asked[0]).toBe("GET  company=");
      expect(await page.locator("[data-catalogue-company]").count()).toBe(0);
    } finally {
      await context.close();
    }
  }, 120_000);
});
