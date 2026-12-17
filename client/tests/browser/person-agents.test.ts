import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, Page } from "playwright-core";

// One person's agents tab on the people tab, the administrator's alone (docs/web.md, 「System and organisation」, the
// people tab), at a desk's width and a phone's: the supervisors filed under the person's account stand in one table
// that fits its panel, each saying what it is doing now, a working one's log a press of its cell away; a supervisor the
// deployment seeded offers its removal disabled with why, and another is removed, asked first. It drives the console
// tests/support/browser-console.ts stands up, whose agency files three supervisors under the person, one seeded and one
// to remove at each width; the stream's picture is answered by the test. The suite stands up no console, so there it
// skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ADMINISTRATOR = { name: "person-agents", password: "fixture-password-3370" };
const SUBJECT = "person-agents-subject";
const RUN = Date.now().toString(36);

let browser: Browser | null = null;
let cookie = "";
let company = 0;
let administrator = "";
let subject = "";

async function administer<T>(path: string, method: string, body?: unknown): Promise<T> {
  const answer = await fetch(`${origin}${path}`, { method, headers: { cookie, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

  expect({ path, ok: answer.ok }).toMatchObject({ path, ok: true });

  return (answer.status === 204 ? null : await answer.json().catch(() => null)) as T;
}

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ADMINISTRATOR) });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;

  // A company of this run's holding the person; the administrator reaches its people as one of its heads.
  const users = await administer<{ user: string; name: string }[]>("/api/users", "GET");

  administrator = users.find((one) => one.name === ADMINISTRATOR.name)!.user;
  subject = users.find((one) => one.name === SUBJECT)!.user;
  company = (await administer<{ id: number }>("/api/organization/units", "POST", { name: `agents-company-${RUN}`, parent: null })).id;
  await administer(`/api/organization/units/${company}/heads/${encodeURIComponent(administrator)}`, "PUT");
  await administer(`/api/organization/users/${encodeURIComponent(subject)}/unit`, "PUT", { unit: company });
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  if (administrator !== "" && company !== 0) await administer(`/api/organization/units/${company}/heads/${encodeURIComponent(administrator)}`, "DELETE").catch(() => null);
  await browser?.close();
}, BROWSER_HOOK_MS);

// The row's menu opened by a hand.
async function menuOf(page: Page, name: string, phone: boolean): Promise<void> {
  const button = page.locator(`tr:has([data-person-agent='${name}']) [data-person-agent-menu]`);

  await button.scrollIntoViewIfNeeded();
  if (phone) await button.tap();
  else await button.click();
  await page.getByRole("menuitem").first().waitFor({ timeout: 10_000 });
}

describe.skipIf(!origin || !touchReady())("one person's agents tab", () => {
  for (const [width, height, phone] of [[1280, 900, false], [360, 780, true]] as const) {
    test(`stands the person's supervisors with what they do and removes one, ${width}px wide`, async () => {
      const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, locale: "ko-KR", serviceWorkers: "block", reducedMotion: "reduce" });
      const at = cookie.indexOf("=");
      const spare = `subject-spare-${width}`;
      const rooms = (await (await fetch(`${origin}/api/rooms`, { headers: { cookie } })).json()) as { chatId: number; title: string }[];
      const now = Math.floor(Date.now() / 1000);
      // The person's seeded supervisor answering in the first room.
      const live = { at: now, compacting: [], rounds: [{ chatId: rooms[0]!.chatId, since: now - 75, messages: 1, instructions: 0, speaker: { id: null, name: "subject-seeded" } }] };

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
      await context.route(/\/api\/events(\?.*)?$/, (route) =>
        route.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: `retry: 60000\nevent: live\ndata: ${JSON.stringify(live)}\n\n` })
      );

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/organization?tab=people&company=${company}&user=${subject}&pane=agents`, { waitUntil: "load" });

        const table = page.locator("[data-person-agents-table]");
        const row = (name: string) => table.locator(`tr:has([data-person-agent='${name}'])`);

        await row(spare).waitFor({ timeout: 30_000 });
        expect(await row("subject-seeded").count()).toBe(1);

        // The table fits its panel and the screen scrolls nothing sideways.
        await page.waitForFunction(() => document.querySelector("[data-person-agents-table][data-laid-out]") !== null, undefined, { timeout: 10_000 });
        expect(await table.evaluate((box) => box.scrollWidth - box.clientWidth)).toBe(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

        // The seeded supervisor reads its turn and the room it answers in; a press of its cell opens its log.
        const working = row("subject-seeded").locator("[data-agent-state='working']");

        await working.waitFor({ timeout: 15_000 });
        expect(await working.innerText()).toContain(wording("live.label.answering", { rooms: rooms[0]!.title }));
        if (phone) await working.tap();
        else await working.click();

        const log = page.getByRole("dialog").filter({ has: page.locator("[data-log-head]") });

        await log.waitFor({ timeout: 15_000 });
        await page.keyboard.press("Escape");
        await log.waitFor({ state: "detached", timeout: 15_000 });

        // The seeded supervisor's removal stands disabled, saying why.
        await menuOf(page, "subject-seeded", phone);

        const kept = page.getByRole("menuitem").filter({ hasText: wording("common.action.delete") });

        expect(await kept.evaluate((item) => item.hasAttribute("data-disabled") || item.getAttribute("aria-disabled") === "true")).toBe(true);
        expect(await kept.innerText()).toContain(wording("agents.message.supervisor_seeded"));
        await page.keyboard.press("Escape");
        await page.getByRole("menu").waitFor({ state: "detached", timeout: 10_000 });

        // Another is removed once the question is answered, and leaves the table.
        await menuOf(page, spare, phone);

        const remove = page.getByRole("menuitem").filter({ hasText: wording("common.action.delete") });

        if (phone) await remove.tap();
        else await remove.click();

        const question = page.getByRole("alertdialog").or(page.getByRole("dialog")).filter({ hasText: wording("agents.message.supervisor_delete_takes") });

        await question.waitFor({ timeout: 10_000 });

        const confirm = question.getByRole("button", { name: wording("common.action.delete") });

        if (phone) await confirm.tap();
        else await confirm.click();
        await row(spare).waitFor({ state: "detached", timeout: 15_000 });
        expect(await row("subject-seeded").count()).toBe(1);
        expect(await page.locator("[data-person-agents-failure]").count()).toBe(0);
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
