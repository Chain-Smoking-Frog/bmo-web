import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, Page } from "playwright-core";

// The phone's two side drawers start to slide at the press (docs/web.md, 「The side panel」): the press builds the
// drawer's frame and head alone, and the body — the sidebar's menus and rooms, the side panel's tab — is built in a
// task after the slide has started. What is held is that order, read off the browser's own clocks: the slide's start
// is the drawer's CSS animation's own start time, which the compositor sets once it runs the slide, and the body's
// moment is when it stands in the drawer. A built body standing before the slide starts is the press building it.
// The order holds on any machine, so no budget in milliseconds is held here; the page's processor is slowed all the
// same, so a body built in the press would hold the slide back far enough to be read. The side panel's drawer keeps
// its body once built, so that order holds at its first opening, and at every later one the body already stands.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up.

declare global {
  interface Window {
    // The moments of one opening, on the page's own clock: the press, the slide's start and the body standing.
    drawerOpening: { press: number; slide: number; body: number } | null;
    armDrawer: (content: string, body: string) => void;
  }
}

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "side-drawer-press", password: "fixture-password-4738" };
// How much slower than this machine's the page's processor runs.
const SLOWER = 4;
const PRESSES = 3;

// Each drawer: the button that opens it, its content, what of its body stands only once the body is built, and whether
// the body is kept while the drawer is closed.
const DRAWERS = [
  { name: "sidebar", opener: "[data-title-bar] button[aria-label]", content: "[data-vaul-drawer-direction=left][data-state=open]", body: "nav", kept: false },
  { name: "side panel", opener: "button[data-notice-count]", content: ".side-drawer[data-state=open]", body: "aside > :nth-child(2)", kept: true }
];

let browser: Browser | null = null;
let cookie = "";

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const login = await fetch(`${origin}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(ACCOUNT)
  });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

// Watches the next opening: the press's own time stamp, the slide's start once the animation is running, and the first
// moment the body stands in the drawer.
function watchOpenings(): void {
  window.drawerOpening = null;
  window.armDrawer = (content, body) => {
    const seen = { press: 0, slide: 0, body: 0 };

    window.drawerOpening = null;
    document.addEventListener("pointerdown", (event) => (seen.press = event.timeStamp), { capture: true, once: true });

    const done = (): void => {
      if (seen.body <= 0 || seen.slide <= 0) return;
      watch.disconnect();
      window.drawerOpening = seen;
    };
    const watch = new MutationObserver(() => {
      const drawer = document.querySelector<HTMLElement>(content);

      if (drawer === null) return;
      if (seen.body === 0 && drawer.querySelector(body) !== null) seen.body = performance.now();

      const slide = drawer.getAnimations().find((one) => (one as CSSAnimation).animationName.startsWith("slideFrom"));

      if (slide !== undefined && seen.slide === 0) {
        seen.slide = -1;
        void slide.ready.then(() => {
          seen.slide = Number(slide.startTime);
          done();
        });
      }
      done();
    });

    watch.observe(document.body, { subtree: true, childList: true, attributes: true });
  };
}

async function openOnce(page: Page, drawer: (typeof DRAWERS)[number]): Promise<{ press: number; slide: number; body: number; stood: boolean }> {
  const opener = page.locator(`${drawer.opener}:visible`).first();

  await opener.waitFor({ state: "visible", timeout: 20_000 });
  const stood = await page.evaluate(({ content, body }) => {
    window.armDrawer(content, body);
    return document.querySelector(`${content.replace("[data-state=open]", "")} ${body}`) !== null;
  }, drawer);
  await opener.tap();
  await page.waitForFunction(() => window.drawerOpening !== null, null, { timeout: 20_000 });

  const opening = (await page.evaluate(() => window.drawerOpening))!;

  await page.keyboard.press("Escape");
  await page.locator(drawer.content.replace("[data-state=open]", "")).waitFor({ state: drawer.kept ? "hidden" : "detached", timeout: 20_000 });

  return { ...opening, stood };
}

describe.skipIf(!origin || !touchReady())("the phone's side drawers", () => {
  test("start to slide before their body is built, 390px wide", async () => {
    const context = await browser!.newContext({ viewport: { width: 390, height: 844 }, locale: "en-US", isMobile: true, hasTouch: true, serviceWorkers: "block" });
    const at = cookie.indexOf("=");

    await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
    await context.addInitScript(watchOpenings);

    try {
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);

      await page.goto(`${origin}/`, { waitUntil: "load" });
      // A press before the page hydrates opens nothing.
      await page.waitForFunction(
        () => (document.querySelector("#__nuxt") as (Element & { __vue_app__?: { $nuxt?: { isHydrating?: boolean } } }) | null)?.__vue_app__?.$nuxt?.isHydrating === false,
        null,
        { timeout: 30_000 }
      );
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: SLOWER });

      for (const drawer of DRAWERS) {
        for (let press = 0; press < PRESSES; press++) {
          const opening = await openOnce(page, drawer);

          const standing = drawer.kept && press > 0;

          expect({ drawer: drawer.name, press, stood: opening.stood }).toEqual({ drawer: drawer.name, press, stood: standing });
          if (!standing) expect({ drawer: drawer.name, press, bodyAfterSlide: opening.body > opening.slide }).toEqual({ drawer: drawer.name, press, bodyAfterSlide: true });
          expect(opening.slide).toBeGreaterThan(opening.press);
        }
      }
    } finally {
      await context.close();
    }
  }, 180_000);
});
