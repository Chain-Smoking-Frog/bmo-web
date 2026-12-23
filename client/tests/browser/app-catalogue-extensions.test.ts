import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

// A screen test drives a browser: a row read, a dialog opened, a question answered and the act asked of
// the console again, which is further than a test body is given by default.
const BROWSER_TEST_MS = 45_000;

import type { Browser, BrowserContext, Locator, Page } from "playwright-core";
import type { Catalogue, CatalogueApp, CataloguePreview, CatalogueRegistryPreview } from "../../apps/web/shared/app-catalogue";
import type { PermissionReach } from "../../apps/web/shared/app-permissions";

// The store's extensions (docs/web.md, 「App catalogue」): an item whose manifest gives it a mark, a publisher, a
// category and contributions, shown in its row and in its details — a head with its mark and acts, and tabs for what
// it injects, what it needs and the guide its bundle carries; a built-in extension of the platform's own, listed with
// its built-in mark, switched off for the reader rather than deleted; and an item installed from a GitHub repository,
// read first, its injections shown, then installed under a confirmation; and a registry's skill, searched for, shown
// with its pin and verdict, then installed. The console's own routes are served through
// the page, standing for the agency. It drives the console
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

const SVG = "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 20 20\"><rect width=\"20\" height=\"20\" rx=\"4\" fill=\"#22c55e\"/></svg>";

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
    targets: [{ team: true }],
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
        review: { state: "written", report: "It reads nothing beyond its own data.", at: 1_763_900_100_000 }
      }
    ],
    permissions: { network: [], secrets: [] },
    memories: [],
    review: { state: "written", report: "It reads nothing beyond its own data.", at: 1_763_900_100_000 },
    approval: { required: false, approved: false },
    installs: 12,
    withdrawn: null,
    promotion: null,
    installed: null,
    updateWaiting: false,
    permissionsGrown: false,
    may: { install: true, update: false, uninstall: false, clone: false, withdraw: false, approve: false, promote: false, recall: [], turnOn: [], turnOnOwn: false, translate: false, text: false },
    ...more
  };
}

