import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { ORGANIZATION_PAGES, ORGANIZATION_TABS, PERSON_NODE, organizationPagesFor } from "../../apps/web/app/domain/organization";
import { ORGANIZATION_PATH, PLATFORM_NODE } from "../../apps/web/shared/paths";
import { harnessScreens } from "./harness-screens";
import { measureSource } from "./measure-source";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, BrowserContext, Page } from "playwright-core";
import type { OrganizationReader } from "../../apps/web/app/domain/organization";
import type { sharedIds } from "./measure";

// The one test that looks at widths: every screen opened once, read at a desk's width and then at a phone's, for a page
// that slides sideways, a control outside the window or cut off, and an id two elements carry. A new screen adds its
// address here. It drives the console tests/support/browser-console.ts stands up; the suite stands up no console, so
// there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ADMINISTRATOR = { name: "qa-admin", password: "fixture-password-3765" };
const DESK = { width: 1280, height: 900 };
const PHONE = { width: 360, height: 780 };
const ROOM = 42;
const RECORD_ROOM = -9_000_000_000_099;
// An address, what stands on it once it is the screen asked for, and the organisation page that must be the one open.
interface Visit {
  address: string;
  ready?: string;
  page?: string;
  // The log list keeps a loading row for its older lines, so the screen never stops being busy.
  tails?: boolean;
}

const ADMINISTRATOR_READER: OrganizationReader = { known: true, administrator: true, roster: false, supply: false, memory: false, heads: false, agents: [], speech: true };

// Each organisation page at the node that holds it: the company, else a link of the reader's or the platform's.
function organizationVisits(company: number): Visit[] {
  const nodes = [[company, null], [PLATFORM_NODE, PLATFORM_NODE], [PERSON_NODE, PERSON_NODE]] as const;

  // A page no tab of the console's own holds is a service's panel, which stands only where that service does.
  return ORGANIZATION_PAGES.filter(({ value }) => ORGANIZATION_TABS.some((tab) => tab.page === value)).map(({ value }) => {
    const held = nodes.find(([, link]) => organizationPagesFor(ADMINISTRATOR_READER, link).some((view) => view.page.value === value));

    return { address: `${ORGANIZATION_PATH}?company=${held?.[0] ?? company}&tab=${value}`, ready: "[data-organization-section]", page: value };
  });
}

function signedInVisits(company: number): Visit[] {
  return [
    ...[...harnessScreens(), `/rooms/${ROOM}`, `/rooms/${RECORD_ROOM}`, "/agents/agent-a"].map((address) => ({ address, tails: address === "/monitor" })),
    { address: "/?settings=account", ready: '[role="dialog"]' },
    ...organizationVisits(company)
  ];
}

const SIGNED_OUT = ["/login", "/forgot-password", "/reset-password?token=unused-reset-token", "/verify-email?token=unused-verify-token", `/join/${"ab".repeat(24)}`];

let browser: Browser | null = null;
let cookie = "";
let company = 0;
let head = "";

async function administer<T>(path: string, method: string, body?: unknown): Promise<T> {
  const answer = await fetch(`${origin}${path}`, { method, headers: { cookie, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

  expect({ path, ok: answer.ok }).toEqual({ path, ok: true });

  return (answer.status === 204 ? null : await answer.json().catch(() => null)) as T;
}

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ADMINISTRATOR) });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;

  // A company of this run's with the administrator at its head, so its pages hold people to draw.
  const users = await administer<{ user: string; name: string }[]>("/api/users", "GET");

  head = encodeURIComponent(users.find((one) => one.name === ADMINISTRATOR.name)!.user);
  company = (await administer<{ id: number }>("/api/organization/units", "POST", { name: `screens-${Date.now().toString(36)}`, parent: null })).id;
  await administer(`/api/organization/units/${company}/heads/${head}`, "PUT");
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  if (company !== 0) await administer(`/api/organization/units/${company}/heads/${head}`, "DELETE").catch(() => null);
  await browser?.close();
}, BROWSER_HOOK_MS);

async function context(): Promise<BrowserContext> {
  return await browser!.newContext({ viewport: DESK, locale: "ko-KR", serviceWorkers: "block", reducedMotion: "reduce" });
}

// The controls no hand reaches: outside the window or cut by a box that does not scroll to them.
function unreachable(): string[] {
  const found: string[] = [];
  const controls = 'button, a[href], input, select, textarea, [role="button"], [role="tab"], [role="switch"], [role="checkbox"]';

  for (const control of document.querySelectorAll<HTMLElement>(controls)) {
    if (!control.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || control.closest("[inert], [aria-hidden='true']") !== null) continue;

    const box = control.getBoundingClientRect();

    // A box of a pixel is one kept for a screen reader alone.
    if (box.width <= 1 || box.height <= 1) continue;

    let left = -Infinity;
    let right = Infinity;
    let scrolled = false;

    for (let above: HTMLElement | null = control; above !== null && !scrolled; above = above.parentElement) {
      const style = getComputedStyle(above);

      if (above !== control && above !== document.body && above !== document.documentElement && style.overflowX !== "visible") {
        scrolled = style.overflowX !== "hidden" && style.overflowX !== "clip" && above.scrollWidth > above.clientWidth;
        if (!scrolled) {
          left = Math.max(left, above.getBoundingClientRect().left);
          right = Math.min(right, above.getBoundingClientRect().right);
        }
      }
      if (style.position === "fixed") break;
    }

    if (!scrolled) {
      left = Math.max(left, 0);
      right = Math.min(right, document.documentElement.clientWidth);
    }

    if (box.left < left - 1 || box.right > right + 1) {
      found.push(`${control.tagName.toLowerCase()} "${(control.getAttribute("aria-label") ?? control.textContent ?? "").trim().slice(0, 40)}" is cut or outside`);
    }
  }

  return found;
}

