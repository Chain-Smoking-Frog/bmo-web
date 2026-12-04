import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wordingIn } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, Locator, Page } from "playwright-core";

// The TODO panel's edge at a desktop width (docs/web.md, 「Width and folding」): the shared splitter laid over the
// panel's own leading border, so the boundary is that one border in the border colour, lit while it is dragged; and
// the panel's width follows the pointer over a frame standing beside it, the drag ending where the button is let go
// over that frame. At a phone's width neither it nor the sidebar's edge stands. The look under hover and keyboard
// focus is the shared handle's own and is checked where the sidebar's edge is (sidebar-edge.test.ts).
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "sidebar-sections", password: "fixture-password-3051" };
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 360, height: 780 };
const LABEL = wordingIn("ko")("todo.aria.panel_width");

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

async function desktopPage(scheme: Scheme): Promise<Page> {
  const context = await browser!.newContext({ viewport: DESKTOP, colorScheme: scheme, serviceWorkers: "block", reducedMotion: "reduce" });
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

// What the edge draws, beside the panel's own leading border and the border colour as the page resolves it.
async function drawn(edge: Locator) {
  return await edge.evaluate((handle) => {
    const panel = handle.closest("aside") as HTMLElement;
    const probe = document.createElement("div");

    probe.className = "border-default border";
    document.body.append(probe);

    const border = getComputedStyle(probe).borderTopColor;

    probe.remove();

    const style = getComputedStyle(panel);

    return {
      left: handle.getBoundingClientRect().left,
      width: handle.getBoundingClientRect().width,
      line: getComputedStyle(handle, "::before").backgroundColor,
      state: handle.dataset.state,
      border,
      panelLeft: panel.getBoundingClientRect().left,
      panelBorder: style.borderInlineStartWidth,
      panelColour: style.borderInlineStartColor
    };
  });
}

describe.skipIf(!origin || !touchReady())("the TODO panel's edge at a desktop width", () => {
  for (const scheme of ["light", "dark"] as const) {
    test(`is the panel's own border in ${scheme}, one line in the border colour, lit while dragged`, async () => {
      const page = await desktopPage(scheme);

      try {
        const edge = page.getByRole("separator", { name: LABEL });

        await edge.waitFor({ timeout: 20_000 });

        const rest = await drawn(edge);

        expect(rest.width).toBe(1);
        expect(rest.left).toBe(rest.panelLeft);
        expect(rest.panelBorder).toBe("1px");
        expect(rest.panelColour).toBe(rest.border);
        expect(rest.line).toBe(rest.border);

        const box = (await edge.boundingBox())!;

        await page.mouse.move(box.x + 0.5, box.y + box.height / 2);
        await page.mouse.down();

        const dragged = await drawn(edge);

        await page.mouse.up();

        expect(dragged.state).toBe("drag");
        expect(dragged.line).not.toBe(rest.border);
        expect((await drawn(edge)).line).toBe(rest.border);
      } finally {
        await page.context().close();
      }
    }, 60_000);
  }

  test("follows the mouse over a frame beside it, and stops where the button is let go over that frame", async () => {
    const page = await desktopPage("light");

    try {
      const edge = page.getByRole("separator", { name: LABEL });

      await edge.waitFor({ timeout: 20_000 });

      const panel = edge.locator("xpath=ancestor::aside[1]");
      const at = (await edge.boundingBox())!;
      const y = at.y + at.height / 2;
      const start = (await panel.boundingBox())!.width;

      await page.evaluate(
        ([from, to]) => {
          const frame = document.createElement("iframe");

          frame.id = "beside";
          frame.srcdoc = "<!doctype html><body style='margin:0;height:100vh'></body>";
          frame.style.cssText = `position:fixed;top:0;left:${from}px;width:${to - from}px;height:100vh;border:0;z-index:40`;
          document.body.append(frame);
        },
        [Math.floor(at.x - 400), Math.floor(at.x - 12)] as [number, number]
      );
      await page.frameLocator("#beside").locator("body").waitFor();

      await page.mouse.move(at.x + 0.5, y);
      await page.mouse.down();

      for (let step = 1; step <= 6; step += 1) await page.mouse.move(at.x + 0.5 - step * 20, y);

      expect(Math.abs((await panel.boundingBox())!.width - (start + 120))).toBeLessThan(1);

      await page.mouse.up();

      const kept = (await panel.boundingBox())!.width;

      expect(await page.evaluate(([x, py]) => document.elementFromPoint(x!, py!)?.tagName.toLowerCase(), [at.x - 200, y])).toBe("iframe");

      await page.mouse.move(at.x - 300, y, { steps: 4 });
      expect((await panel.boundingBox())!.width).toBe(kept);
    } finally {
      await page.context().close();
    }
  }, 60_000);
});

// At a phone's width the panel and the sidebar each stand as a drawer, so neither shell edge stands on the page.
describe.skipIf(!origin || !touchReady())("the shell's edges at a phone's width", () => {
  test("stand nowhere", async () => {
    const context = await browser!.newContext({ viewport: PHONE, hasTouch: true, isMobile: true, serviceWorkers: "block", reducedMotion: "reduce" });
    const at = cookie.indexOf("=");

    await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

    try {
      const page = await context.newPage();

      await page.goto(`${origin}/`, { waitUntil: "load" });
      await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false, null, { timeout: 30_000 });

      for (const label of [LABEL, wordingIn("ko")("app.aria.sidebar_width")]) {
        expect(await page.getByRole("separator", { name: label }).isVisible()).toBe(false);
      }
    } finally {
      await context.close();
    }
  }, 60_000);
});
