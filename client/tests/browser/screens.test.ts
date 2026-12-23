import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { ORGANIZATION_PAGES } from "../../apps/web/app/domain/organization";
import { ORGANIZATION_PATH } from "../../apps/web/shared/paths";
import { harnessScreens } from "./harness-screens";
import { measureSource } from "./measure-source";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, BrowserContext, Page } from "playwright-core";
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
const SIGNED_IN = [
  ...harnessScreens(),
  ...ORGANIZATION_PAGES.map((page) => `${ORGANIZATION_PATH}?tab=${page.value}`),
  `/rooms/${ROOM}`,
  `/rooms/${RECORD_ROOM}`,
  "/agents/agent-a",
  "/?settings=account"
];
const SIGNED_OUT = ["/login", "/forgot-password", "/reset-password?token=unused-reset-token", "/verify-email?token=unused-verify-token", `/join/${"ab".repeat(24)}`];

let browser: Browser | null = null;

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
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
  const shared = await page.evaluate(() => (window as Window & { measure?: { sharedIds: typeof sharedIds } }).measure!.sharedIds());

  return [
    ...(slides > 0 ? [`the page slides ${slides}px sideways`] : []),
    ...(await page.evaluate(unreachable)),
    ...shared.map((one) => `id "${one.id}" stands ${one.count} times`)
  ];
}

// Once the screen answers and nothing on it still loads, after the layout has had two frames at its width.
async function settled(page: Page): Promise<void> {
  await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false, null, { timeout: 30_000 });
  await page.evaluate(() => new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn))));
  await page.waitForFunction(() => [...document.querySelectorAll('[aria-busy="true"]')].every((one) => !one.checkVisibility()), null, { timeout: 30_000 });
}

async function sweep(page: Page, address: string): Promise<string[]> {
  const found: string[] = [];

  try {
    await page.setViewportSize(DESK);
    await page.goto(`${origin}${address}`, { waitUntil: "load" });

    for (const size of [DESK, PHONE]) {
      await page.setViewportSize(size);
      await settled(page);
      found.push(...(await faults(page)).map((fault) => `${address} at ${size.width}: ${fault}`));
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
      const login = await signedIn.request.post(`${origin}/api/auth/login`, { data: ADMINISTRATOR });

      expect(login.ok()).toBe(true);

      const found: string[] = [];

      for (const [holder, addresses] of [[signedIn, SIGNED_IN], [signedOut, SIGNED_OUT]] as const) {
        const page = await holder.newPage();

        for (const address of addresses) found.push(...(await sweep(page, address)));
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
      await page.setContent(`
        <div style="width: 500px" id="twice">wide</div>
        <div style="width: 40px; overflow: hidden" id="twice"><button style="width: 120px">cut</button></div>
      `);

      expect(await faults(page)).toEqual([
        expect.stringMatching(/^the page slides \d+px sideways$/),
        'button "cut" is cut or outside',
        'id "twice" stands 2 times'
      ]);
    } finally {
      await holder.close();
    }
  }, 60_000);
});
