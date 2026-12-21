import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, BrowserContext, Locator, Page } from "playwright-core";

// The room open dialog opens a console room with the people and agents chosen in it (docs/web.md, the room screen's
// section on opening a room and letting people in), on a desk's width and a phone's alike: its one picker lists the
// reader's company and the agents they may name, each person with their picture or letter and their organisation and
// each agent with the word for an agent, the reader's own BMO standing chosen; one press sends the whole choice, and
// the people the room could not let in are named in a notice. It drives the console tests/support/browser-console.ts
// stands up, the roads the dialog reads answered by the page, and skips where no console stands.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "room-writer", password: "fixture-password-2401" };
const RECORD_CHAT = -9_000_000_000_099;

const WIDE = { width: 1280, height: 800 };
const PHONE = { width: 360, height: 740 };

const PEOPLE = [
  { user: "71", name: "person-a", organization: "team-a", jobTitle: "", picture: null },
  { user: "72", name: "person-a", organization: "team-b", jobTitle: "", picture: null }
];
const AGENTS = [{ name: "agent-a", label: "Agent A", chosen: true, fixed: true }];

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

async function contextFor(size: { width: number; height: number }): Promise<BrowserContext> {
  const phone = size.width < 640;
  const context = await browser!.newContext({ viewport: size, hasTouch: phone, isMobile: phone, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

  return context;
}

// A finger taps where a pointer clicks.
async function press(target: Locator, phone: boolean): Promise<void> {
  if (phone) await target.tap();
  else await target.click();
}

// The dialog, opened from the new chat button, which answers only once the page has hydrated; a phone's drawer is
// opened first.
async function openedDialog(page: Page, phone: boolean) {
  await page.goto(`${origin}/`, { waitUntil: "load" });

  const button = page.locator("[data-new-chat]:visible");
  const dialog = page.getByRole("dialog", { name: wording("room.title.room_open") });

  for (let tap = 0; phone && tap < 10 && !(await button.isVisible()); tap += 1) {
    await page.locator("[data-title-bar] [data-slot='toggle']").tap();
    await button.waitFor({ timeout: 2_000 }).catch(() => undefined);
  }
  await button.waitFor({ timeout: 20_000 });
  for (let tries = 0; tries < 10 && !(await dialog.isVisible()); tries += 1) {
    await press(button, phone);
    await press(page.getByRole("menuitem", { name: wording("room.action.new_chat_open") }), phone).catch(() => undefined);
    await dialog.waitFor({ timeout: 2_000 }).catch(() => undefined);
  }
  await dialog.waitFor({ timeout: 5_000 });

  return dialog;
}

describe.skipIf(!origin || !touchReady())("the room open dialog", () => {
  for (const [width, size] of [["a desk", WIDE], ["a phone", PHONE]] as const) {
    test(`pressing the name before the agents land leaves the dialog with no change, on ${width}`, async () => {
      const context = await contextFor(size);
      let land = (): void => {};
      const landed = new Promise<void>((resolve) => {
        land = resolve;
      });

      await context.route(/\/api\/rooms\/open-people(\?|$)/, (route) => route.fulfill({ json: PEOPLE }));
      await context.route(/\/api\/rooms\/open-supervisors$/, async (route) => {
        await landed;
        await route.fulfill({ json: AGENTS }).catch(() => undefined);
      });
      await context.route(/\/api\/people\/units(\?|$)/, (route) => route.fulfill({ json: [] }));

      try {
        const phone = size.width < 640;
        const page = await context.newPage();
        const dialog = await openedDialog(page, phone);
        const title = dialog.getByRole("textbox", { name: wording("room.label.room_open_title") });

        // The press comes before the agents are read, and the agents chosen by default are no change of the reader's.
        await press(title, phone);
        land();
        await dialog.locator("[data-room-chosen]").filter({ hasText: "Agent A" }).waitFor({ timeout: 10_000 });
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "detached", timeout: 10_000 });
        expect(await page.getByRole("button", { name: wording("common.action.discard"), exact: true }).count()).toBe(0);
      } finally {
        await context.close();
      }
    }, 90_000);

    test(`opens the room with the people and agents chosen and names who could not be let in, on ${width}`, async () => {
      const context = await contextFor(size);
      const asked: unknown[] = [];

      await context.route(/\/api\/rooms\/open-people(\?|$)/, (route) => route.fulfill({ json: PEOPLE }));
      await context.route(/\/api\/rooms\/open-supervisors$/, (route) => route.fulfill({ json: AGENTS }));
      await context.route(/\/api\/people\/units(\?|$)/, (route) => route.fulfill({ json: [] }));
      await context.route(/\/api\/rooms$/, async (route) => {
        if (route.request().method() !== "POST") return route.fallback();

        asked.push(route.request().postDataJSON());

        return route.fulfill({ json: { chatId: RECORD_CHAT, title: "made-room", missed: [{ name: "person-a", reason: "no-entry" }] } });
      });

      try {
        const phone = size.width < 640;
        const page = await context.newPage();
        const dialog = await openedDialog(page, phone);

        // The reader's own BMO stands chosen as the dialog opens.
        await dialog.locator("[data-room-chosen]").filter({ hasText: "Agent A" }).waitFor({ timeout: 10_000 });
        await dialog.getByRole("textbox", { name: wording("room.label.room_open_title") }).fill("made-room");
        // A pointer's press puts the focus in the list's search field at once; a finger presses the field itself.
        await press(dialog.getByLabel(wording("members.label.choice")).first(), phone);
        if (phone) await press(page.locator("[data-reka-popper-content-wrapper] input").first(), phone);

        const rows = page.getByRole("option");

        await rows.first().waitFor({ timeout: 10_000 });

        // Two people of one name are told apart by their organisation, each wearing their letter, and the agent
        // stands with the word for an agent; the agent the reader may not take away cannot be pressed.
        const texts = (await rows.allInnerTexts()).map((text) => text.replace(/\s+/g, " ").trim());

        expect(texts.some((text) => text.includes("person-a") && text.includes("team-a"))).toBe(true);
        expect(texts.some((text) => text.includes("person-a") && text.includes("team-b"))).toBe(true);
        expect(texts.some((text) => text.includes("Agent A") && text.includes(wording("members.label.agent")))).toBe(true);
        expect(await rows.filter({ hasText: "team-a" }).locator("[data-slot='itemLeadingAvatar']").count()).toBe(1);
        expect(await rows.filter({ hasText: "Agent A" }).getAttribute("data-disabled")).not.toBeNull();

        // Every row stands whole inside the screen's width.
        for (const box of await rows.evaluateAll((all) => all.map((one) => one.getBoundingClientRect().right))) {
          expect(box).toBeLessThanOrEqual(size.width);
        }

        await press(rows.filter({ hasText: "team-b" }), phone);
        await page.keyboard.press("Escape");
        await dialog.locator("[data-room-chosen]").filter({ hasText: "person-a" }).waitFor({ timeout: 10_000 });
        await press(dialog.getByRole("button", { name: wording("room.action.room_open") }), phone);
        await page.waitForURL(`**/rooms/${RECORD_CHAT}`, { timeout: 20_000 });

        expect(asked).toEqual([{ title: "made-room", accounts: ["72"], units: [], supervisors: ["agent-a"] }]);
        // The room stands, and the one it could not let in is named with why.
        await page.getByText(wording("room.message.room_open_missed", { count: 1 })).waitFor({ timeout: 10_000 });
        await page.getByText("person-a: no-entry").waitFor({ timeout: 10_000 });
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
