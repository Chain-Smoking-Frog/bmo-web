import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, Locator } from "playwright-core";

// A reader's agent resting at its provider's peak hours on their own agents (docs/web.md, 「What each agent is doing
// now」): the switch in its settings, the mark with when it is free, and the press that works it now, each as the browser
// draws it on a phone and a desk. It drives the console tests/support/browser-console.ts stands up, its peak rests and
// writes stood in by this file.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "own-agents", password: "fixture-password-4114" };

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

// Whether the element stands whole across the viewport's width with nothing over its centre, and cuts none of its words.
async function reached(element: Locator): Promise<boolean> {
  await element.scrollIntoViewIfNeeded();

  return await element.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);

    return rect.width > 0 && rect.left >= 0 && rect.right <= innerWidth && node.scrollWidth <= node.clientWidth + 1 && hit !== null && node.contains(hit);
  });
}

describe.skipIf(!origin || !touchReady())("an agent's peak rest", () => {
  for (const [width, height, phone] of [[360, 780, true], [1280, 900, false]] as const) {
    test(`is switched, said with its end and worked through, ${width}px wide`, async () => {
      const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, locale: "ko-KR", serviceWorkers: "block", reducedMotion: "reduce" });
      const at = cookie.indexOf("=");

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

      const own = (await (await context.request.get(`${origin}/api/account/own-agents`)).json()) as { roles: { role: string; agents: { name: string }[] }[] };
      const worker = own.roles.find((role) => role.role === "worker")!.agents[0]!.name;
      let until: Record<string, number> = { [worker]: Math.floor(Date.now() / 1000) + 3_600 };
      const written: unknown[] = [];

      await context.route(/\/api\/peak-rest$/, (route) => route.fulfill({ json: { until } }));
      await context.route(/\/api\/account\/own-agents\/[^/]+$/, async (route) => {
        if (route.request().method() !== "PATCH") return await route.fallback();

        const body = route.request().postDataJSON() as { peakWork?: boolean };

        written.push(body);
        if (body.peakWork === true) until = {};

        await route.fulfill({ json: { ok: true } });
      });

      try {
        const page = await context.newPage();
        const press = async (control: Locator): Promise<void> => (phone ? await control.tap() : await control.click());

        await page.goto(`${origin}/organization?company=me&tab=agents`, { waitUntil: "load" });

        const row = page.locator(`tr:has([data-own-agent="${worker}"])`);
        const resting = row.locator('[data-agent-state="resting"]');

        await resting.waitFor({ timeout: 30_000 });

        const mark = resting.locator("[data-rest-words]");

        expect(await mark.innerText()).toMatch(new RegExp(`^${wording("live.label.agent_peak_resting", { until: "(\\d{2}-\\d{2} )?\\d{2}:\\d{2}" })}$`));
        expect(await reached(mark)).toBe(true);

        // The switch stands off in the agent's settings and is saved with them.
        await press(row.locator("[data-row-settings]"));

        const dialog = page.getByRole("dialog").filter({ has: page.locator("[data-road-dialog]") });
        const toggle = dialog.getByRole("switch", { name: wording("own_agents.label.peak_rest") });

        await toggle.waitFor({ timeout: 10_000 });
        await expect(toggle.getAttribute("aria-checked")).resolves.toBe("false");
        // Changed, leaving asks and Back on the question keeps the change; changed back, it closes without asking.
        const ask = page.getByRole("button", { name: wording("common.action.discard"), exact: true });
        const cancel = dialog.getByRole("button", { name: wording("common.action.cancel"), exact: true });

        await press(toggle);
        await press(cancel);
        await ask.waitFor({ timeout: 10_000 });
        await page.goBack();
        await ask.waitFor({ state: "detached", timeout: 10_000 });
        await expect(toggle.getAttribute("aria-checked")).resolves.toBe("true");
        await press(toggle);
        await press(cancel);
        await dialog.waitFor({ state: "detached", timeout: 10_000 });
        expect(await ask.count()).toBe(0);

        await press(row.locator("[data-row-settings]"));
        await toggle.waitFor({ timeout: 10_000 });
        await press(toggle);
        await press(dialog.getByRole("button", { name: wording("common.action.save"), exact: true }));
        await dialog.waitFor({ state: "detached", timeout: 10_000 });
        expect(written).toEqual([{ peakRest: true }]);

        // Working it now is written, and the mark goes as the rests are read again.
        const work = row.getByRole("button", { name: wording("own_agents.action.work_now") });

        expect(await reached(work)).toBe(true);
        await press(work);
        await resting.waitFor({ state: "detached", timeout: 10_000 });
        expect(written.at(-1)).toEqual({ peakWork: true });
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
