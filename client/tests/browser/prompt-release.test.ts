import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, BrowserContext, Locator, Page } from "playwright-core";

// Whether a prompt follows the release (docs/web.md, 「A prompt that follows the release」 and the base prompts tab): the
// roles table and a role's dialog mark the role prompt and each provider prompt, the base prompts tab marks each base
// prompt, and a person's own text that differs from the release's is put back from its mark, asked first, by the
// route's own body. It drives the console tests/support/browser-console.ts stands up and serves the agency's answers
// through the page's own routes; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "prompt-release", password: "fixture-password-4592" };

let browser: Browser | null = null;
let cookie = "";

// What `read` answers once it holds, read again until it does or the time is up.
async function until<T>(read: () => Promise<T>, holds: (value: T) => boolean, ms = 10_000): Promise<T> {
  const end = Date.now() + ms;
  let value = await read();

  while (!holds(value) && Date.now() < end) {
    await new Promise((done) => setTimeout(done, 50));
    value = await read();
  }

  return value;
}

async function signedIn(width: number, height: number, phone: boolean): Promise<BrowserContext> {
  const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

  return context;
}

// A press as the reader makes it: a finger on a phone, the mouse elsewhere; the control stands wholly on the screen
// and at least as tall as a finger's reach before it is pressed.
async function press(target: Locator, phone: boolean): Promise<void> {
  await target.scrollIntoViewIfNeeded();

  const box = (await target.boundingBox())!;
  const viewport = target.page().viewportSize()!;

  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
  expect(box.height).toBeGreaterThanOrEqual(28);
  if (phone) await target.tap();
  else await target.click();
}

// The way through the question a dialog asks before what was written in it is thrown away.
function discard(page: Page): Locator {
  return page.getByRole("button", { name: wording("common.action.discard"), exact: true });
}

// The confirmation the put-back asks, gone through under its own verb and gone before the next key.
async function confirmPutBack(page: Page, phone: boolean): Promise<void> {
  const question = page.getByRole("dialog").filter({ hasText: wording("agents.message.follow_release_confirm") });

  await question.waitFor({ timeout: 10_000 });
  await press(question.getByRole("button", { name: wording("agents.action.follow_release"), exact: true }), phone);
  await question.waitFor({ state: "detached", timeout: 10_000 });
}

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

