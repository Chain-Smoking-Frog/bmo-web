import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, Locator, Page } from "playwright-core";

// A unit's own picture (docs/web.md, 「Profile photos」 and 「System and organisation」, its chart): set in the unit's
// edit form on the chart by whoever edits the unit there, kept by the account service, read back at the address the unit
// carries, and deleted so the unit's mark stands again. Read at a desk's width and a phone's, by the finger on a phone.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ADMINISTRATOR = { name: "org-settings", password: "fixture-password-2666" };
const RUN = `${Date.now().toString(36)}-picture`;
// One grey pixel.
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg==", "base64");

let browser: Browser | null = null;
let cookie = "";
let team = 0;

async function administer<T>(path: string, method: string, body?: unknown): Promise<T> {
  const answer = await fetch(`${origin}${path}`, {
    method,
    headers: { cookie, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });

  expect({ path, ok: answer.ok }).toEqual({ path, ok: true });

  return (await answer.json().catch(() => null)) as T;
}

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ADMINISTRATOR) });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;

  const company = (await administer<{ id: number }>("/api/organization/units", "POST", { name: `company-${RUN}`, parent: null })).id;

  team = (await administer<{ id: number }>("/api/organization/units", "POST", { name: `team-${RUN}`, parent: company })).id;
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

async function standing(page: Page): Promise<void> {
  await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false, null, { timeout: 30_000 });
}

// A press where a person's hand lands: the element itself is what stands at its centre, nothing over it.
async function press(page: Page, target: Locator, phone: boolean): Promise<void> {
  await target.scrollIntoViewIfNeeded();

  const box = (await target.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const reached = await target.evaluate((one, [px, py]) => {
    const top = document.elementFromPoint(px!, py!);

    return top !== null && (one === top || one.contains(top));
  }, [x, y]);

  expect(reached).toBe(true);

  if (phone) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

describe.skipIf(!origin || !touchReady())("a unit's own picture", () => {
  for (const [width, height, phone] of [[1280, 900, false], [360, 780, true]] as const) {
    test(`is picked, saved, served and deleted in the unit's form, ${width}px wide`, async () => {
      const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, locale: "ko-KR", serviceWorkers: "block", reducedMotion: "reduce" });
      const at = cookie.indexOf("=");

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/organization?tab=unit-detail&unit=${team}`, { waitUntil: "load" });
        await standing(page);
        await page.locator(`[data-unit-chosen="${team}"]`).waitFor({ timeout: 20_000 });
        const edit = page.locator("[data-unit-edit]");
        const setting = page.getByRole("dialog").last().locator("[data-picture-setting='unit']");
        const discard = page.getByRole("button", { name: wording("common.action.discard"), exact: true });
        const pickFile = (): Promise<void> => setting.locator("input[type=file]").setInputFiles({ name: "unit.png", mimeType: "image/png", buffer: PIXEL });

        // Opened and closed untouched, the form goes at once; a picked picture let go is no change.
        await press(page, edit, phone);
        await setting.waitFor({ timeout: 10_000 });
        await page.keyboard.press("Escape");
        await setting.waitFor({ state: "detached", timeout: 10_000 });
        await press(page, edit, phone);
        await pickFile();
        await press(page, setting.getByRole("button", { name: wording("common.action.cancel"), exact: true }), phone);
        await page.keyboard.press("Escape");
        await setting.waitFor({ state: "detached", timeout: 10_000 });
        expect(await discard.count()).toBe(0);

        // A picked picture waiting unsaved asks before the form goes, and staying keeps it picked.
        await press(page, edit, phone);
        await pickFile();
        await page.keyboard.press("Escape");
        await discard.waitFor({ timeout: 10_000 });
        await page.keyboard.press("Escape");
        await discard.waitFor({ state: "detached", timeout: 10_000 });
        await setting.locator("[data-picture-save]").waitFor({ timeout: 10_000 });
        await press(page, setting.getByRole("button", { name: wording("common.action.cancel"), exact: true }), phone);

        // No picture stands: the unit stands as its mark, and there is nothing to delete.
        expect(await setting.locator("img").count()).toBe(0);
        expect(await setting.locator("[data-picture-clear]").count()).toBe(0);

        await pickFile();
        await press(page, setting.locator("[data-picture-save]"), phone);
        await page.getByText(wording("picture.message.saved")).waitFor({ timeout: 10_000 });

        // The unit is read again and carries its picture's address, which the face draws from and the console serves.
        const face = setting.locator("img").first();

        await face.waitFor({ timeout: 10_000 });

        const src = (await face.getAttribute("src"))!;

        expect(src).toMatch(new RegExp(`/api/organization/units/${team}/picture\\?v=\\d+$`));

        const served = await page.request.get(new URL(src, origin).href);

        expect({ status: served.status(), type: served.headers()["content-type"] }).toEqual({ status: 200, type: "image/png" });

        await press(page, setting.locator("[data-picture-clear]"), phone);
        await page.getByText(wording("picture.message.removed")).waitFor({ timeout: 10_000 });
        await setting.locator("[data-picture-clear]").waitFor({ state: "detached", timeout: 10_000 });
        expect(await setting.locator("img").count()).toBe(0);
        expect((await page.request.get(`${origin}/api/organization/units/${team}/picture`)).status()).toBe(404);

        // Nothing runs past the screen's edge sideways.
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      } finally {
        await context.close();
      }
    }, 90_000);
  }
});