function catalogue(apps: CatalogueApp[], reach: PermissionReach = { network: true, secrets: true, held: [] }): Catalogue {
  return {
    company: "3",
    ceiling: ["team", "heads"],
    apps,
    notices: [],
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

// One tab of an item's details, pressed by its word.
async function openTab(page: Page, word: string, phone: boolean): Promise<void> {
  await press(page, page.locator("[data-catalogue-tabs]").getByRole("tab", { name: wording(word) }), phone);
}

async function contextAt(width: number, height: number, phone: boolean): Promise<BrowserContext> {
  const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, locale: "ko-KR", serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  return context;
}

describe.skipIf(!origin || !touchReady())("the store's extensions", () => {
  for (const [width, height, phone] of [[1280, 900, false], [360, 780, true]] as const) {
    const manifest = {
      publisher: "team-tools",
      version: "1.2.0",
      iconSvg: SVG,
      iconName: null,
      categories: ["tool", "skill"],
      repository: "https://github.com/team-tools/weekly",
      engines: { bmo: ">=1.0" },
      dependencies: ["ahas.calendar"],
      contributes: { tools: ["tool.toml"], skills: [] as string[] },
      about: {} as Record<string, Record<string, string>>
    };

    test(`shows an extension's own mark, publisher, injections and guide, ${width}px wide`, async () => {
      const context = await contextAt(width, height, phone);
      const weekly = app("17-weekly", "Weekly summary", { extension: manifest, kind: "skill", installs: 0 });

      await context.route(/\/api\/account\/app-catalogue(?:\/|$|\?)/, async (route) => {
        const request = route.request();
        const path = new URL(request.url()).pathname.replace(/^.*\/api\/account\/app-catalogue/, "");

        if (request.method() === "GET" && path === "") return await route.fulfill({ json: catalogue([weekly]) });
        if (request.method() === "GET" && path === "/17-weekly/source") {
          return await route.fulfill({ json: { version: weekly.version, sourceHash: "ab".repeat(32), files: { "README.md": "# Weekly\n\nSums the week up.\n", "SKILL.md": "---\nname: weekly\ndescription: Notes.\n---\n\nRead the notes.\n" } } });
        }

        return await route.fulfill({ json: weekly });
      });

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/store`, { waitUntil: "load" });

        const row = page.locator("[data-catalogue-app='17-weekly']");

        await row.waitFor({ timeout: 30_000 });
        // The item's own SVG stands as a picture, and its publisher instead of its maker.
        expect(await row.locator("[data-catalogue-mark-svg]").count()).toBe(1);
        expect(await row.getByAltText("").first().getAttribute("src")).toContain("data:image/svg+xml");
        expect(await row.locator("[data-catalogue-app-line]").innerText()).toContain(manifest.publisher);
        // The category the manifest filed it under is what the kind filter reads.
        expect(await row.locator("[data-catalogue-app-kind]").innerText()).toContain(wording("app_catalogue.label.kind_skill"));

        await row.click();

        const dialog = page.locator("[data-catalogue-dialog]");

        await dialog.waitFor({ timeout: 10_000 });
        // The head carries its own mark at its large size, its name, who publishes it and its acts.
        expect(await dialog.locator("[data-catalogue-name]").innerText()).toBe("Weekly summary");
        expect(await dialog.locator("[data-catalogue-head] [data-catalogue-mark-svg]").count()).toBe(1);
        expect(await dialog.locator("[data-catalogue-head-line]").innerText()).toContain(manifest.publisher);
        expect(await dialog.locator("[data-catalogue-head] [data-catalogue-install]").count()).toBe(1);
        expect(await dialog.locator("[data-catalogue-properties]").innerText()).toContain(wording("app_catalogue.label.publisher"));

        // What it injects: the point its manifest names, what that is, what goes in and its values; nothing under a
        // point naming none.
        await openTab(page, "app_catalogue.label.injections", phone);

        const tools = dialog.locator("[data-catalogue-injection='tools']");

        await tools.waitFor({ timeout: 10_000 });
        expect(await tools.locator("[data-catalogue-injection-what]").innerText()).toBe(wording("app_catalogue.message.inject_tools_what"));
        expect(await tools.locator("[data-catalogue-injection-injects]").innerText()).toBe(wording("app_catalogue.message.inject_tools"));
        expect(await tools.locator("[data-catalogue-injection-values]").innerText()).toContain("tool.toml");
        expect(await dialog.locator("[data-catalogue-injection]").count()).toBe(1);

        await openTab(page, "app_catalogue.label.requires", phone);
        expect(await dialog.locator("[data-catalogue-requires]").innerText()).toContain(manifest.dependencies[0]!);

        await openTab(page, "app_catalogue.label.source", phone);
        await page.locator("[data-catalogue-source-open]").click();

        const guide = dialog.locator("[data-catalogue-readme]");

        await guide.waitFor({ timeout: 10_000 });
        expect(await guide.innerText()).toContain("Sums the week up.");
        expect(await dialog.locator("[data-catalogue-file]").first().innerText()).toContain("SKILL.md");
      } finally {
        await context.close();
      }
    }, BROWSER_TEST_MS);

    test(`lists a built-in extension and switches it off for the reader, ${width}px wide`, async () => {
      const context = await contextAt(width, height, phone);
      const asked: string[] = [];
      let note = app("bmo-note", "Notes", {
        kind: "app",
        builtIn: true,
        on: true,
        name: "note",
        key: "note",
        maker: "note",
        owner: "note",
        targets: [],
        installs: 0,
        extension: {
          ...manifest,
          publisher: "bmo",
          repository: "https://github.com/ahas/bmo-note",
          contributes: { apps: ["note"], memory_packs: ["note.when"] },
          about: { apps: { note: "Keeping and finding one's notes." } }
        },
        memories: [{ key: "note.when", type: "tip", text: "Keep and find notes with the note tool.", recallCondition: "a note to keep or find", importance: null }],
        may: { install: false, update: false, uninstall: false, clone: false, withdraw: false, approve: false, promote: false, recall: [], turnOn: [], turnOnOwn: true, translate: false, text: false }
      });

      await context.route(/\/api\/account\/app-catalogue(?:\/|$|\?)/, async (route) => {
        const request = route.request();
        const path = new URL(request.url()).pathname.replace(/^.*\/api\/account\/app-catalogue/, "");

        if (request.method() === "GET" && path === "") return await route.fulfill({ json: catalogue([note]) });

        asked.push(`${request.method()} ${path} ${request.postData() ?? ""}`.trim());

        if (path === "/builtins/note") {
          note = { ...note, on: (JSON.parse(request.postData() ?? "{}") as { on?: boolean }).on === true };

          return await route.fulfill({ json: note });
        }

        return await route.fulfill({ json: note });
      });

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/store`, { waitUntil: "load" });

        const row = page.locator("[data-catalogue-app='bmo-note']");

        await row.waitFor({ timeout: 30_000 });
        expect(await row.locator("[data-catalogue-mark='built-in']").count()).toBe(1);
        expect(await row.locator("[data-catalogue-app-installs]").innerText()).toBe("");

        await row.click();

        const dialog = page.locator("[data-catalogue-dialog]");

        await dialog.waitFor({ timeout: 10_000 });
        // A built-in is never installed nor deleted: only its switch stands in the head, and its injections name what
        // its service puts in.
        expect(await page.locator("[data-catalogue-install]").count()).toBe(0);
        expect(await dialog.locator("[data-catalogue-head] [data-catalogue-builtin]").count()).toBe(1);
        await openTab(page, "app_catalogue.label.injections", phone);
        // Each value stands with what it is: the app by what the service says of it, the lesson by its text and the
        // situation that calls for it, which then stands nowhere else.
        const apps = await dialog.locator("[data-catalogue-injection='apps'] [data-catalogue-injection-told]").innerText();
        const lessons = await dialog.locator("[data-catalogue-injection='memory_packs'] [data-catalogue-injection-told]").innerText();

        expect(apps).toContain("note");
        expect(apps).toContain("Keeping and finding one's notes.");
        expect(lessons).toContain("note.when");
        expect(lessons).toContain("Keep and find notes with the note tool.");
        expect(lessons).toContain("a note to keep or find");
        expect(await dialog.locator("[data-catalogue-memories]").count()).toBe(0);
        // The told list wraps inside its section at every width, a phone's among them.
        for (const told of await dialog.locator("[data-catalogue-injection-told]").all()) {
          expect(await told.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
        }
        expect(await page.locator("[data-catalogue-menu]").count()).toBe(0);

        await press(page, page.locator("[data-catalogue-builtin]"), phone);

        const asking = page.getByRole("dialog").filter({ hasText: wording("app_catalogue.title.turn_off") });

        await asking.waitFor({ timeout: 10_000 });
        expect(await asking.innerText()).toContain(wording("app_catalogue.message.turn_off_effect"));
        await press(page, asking.getByRole("button", { name: wording("app_catalogue.action.turn_off") }), phone);

        expect(asked).toEqual(["POST /builtins/note {\"on\":false}"]);
      } finally {
        await context.close();
      }
    }, BROWSER_TEST_MS);

    test(`reads a GitHub repository, shows what it injects and installs it, ${width}px wide`, async () => {
      const context = await contextAt(width, height, phone);
      const asked: string[] = [];
      const shown: CataloguePreview = {
        repository: "https://github.com/team/minutes",
        gitRef: "v1.2.0",
        commit: "0123456789abcdef0123456789abcdef01234567",
        fileCount: 4,
        readme: "# Minutes\n\nTurns a meeting's recording into a note.\n",
        kind: "skill",
        name: "minutes",
        title: { en: "Minutes" },
        description: { en: "Turns a recording into a note." },
        language: "en",
        permissions: { network: [], secrets: [] },
        memories: [],
        parts: [],
        leftOut: [],
        listing: { category: null, details: {}, icon: null, links: { documentation: null, support: null, website: null, privacy: null }, developer: null },
        extension: { ...manifest, publisher: "team", repository: "https://github.com/team/minutes", contributes: { skills: ["SKILL.md"], memory_packs: ["memory.toml"] } }
      };
      const installed = app("17-minutes", "Minutes", { kind: "skill", extension: shown.extension, origin: { repository: shown.repository, gitRef: "v1.2.0", commit: shown.commit, upstream: shown.commit, waiting: false }, installed: { version: "v1.2.0", how: "self" } });

      await context.route(/\/api\/account\/app-catalogue(?:\/|$|\?)/, async (route) => {
        const request = route.request();
        const path = new URL(request.url()).pathname.replace(/^.*\/api\/account\/app-catalogue/, "");

        if (request.method() === "GET" && path === "") return await route.fulfill({ json: catalogue([]) });

        asked.push(`${request.method()} ${path}`.trim());

        if (path === "/github/preview") return await route.fulfill({ json: shown });
        if (path === "/github/install") return await route.fulfill({ json: installed });

        return await route.fulfill({ json: installed });
      });

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/store`, { waitUntil: "load" });

        // The list read from the stand-in is the sign the console answers for the page itself: the door stands in
        // the document as it arrives, and pressing it before the console takes it over asks nothing of anybody.
        await page.locator("[data-catalogue-none]").waitFor({ timeout: 30_000 });
        await press(page, page.locator("[data-catalogue-github]"), phone);

        const dialog = page.locator("[data-catalogue-github-form]");

        await dialog.waitFor({ timeout: 10_000 });
        expect(await page.locator("[data-catalogue-github-install]").isDisabled()).toBe(true);

        await page.locator("[data-catalogue-github-url]").fill("github.com/team/minutes@v1.2.0");
        await page.locator("[data-catalogue-github-read]").click();

        const preview = page.locator("[data-catalogue-github-preview]");

        await preview.waitFor({ timeout: 30_000 });
        expect(await preview.locator("[data-catalogue-injection='skills'] [data-catalogue-injection-values]").innerText()).toContain("SKILL.md");
        expect(await preview.locator("[data-catalogue-injection='skills'] [data-catalogue-injection-what]").innerText()).toBe(wording("app_catalogue.message.inject_skills_what"));
        expect(await preview.locator("[data-catalogue-injection='memory_packs']").count()).toBe(1);
        expect(await preview.innerText()).toContain("minutes@0123456789ab");
        expect(await preview.innerText()).toContain("Turns a meeting's recording into a note.");

        await press(page, page.locator("[data-catalogue-github-install]"), phone);

        const ask = page.getByRole("dialog").filter({ hasText: wording("app_catalogue.message.install_github_effect") });

        await ask.waitFor({ timeout: 10_000 });
        await press(page, ask.getByRole("button", { name: wording("app_catalogue.action.install_github") }), phone);
        // The door stands in the page whatever the dialog does; only the form it opened goes away.
        await page.waitForFunction(() => document.querySelector("[data-catalogue-github-form]") === null, undefined, { timeout: 10_000 });

        expect(asked).toContain("POST /github/preview");
        expect(asked).toContain("POST /github/install");
      } finally {
        await context.close();
      }
    }, BROWSER_TEST_MS);

    test(`searches a registry, shows a skill's pin and verdict and installs it, ${width}px wide`, async () => {
      const context = await contextAt(width, height, phone);
      const asked: string[] = [];
      const hit = (slug: string) => ({ publisher: "team", slug, title: slug, summary: `${slug} does its one thing.`, version: "1.2.0", page: `https://clawhub.ai/team/skills/${slug}` });
      const preview = (slug: string): CatalogueRegistryPreview => ({
        registry: "clawhub",
        publisher: "team",
        slug,
        version: "1.2.0",
        sourceHash: `0123456789abcdef${"0".repeat(48)}`,
        page: hit(slug).page,
        verdict: { state: slug === "bad" ? "malicious" : "suspicious", summary: "It was scanned.", page: hit(slug).page },
        fileCount: 2,
        readme: null,
        kind: "skill",
        name: slug,
        title: slug,
        description: "Takes minutes.",
        language: "en",
        permissions: { network: [], secrets: [] },
        memories: [],
        extension: null,
        parts: [],
        leftOut: [],
        listing: { category: null, details: {}, icon: null, links: { documentation: null, support: null, website: null, privacy: null }, developer: null }
      });
      const origin_ = { registry: "clawhub", publisher: "team", slug: "minutes", version: "1.2.0", sourceHash: preview("minutes").sourceHash, verdict: "suspicious" as const, upstream: "1.3.0", waiting: true };
      const installed = app("17-minutes", "Minutes", { kind: "skill", registryOrigin: origin_, installed: { version: "1.2.0", how: "self" } });
      let held: CatalogueApp[] = [];

      await context.route(/\/api\/account\/app-catalogue(?:\/|$|\?)/, async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        const path = url.pathname.replace(/^.*\/api\/account\/app-catalogue/, "");

        if (request.method() === "GET" && path === "") return await route.fulfill({ json: catalogue(held) });
        if (path === "/registries") return await route.fulfill({ json: [{ id: "clawhub", title: "ClawHub", site: "https://clawhub.ai" }] });

        if (path === "/registries/clawhub/search") {
          const q = url.searchParams.get("q");
          const next = url.searchParams.get("cursor");
          const items = next !== null ? [hit("later")] : q === "" ? [hit("minutes"), hit("bad")] : [hit("minutes")];

          return await route.fulfill({ json: { items, nextCursor: q === "" && next === null ? "2" : null } });
        }

        if (path === "/registries/clawhub/preview") return await route.fulfill({ json: preview((JSON.parse(request.postData()!) as { slug: string }).slug) });

        asked.push(`${request.method()} ${path} ${request.postData() ?? ""}`);
        held = [installed];

        return await route.fulfill({ json: installed });
      });

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/store`, { waitUntil: "load" });
        await page.locator("[data-catalogue-none]").waitFor({ timeout: 30_000 });
        // Both doors say their whole words at this width.
        for (const door of ["[data-catalogue-github]", "[data-catalogue-registry]"]) {
          expect(await page.locator(`${door} [data-slot='label']`).evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
        }

        await press(page, page.locator("[data-catalogue-registry]"), phone);

        const dialog = page.locator("[data-catalogue-registry-form]");
        const install = page.locator("[data-catalogue-registry-install]");

        await dialog.locator("[data-catalogue-registry-hit='team/minutes']").waitFor({ timeout: 30_000 });
        expect(await install.isDisabled()).toBe(true);
        expect(await dialog.locator("[data-catalogue-registry-hit-page]").first().getAttribute("href")).toBe(hit("minutes").page);
        await press(page, dialog.locator("[data-catalogue-registry-more]"), phone);
        await dialog.locator("[data-catalogue-registry-hit='team/later']").waitFor({ timeout: 10_000 });
        expect(await dialog.locator("[data-catalogue-registry-more]").count()).toBe(0);
        // Nothing in the dialog runs past its width.
        expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);

        await press(page, dialog.locator("[data-catalogue-registry-hit='team/bad']"), phone);
        await dialog.locator("[data-catalogue-registry-preview]").waitFor({ timeout: 10_000 });
        expect(await dialog.locator("[data-catalogue-registry-verdict]").innerText()).toBe(wording("app_catalogue.label.verdict_malicious"));
        expect(await install.isDisabled()).toBe(true);
        await press(page, dialog.locator("[data-catalogue-registry-back]"), phone);

        await dialog.locator("[data-catalogue-registry-query]").fill("minutes");
        await dialog.locator("[data-catalogue-registry-query]").press("Enter");
        await dialog.locator("[data-catalogue-registry-hit='team/bad']").waitFor({ state: "detached", timeout: 10_000 });
        await press(page, dialog.locator("[data-catalogue-registry-hit='team/minutes']"), phone);
        await dialog.locator("[data-catalogue-registry-preview]").waitFor({ timeout: 10_000 });
        expect(await dialog.locator("[data-catalogue-registry-hash]").innerText()).toBe("0123456789ab");
        expect(await dialog.locator("[data-catalogue-registry-verdict]").innerText()).toBe(wording("app_catalogue.label.verdict_suspicious"));
        expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);

        // A skill read and not installed is asked about before the dialog closes; Esc on the question keeps it.
        const discard = page.getByRole("button", { name: wording("common.action.discard"), exact: true });

        await page.keyboard.press("Escape");
        await discard.waitFor({ timeout: 10_000 });
        await page.keyboard.press("Escape");
        await discard.waitFor({ state: "detached", timeout: 10_000 });
        expect(await dialog.locator("[data-catalogue-registry-preview]").count()).toBe(1);

        await press(page, install, phone);

        const ask = page.getByRole("dialog").filter({ hasText: wording("app_catalogue.message.install_registry_effect").split("\n")[0] });

        await ask.waitFor({ timeout: 10_000 });
        await press(page, ask.getByRole("button", { name: wording("app_catalogue.action.install") }), phone);
        await page.waitForFunction(() => document.querySelector("[data-catalogue-registry-form]") === null, undefined, { timeout: 10_000 });

        expect(asked).toEqual([
          `POST /registries/clawhub/install ${JSON.stringify({ publisher: "team", slug: "minutes", version: "1.2.0", sourceHash: preview("minutes").sourceHash, language: "ko" })}`
        ]);

        await press(page, page.locator("[data-catalogue-app='17-minutes']"), phone);
        await page.locator("[data-catalogue-registry-update]").waitFor({ timeout: 10_000 });
        expect(await page.locator("[data-catalogue-registry-update]").innerText()).toContain("1.3.0");
        expect(await page.locator("[data-catalogue-properties]").innerText()).toContain("team/minutes");
      } finally {
        await context.close();
      }
    }, BROWSER_TEST_MS);
  }
});