describe.skipIf(!origin || !touchReady())("a prompt that follows the release", () => {
  for (const [width, height, phone] of [[1280, 900, false], [360, 780, true]] as const) {
    test(`is marked on a role and its provider prompts, and a person's own one is put back from its mark, ${width}px wide`, async () => {
      const context = await signedIn(width, height, phone);
      // A role whose own prompt and one provider prompt are a person's own, differing from the release, and whose
      // other provider prompt follows it.
      let role = {
        name: "worker", label: "Worker", description: null, prompt: "own-text", providerPrompts: { "claude-code": "own-provider-text", codex: "release-provider-text" },
        promptFollowsRelease: false, promptDiffersFromRelease: true, providerPromptsFollowing: ["codex"], providerPromptsDiffering: ["claude-code"],
        bundles: [], skills: null, line: "worker", agents: [], roads: [], maxConcurrent: 1, running: 0, waiting: 0, provider: "claude-code", waitingFor: null
      };
      const view = () => ({ roles: [role], bundles: [], skills: [], lines: ["worker"] });
      const sent: unknown[] = [];

      await context.route(/\/api\/roles$/, (route) => route.fulfill({ json: view() }));
      await context.route(/\/api\/roles\/worker\/sessions/, (route) => route.fulfill({ json: { items: [], more: false } }));
      await context.route(/\/api\/roles\/worker$/, async (route) => {
        const body = route.request().postDataJSON() as Record<string, unknown>;

        sent.push(body);
        if (body.promptFollowsRelease === true) role = { ...role, prompt: "release-text", promptFollowsRelease: true, promptDiffersFromRelease: false };
        if (Array.isArray(body.providerPromptsFollowRelease)) {
          role = {
            ...role,
            providerPrompts: { ...role.providerPrompts, "claude-code": "release-provider-text-b" },
            providerPromptsFollowing: ["claude-code", "codex"],
            providerPromptsDiffering: []
          };
        }

        return await route.fulfill({ json: role });
      });

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/organization?company=platform&tab=roles`, { waitUntil: "load" });
        await page.locator("#setting-role-worker").waitFor({ timeout: 15_000 });

        // The row marks the role prompt as a person's own that differs, and counts the provider prompt that is one.
        const row = page.locator('[data-organization-section="roles"] [data-settings-table] tbody tr').filter({ has: page.locator("#setting-role-worker") });

        expect(await row.locator("[data-release-standing]").getAttribute("data-release-standing")).toBe("own-differs");
        expect(await row.locator("[data-release-standing]").innerText()).toBe(wording("agents.label.release_own_differs"));
        expect(await row.locator("[data-provider-prompts-own]").innerText()).toBe(wording("agents.label.provider_prompts_own", { n: "1" }));
        // The table only marks; the way back stands in the dialog.
        expect(await row.locator("[data-release-put-back]").count()).toBe(0);

        await press(row.locator("[data-row-settings]"), phone);

        const prompt = page.locator("[data-role-prompt-release]");
        const own = page.locator('[data-provider-prompt-release="claude-code"]');
        const following = page.locator('[data-provider-prompt-release="codex"]');

        const promptTab = page.getByRole("tab", { name: wording("common.label.tab_prompt"), exact: true });

        await promptTab.click({ timeout: 10_000 });
        await prompt.waitFor({ timeout: 10_000 });
        expect(await prompt.getAttribute("data-release-standing")).toBe("own-differs");
        expect(await own.getAttribute("data-release-standing")).toBe("own-differs");
        expect(await following.getAttribute("data-release-standing")).toBe("follows");
        expect(await following.innerText()).toBe(wording("agents.label.release_follows"));
        // A prompt that follows the release offers no way back to it.
        expect(await following.locator("[data-release-put-back]").count()).toBe(0);

        // The role prompt put back: asked first, sent as the release's follow alone, and the box takes the release's text.
        await press(prompt.locator("[data-release-put-back]"), phone);
        await confirmPutBack(page, phone);
        expect(await until(async () => sent.length, (count) => count === 1)).toBe(1);
        expect(sent[0]).toEqual({ promptFollowsRelease: true });
        expect(await until(async () => await prompt.getAttribute("data-release-standing"), (standing) => standing === "follows")).toBe("follows");
        const promptBox = page.getByRole("textbox", { name: wording("agents.label.role_prompt"), exact: true });

        expect(await promptBox.inputValue()).toBe("release-text");

        // A form nobody wrote in takes the role as it then stands, so it closes asking nothing.
        await page.keyboard.press("Escape");
        await prompt.waitFor({ state: "detached", timeout: 10_000 });
        expect(await discard(page).count()).toBe(0);

        // One provider prompt put back names that provider alone, and a form being written keeps what was written.
        await press(row.locator("[data-row-settings]"), phone);
        await promptTab.click();
        await promptBox.fill("release-text written");
        await press(own.locator("[data-release-put-back]"), phone);
        await confirmPutBack(page, phone);
        expect(await until(async () => sent.length, (count) => count === 2)).toBe(2);
        expect(sent[1]).toEqual({ providerPromptsFollowRelease: ["claude-code"] });
        expect(await until(async () => await own.getAttribute("data-release-standing"), (standing) => standing === "follows")).toBe("follows");
        expect(await page.locator('[data-provider-prompt="claude-code"]').inputValue()).toBe("release-provider-text-b");
        expect(await promptBox.inputValue()).toBe("release-text written");

        // What was written is asked about before it is thrown away.
        await page.keyboard.press("Escape");
        await discard(page).waitFor({ timeout: 10_000 });
        await press(discard(page), phone);
        await prompt.waitFor({ state: "detached", timeout: 10_000 });

        // The page itself never scrolls sideways.
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
      } finally {
        await context.close();
      }
    }, 90_000);

    test(`stand the base prompts with their lengths and their marks, a person's own one put back by the follow, ${width}px wide`, async () => {
      const context = await signedIn(width, height, phone);
      let prompts = [
        { name: "dsh", label: "dsh harness", text: "own text", characters: 1_234, followsRelease: false, differsFromRelease: true },
        { name: "base-b", label: "Base B", text: "release text", characters: 12, followsRelease: true, differsFromRelease: false },
        // One the agency refuses to put back, as it does where its release gives no seed.
        { name: "base-c", label: "Base C", text: "own text c", characters: 10, followsRelease: false, differsFromRelease: true }
      ];
      const sent: { name: string; body: unknown }[] = [];

      await context.route(/\/api\/base-prompts$/, (route) => route.fulfill({ json: { prompts } }));
      await context.route(/\/api\/base-prompts\/[^/]+$/, async (route) => {
        const name = decodeURIComponent(new URL(route.request().url()).pathname.split("/").pop()!);

        sent.push({ name, body: route.request().postDataJSON() });
        if (name === "base-c") return await route.fulfill({ status: 400, json: { statusCode: 400, message: "refused-by-agency", data: { field: "action" } } });
        prompts = prompts.map((one) => (one.name === name ? { ...one, text: "release text b", characters: 14, followsRelease: true, differsFromRelease: false } : one));

        return await route.fulfill({ json: { prompts } });
      });

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/organization?company=platform&tab=base-prompts`, { waitUntil: "load" });
        await page.locator('[data-base-prompt="dsh"]').waitFor({ timeout: 15_000 });

        const rowOf = (name: string) => page.locator('[data-organization-section="base-prompts"] [data-settings-table] tbody tr').filter({ has: page.locator(`[data-base-prompt="${name}"]`) });
        const first = rowOf("dsh");

        expect(await first.innerText()).toContain(`1,234${wording("agents.label.characters_unit")}`);
        expect(await first.locator("[data-release-standing]").getAttribute("data-release-standing")).toBe("own-differs");
        expect(await rowOf("base-b").locator("[data-release-standing]").getAttribute("data-release-standing")).toBe("follows");
        // The marks alone stand in the cells; the way back stands in the row's more-menu, for a person's own text alone.
        expect(await page.locator('[data-organization-section="base-prompts"] [data-settings-table] [data-release-put-back]').count()).toBe(0);
        await press(page.locator('[data-base-prompt-menu="base-b"]'), phone);
        await page.getByRole("menuitem", { name: wording("common.action.open"), exact: true }).waitFor({ timeout: 10_000 });
        expect(await page.getByRole("menuitem", { name: wording("agents.action.follow_release"), exact: true }).count()).toBe(0);
        await page.keyboard.press("Escape");
        await page.getByRole("menuitem").first().waitFor({ state: "detached", timeout: 10_000 });

        // A put-back the agency refuses is told in the message pill and leaves the mark as it stood.
        await press(page.locator('[data-base-prompt-menu="base-c"]'), phone);
        await press(page.getByRole("menuitem", { name: wording("agents.action.follow_release"), exact: true }), phone);
        await confirmPutBack(page, phone);
        await page.getByText(wording("common.error.not_saved_named", { name: "Base C" })).first().waitFor({ timeout: 10_000 });
        expect(sent).toEqual([{ name: "base-c", body: { action: "follow" } }]);
        expect(await rowOf("base-c").locator("[data-release-standing]").getAttribute("data-release-standing")).toBe("own-differs");
        sent.length = 0;

        // Its text opens from its name, with its mark and its way back.
        await press(page.locator('[data-base-prompt="dsh"]'), phone);
        await page.locator("[data-base-prompt-text]").waitFor({ timeout: 10_000 });
        expect(await page.locator("[data-base-prompt-text]").innerText()).toBe("own text");

        await press(page.locator("[data-base-prompt-release] [data-release-put-back]"), phone);
        await confirmPutBack(page, phone);
        expect(await until(async () => sent.length, (count) => count === 1)).toBe(1);
        expect(sent[0]).toEqual({ name: "dsh", body: { action: "follow" } });
        expect(await until(async () => await page.locator("[data-base-prompt-text]").innerText(), (text) => text === "release text b")).toBe("release text b");
        expect(await page.locator("[data-base-prompt-release]").getAttribute("data-release-standing")).toBe("follows");
        // The table took the same answer, and the dialog, holding nothing written, closes asking nothing.
        expect(await first.locator("[data-release-standing]").getAttribute("data-release-standing")).toBe("follows");
        await page.keyboard.press("Escape");
        await page.locator("[data-base-prompt-text]").waitFor({ state: "detached", timeout: 10_000 });
        expect(await discard(page).count()).toBe(0);

        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
      } finally {
        await context.close();
      }
    }, 90_000);
  }
});
