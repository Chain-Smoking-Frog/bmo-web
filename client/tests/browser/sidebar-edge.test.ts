import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wordingIn } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, fingerOn, touchReady } from "./touch";

import type { Browser, Locator, Page } from "playwright-core";

// The shell sidebar's edge at a desktop width (docs/web.md, 「Sidebar」): it is the shared splitter, its one line the
// only line between the sidebar and the page in light and dark alike, kept as it is under a hovering pointer, its
// grab room lit when the keyboard holds it and its line lit while dragged; and its width follows the pointer over a frame standing beside it, the
// way a unit's screen stands there, with the drag ending where the button is let go over that frame. The arrow keys
// and a finger move it too.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "sidebar-sections", password: "fixture-password-3051" };
const DESKTOP = { width: 1440, height: 900 };
const LABEL = wordingIn("ko")("app.aria.sidebar_width");

let browser: Browser | null = null;
let cookie = "";

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const answer = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ACCOUNT) });

  expect(answer.ok).toBe(true);
  cookie = answer.headers.get("set-cookie")!.split(";")[0]!;
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

type Scheme = "light" | "dark";

async function desktopPage(options: { hasTouch?: boolean; scheme?: Scheme } = {}): Promise<Page> {
  const scheme = options.scheme ?? "light";
  const context = await browser!.newContext({
    viewport: DESKTOP,
    colorScheme: scheme,
    serviceWorkers: "block",
    reducedMotion: "reduce",
    hasTouch: options.hasTouch ?? false
  });
  const at = cookie.indexOf("=");

  await context.addCookies([
    { name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! },
    { name: "nuxt-color-mode", value: scheme, url: origin! }
  ]);

  const page = await context.newPage();

  await page.goto(`${origin}/`, { waitUntil: "load" });
  await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false, null, { timeout: 30_000 });

  return page;
}

// The width the sidebar stands at, as drawn: the region just before its edge.
async function sidebarWidth(handle: Locator): Promise<number> {
  return await handle.evaluate((edge) => (edge.previousElementSibling as HTMLElement).getBoundingClientRect().width);
}

// A frame over the whole page beside the edge, clear of the edge's own grab room, standing where a unit's screen
// would: what the pointer moves over once it leaves the edge.
async function frameBeside(page: Page, handle: Locator): Promise<void> {
  const box = (await handle.boundingBox())!;

  await page.evaluate((left) => {
    const frame = document.createElement("iframe");

    frame.id = "beside";
    frame.srcdoc = "<!doctype html><html><body style='margin:0;height:100vh'></body></html>";
    frame.style.cssText = `position:fixed;top:0;bottom:0;left:${left}px;right:0;width:auto;height:100vh;border:0;z-index:40`;
    document.body.append(frame);
  }, Math.ceil(box.x + 8));
}

describe.skipIf(!origin || !touchReady())("the sidebar's edge at a desktop width", () => {
  for (const scheme of ["light", "dark"] as const) {
    test(`is one line in the border colour in ${scheme}, unchanged under a hovering pointer, its grab room lit by the keyboard and its line lit while dragged`, async () => {
      const page = await desktopPage({ scheme });

      try {
        const handle = page.getByRole("separator", { name: LABEL });

        await handle.waitFor({ timeout: 20_000 });

        const look = () =>
          handle.evaluate((edge) => {
            const probe = document.createElement("div");

            probe.className = "border-default border";
            document.body.append(probe);

            const border = getComputedStyle(probe).borderTopColor;

            probe.remove();

            return {
              dark: document.documentElement.classList.contains("dark"),
              width: edge.getBoundingClientRect().width,
              line: getComputedStyle(edge, "::before").backgroundColor,
              room: getComputedStyle(edge, "::after").backgroundColor,
              border,
              sidebarEdge: getComputedStyle(edge.previousElementSibling as HTMLElement).borderInlineEndWidth,
              cursor: getComputedStyle(edge).cursor,
              state: edge.dataset.state
            };
          });

        const rest = await look();

        expect(rest.dark).toBe(scheme === "dark");
        expect(rest.width).toBe(1);
        expect(rest.line).toBe(rest.border);
        expect(rest.sidebarEdge).toBe("0px");
        expect(rest.cursor).toBe("col-resize");

        const box = (await handle.boundingBox())!;

        await page.mouse.move(box.x + 0.5, box.y + box.height / 2);

        const hovered = await look();

        expect(hovered.line).toBe(rest.line);
        expect(hovered.room).toBe(rest.room);

        await page.mouse.down();

        const dragged = await look();

        await page.mouse.up();

        expect(dragged.state).toBe("drag");
        expect(dragged.line).not.toBe(rest.border);

        await page.mouse.move(box.x + 400, box.y + box.height / 2);
        await handle.evaluate((edge) => (edge as HTMLElement).blur());
        await page.keyboard.press("Tab");
        await handle.focus();

        const focused = await look();

        expect(focused.room).not.toBe(rest.room);
      } finally {
        await page.context().close();
      }
    }, 60_000);
  }

  test("follows the mouse over a frame beside it, and stops where the button is let go over that frame", async () => {
    const page = await desktopPage();

    try {
      const handle = page.getByRole("separator", { name: LABEL });

      await handle.waitFor({ timeout: 20_000 });
      await frameBeside(page, handle);

      const before = await sidebarWidth(handle);
      const box = (await handle.boundingBox())!;
      const y = box.y + box.height / 2;

      await page.mouse.move(box.x + 0.5, y);
      await page.mouse.down();
      await page.mouse.move(box.x + 60.5, y, { steps: 6 });
      await page.mouse.move(box.x + 160.5, y, { steps: 10 });

      expect(Math.abs((await sidebarWidth(handle)) - (before + 160))).toBeLessThanOrEqual(2);

      await page.mouse.up();
      await page.mouse.move(box.x + 260.5, y, { steps: 5 });

      expect(Math.abs((await sidebarWidth(handle)) - (before + 160))).toBeLessThanOrEqual(2);
      expect(await handle.getAttribute("data-state")).toBe("inactive");
    } finally {
      await page.context().close();
    }
  }, 60_000);

  test("moves one step for an arrow key once the keyboard holds it, with its grab room lit", async () => {
    const page = await desktopPage();

    try {
      const handle = page.getByRole("separator", { name: LABEL });

      await handle.waitFor({ timeout: 20_000 });

      const before = await sidebarWidth(handle);

      await handle.focus();
      await page.keyboard.press("ArrowRight");

      expect(Math.abs((await sidebarWidth(handle)) - (before + 16))).toBeLessThanOrEqual(1);

      await page.keyboard.press("ArrowLeft");

      expect(Math.abs((await sidebarWidth(handle)) - before)).toBeLessThanOrEqual(1);
    } finally {
      await page.context().close();
    }
  }, 60_000);

  test("follows a finger over a frame beside it", async () => {
    const page = await desktopPage({ hasTouch: true });

    try {
      const handle = page.getByRole("separator", { name: LABEL });

      await handle.waitFor({ timeout: 20_000 });
      await frameBeside(page, handle);

      const before = await sidebarWidth(handle);
      const box = (await handle.boundingBox())!;
      const y = Math.round(box.y + box.height / 2);
      const finger = await fingerOn(page);

      await finger.swipe({ x: Math.round(box.x), y }, { x: Math.round(box.x) + 120, y }, { steps: 12 });

      expect(Math.abs((await sidebarWidth(handle)) - (before + 120))).toBeLessThanOrEqual(3);
    } finally {
      await page.context().close();
    }
  }, 60_000);
});