async function faults(page: Page): Promise<string[]> {
  if (!(await page.evaluate(() => "measure" in window))) {
    await page.addScriptTag({ type: "module", content: `${measureSource()}\ninstall();` });
    await page.waitForFunction(() => "measure" in window);
  }

  const slides = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  // A screen and a dialog scroll in their body, which a part too wide slides while the page itself holds.
  const bodies = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-slot="body"]')]
      .filter((body) => body.checkVisibility() && getComputedStyle(body).overflowX === "auto")
      .map((body) => body.scrollWidth - body.clientWidth)
      .filter((over) => over > 1)
  );
  const shared = await page.evaluate(() => (window as Window & { measure?: { sharedIds: typeof sharedIds } }).measure!.sharedIds());

  return [
    ...(slides > 0 ? [`the page slides ${slides}px sideways`] : []),
    ...bodies.map((over) => `a screen's body slides ${over}px sideways`),
    ...(await page.evaluate(unreachable)),
    ...shared.map((one) => `id "${one.id}" stands ${one.count} times`)
  ];
}

// Once the screen answers and nothing on it still loads, after the layout has had two frames at its width.
async function settled(page: Page, tails = false): Promise<void> {
  await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false, null, { timeout: 30_000 });
  await page.evaluate(() => new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn))));
  if (tails) return;
  await page.waitForFunction(() => [...document.querySelectorAll('[aria-busy="true"]')].every((one) => !one.checkVisibility()), null, { timeout: 30_000 });
}

async function sweep(page: Page, visit: Visit): Promise<string[]> {
  const { address } = visit;
  const found: string[] = [];

  try {
    await page.setViewportSize(DESK);
    await page.goto(`${origin}${address}`, { waitUntil: "load" });

    for (const size of [DESK, PHONE]) {
      await page.setViewportSize(size);
      await settled(page, visit.tails);
      if (visit.ready !== undefined) {
        await page.locator(visit.ready).first().waitFor({ timeout: 30_000 });
        await settled(page);
      }
      found.push(...(await faults(page)).map((fault) => `${address} at ${size.width}: ${fault}`));
    }

    if (visit.page !== undefined) {
      const open = await page.locator("[data-organization-section]").getAttribute("data-organization-section");

      if (ORGANIZATION_TABS.find((tab) => tab.value === open)?.page !== visit.page) found.push(`${address}: the ${open} tab stands instead`);
    }

    const stands = new URL(page.url()).pathname;

    if (stands.endsWith("/login") && !address.startsWith("/login")) found.push(`${address}: sent to the login`);
  } catch (error) {
    found.push(`${address}: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
  }

  return found;
}

describe.skipIf(!origin || !touchReady())("every screen at a desk's width and a phone's", () => {
  test("holds its width, keeps its controls in reach and shares no id", async () => {
    const signedIn = await context();
    const signedOut = await context();

    try {
      const at = cookie.indexOf("=");

      await signedIn.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

      const found: string[] = [];

      for (const [holder, visits] of [[signedIn, signedInVisits(company)], [signedOut, SIGNED_OUT.map((address) => ({ address }))]] as const) {
        // A page of its own for each visit, so an address the screen before rewrites late never cuts the next one off.
        for (const visit of visits) {
          const page = await holder.newPage();

          found.push(...(await sweep(page, visit)));
          await page.close();
        }
      }

      expect(found).toEqual([]);
    } finally {
      await signedIn.close();
      await signedOut.close();
    }
  }, 600_000);

  test("catches a page too wide, a control cut off and an id carried twice", async () => {
    const holder = await context();

    try {
      const page = await holder.newPage();

      await page.setViewportSize(PHONE);
      await page.setContent(`<!doctype html>
        <div data-slot="body" style="width: 100px; overflow-y: auto"><div style="width: 200px">wide</div></div>
        <div style="width: 500px" id="twice">wide</div>
        <div style="width: 40px; overflow: hidden" id="twice"><button style="width: 120px">cut</button></div>
      `);

      expect(await faults(page)).toEqual([
        expect.stringMatching(/^the page slides \d+px sideways$/),
        "a screen's body slides 100px sideways",
        'button "cut" is cut or outside',
        'id "twice" stands 2 times'
      ]);
    } finally {
      await holder.close();
    }
  }, 60_000);
});
