import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { measureSource } from "./measure-source";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Centre } from "./measure";
import type { Browser, Page } from "playwright-core";

// The one line an empty place says, measured on the screens that say it (docs/web.md, 「Where a list
// stands empty」, and bmo-ui's `docs/components.md`, 「An empty place」). The line stands where its content
// would have stood, its words in the middle of the container that would have held them, in the quiet
// colour, on one line that is never cut. Two shapes are read: a settings group's row area standing among
// the rest of a section, and a line that is all a page's body holds — the first centred across its own box
// only, the second in the body's middle. Each is read at a desk's width and at a phone's, the widths the
// owner asked the centring be seen at. Every read the two screens make is answered by the test, so a place
// stands empty because the data says so and not because of what the harness happens to hold. It drives the
// console tests/support/browser-console.ts stands up; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
// A platform administrator with a user of the account service, which is what the skills section sets against.
const ACCOUNT = { name: "pictures", password: "fixture-password-2262" };

// What a muted word still reads at on every surface (bmo-ui's `docs/design.md`, 「Colour」).
const MUTED_RATIO = 4.5;

// What tests/browser/measure.ts puts on the page once its script is added.
type Measured = { measure: typeof import("./measure") };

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

// A page at one width, with each read a case names answered as the case says.
async function opened(width: number, height: number, phone: boolean, answers: Record<string, unknown>): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, locale: "ko-KR", serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

  for (const [path, body] of Object.entries(answers)) {
    await context.route(`**${path}*`, (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify(body) }));
  }

  const page = await context.newPage();

  return { page, close: async () => { await context.close(); } };
}

// Puts the measuring module on the page, once, and waits for the faces so a line is measured as it stands.
async function measured(page: Page): Promise<void> {
  await page.evaluate(() => document.fonts.ready);

  if (!(await page.evaluate(() => "measure" in window))) {
    await page.addScriptTag({ type: "module", content: `${measureSource()}\ninstall();` });
    await page.waitForFunction(() => "measure" in window);
  }
}

function centres(page: Page, selector: string, within: string | null): Promise<Centre[]> {
  return page.evaluate(([selector, within]) => (window as Window & Partial<Measured>).measure!.centres(selector, within ?? undefined), [selector, within] as [string, string | null]);
}

function shapes(page: Page, selector: string, properties: string[]): Promise<Record<string, string>[]> {
  return page.evaluate(([selector, properties]) => (window as Window & Partial<Measured>).measure!.styles(selector, properties), [selector, properties] as [string, string[]]);
}

function ratios(page: Page, selector: string): Promise<{ ratio: number }[]> {
  return page.evaluate((selector) => (window as Window & Partial<Measured>).measure!.contrast(selector), selector);
}

function cut(page: Page, selector: string): Promise<{ clipped: boolean }[]> {
  return page.evaluate((selector) => (window as Window & Partial<Measured>).measure!.clipping(selector), selector);
}

// Whether the matches share one vertical middle — the body's own middle and the line standing in it.
function sharedMiddle(page: Page, selector: string): Promise<boolean> {
  return page.evaluate((selector) => (window as Window & Partial<Measured>).measure!.middles(selector).centred, selector);
}

describe.skipIf(!origin || !touchReady())("the one line an empty place says", () => {
  for (const [width, height, phone] of [[1280, 900, false], [360, 780, true]] as const) {
    test(`centres the line an empty skills group says, across its own box, ${width}px`, async () => {
      const { page, close } = await opened(width, height, phone, { "/api/account/personal-skills": { skills: [] } });
      const line = "[data-skills-none]";

      try {
        await page.goto(`${origin}/?settings=skills`, { waitUntil: "load" });
        await page.locator(line).waitFor({ timeout: 30_000 });

        expect((await page.textContent(line))?.trim()).toBe(wording("skills.label.none"));

        await measured(page);

        const one = (await centres(page, line, null))[0]!;

        // The line takes the whole width of the row area its rows would have filled, and its words stand
        // in the middle of that width, not at its start.
        expect(one.filled).toBe(true);
        expect(one.centred).toBe(true);

        const shape = (await shapes(page, line, ["font-size", "text-align"]))[0]!;

        expect(shape["font-size"]).toBe("14px");
        expect(shape["text-align"]).toBe("center");

        // One line, quiet enough to read, and nothing cut off the end of it.
        expect((await ratios(page, line))[0]!.ratio).toBeGreaterThanOrEqual(MUTED_RATIO);
        expect((await cut(page, line))[0]!.clipped).toBe(false);

        // The screen never runs sideways for the line, at a phone's width included.
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
      } finally {
        await close();
      }
    }, BROWSER_HOOK_MS);

    test(`stands the line that is all the desktop page holds in its middle, ${width}px`, async () => {
      const { page, close } = await opened(width, height, phone, { "/api/desktop/release": { release: null } });
      const body = "[data-desktop-state]";
      const line = `${body} [data-empty-state]`;

      try {
        await page.goto(`${origin}/desktop`, { waitUntil: "load" });
        await page.locator(line).waitFor({ timeout: 30_000 });

        expect((await page.textContent(line))?.trim()).toBe(wording("desktop.status.none"));

        await measured(page);

        const one = (await centres(page, line, body))[0]!;

        expect(one.filled).toBe(true);
        expect(one.centred).toBe(true);

        // A line that is all the body holds stands in its middle, down as well as across.
        expect(await sharedMiddle(page, `${body}, ${line}`)).toBe(true);

        expect((await cut(page, line))[0]!.clipped).toBe(false);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
      } finally {
        await close();
      }
    }, BROWSER_HOOK_MS);
  }
});
