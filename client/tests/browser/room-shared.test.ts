import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { roomInfo } from "./room-info";
import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, BrowserContext, Locator, Page } from "playwright-core";

// Rooms shared with other servers on the console (docs/web.md, 「Shared rooms」), on a desk's width and a phone's: a
// shared room made and come into from the new chat button, and a shared room's mark and invite code. It drives the
// console tests/support/browser-console.ts stands up, the shared rooms' own roads answered by the page, and skips
// where no console stands.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "room-writer", password: "fixture-password-2401" };
const MADE = -9_000_000_000_099;
// The fixture console's record room.
const ROOM = -9_000_000_000_099;
const CODE = "invite-code-".repeat(40);

const WIDE = { width: 1280, height: 800 };
const PHONE = { width: 360, height: 740 };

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

async function press(target: Locator, phone: boolean): Promise<void> {
  if (phone) await target.tap();
  else await target.click();
}

// The dialog a way of the new chat button opens; a phone's drawer is opened first.
async function chosenWay(page: Page, phone: boolean, way: string, title: string): Promise<Locator> {
  await page.goto(`${origin}/`, { waitUntil: "load" });

  const button = page.locator("[data-new-chat]:visible");
  const dialog = page.getByRole("dialog", { name: title });

  for (let tap = 0; phone && tap < 10 && !(await button.isVisible()); tap += 1) {
    await page.locator("[data-title-bar] [data-slot='toggle']").tap({ timeout: 2_000 }).catch(() => undefined);
    await button.waitFor({ timeout: 2_000 }).catch(() => undefined);
  }
  await button.waitFor({ timeout: 20_000 });
  for (let tries = 0; tries < 10 && !(await dialog.isVisible()); tries += 1) {
    await press(button, phone);
    await press(page.getByRole("menuitem", { name: way }), phone).catch(() => undefined);
    await dialog.waitFor({ timeout: 2_000 }).catch(() => undefined);
  }
  await dialog.waitFor({ timeout: 5_000 });

  return dialog;
}

// Whether an element stands whole inside the screen's width.
async function inside(target: Locator, width: number): Promise<boolean> {
  const box = await target.boundingBox();

  return box !== null && box.x >= 0 && box.x + box.width <= width;
}

describe.skipIf(!origin || !touchReady())("a shared room", () => {
  for (const [width, size] of [["a desk", WIDE], ["a phone", PHONE]] as const) {
    const phone = size.width < 640;

    test(`is made by its title, and a refused code is said under its field, on ${width}`, async () => {
      const context = await contextFor(size);
      const asked: unknown[] = [];

      await context.route(/\/api\/rooms\/shared$/, (route) => {
        asked.push(route.request().postDataJSON());

        return route.fulfill({ json: { chatId: MADE, title: "made-room" } });
      });
      await context.route(/\/api\/rooms\/join$/, (route) => route.fulfill({ status: 400, json: { statusCode: 400, message: wording("room.error.invite_code") } }));

      try {
        const page = await context.newPage();
        const join = await chosenWay(page, phone, wording("room.action.new_chat_join"), wording("room.title.room_join"));

        await join.getByRole("textbox", { name: wording("room.label.invite_code") }).fill(CODE);
        await press(join.getByRole("button", { name: wording("room.action.room_join"), exact: true }), phone);
        await join.locator("[data-shared-room-failure]").filter({ hasText: wording("room.error.invite_code") }).waitFor({ timeout: 10_000 });
        expect(await inside(join.getByRole("textbox", { name: wording("room.label.invite_code") }), size.width)).toBe(true);

        const made = await chosenWay(page, phone, wording("room.action.new_chat_share"), wording("room.title.room_share"));

        await made.getByRole("textbox", { name: wording("room.label.room_open_title") }).fill("made-room");
        await press(made.getByRole("button", { name: wording("room.action.room_open"), exact: true }), phone);
        await page.waitForURL(`**/rooms/${MADE}`, { timeout: 20_000 });
        expect(asked).toEqual([{ title: "made-room" }]);
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`asks before closing only once something is typed, on ${width}`, async () => {
      const context = await contextFor(size);

      try {
        const page = await context.newPage();
        const discard = page.getByRole("button", { name: wording("common.action.discard"), exact: true });
        const untouched = await chosenWay(page, phone, wording("room.action.new_chat_join"), wording("room.title.room_join"));

        await page.keyboard.press("Escape");
        await untouched.waitFor({ state: "hidden", timeout: 10_000 });
        expect(await discard.count()).toBe(0);

        const typed = await chosenWay(page, phone, wording("room.action.new_chat_share"), wording("room.title.room_share"));

        await typed.getByRole("textbox", { name: wording("room.label.room_open_title") }).fill("made-room");
        await page.keyboard.press("Escape");
        await discard.waitFor({ timeout: 10_000 });
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`carries its mark, and its information issues an invite code to copy, on ${width}`, async () => {
      const context = await contextFor(size);

      for (const path of [/\/api\/rooms$/, /\/api\/rooms\/-?\d+\/head$/]) {
        await context.route(path, async (route) => {
          const answer = await route.fetch();
          const said = (await answer.json()) as { chatId?: number; federated?: boolean } | { chatId: number; federated?: boolean }[];

          for (const room of Array.isArray(said) ? said : [said]) if (!("chatId" in room) || room.chatId === ROOM) room.federated = true;
          await route.fulfill({ response: answer, json: said });
        });
      }
      await context.route(/\/api\/rooms\/-?\d+\/invite-code$/, (route) => route.fulfill({ json: { code: CODE, expiresAt: 1_900_000_000 } }));

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/rooms/${ROOM}`, { waitUntil: "load" });
        // The list comes with the page from the server, so the browser reads it again for the mark.
        await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false, null, { timeout: 30_000 });
        await page.evaluate(() => window.useNuxtApp!().hooks.callHook("app:data:refresh", ["rooms"]));

        const info = roomInfo(page);
        const name = page.locator("[data-room-name]:visible");

        for (let tries = 0; tries < 10 && !(await info.isVisible()); tries += 1) {
          await name.click({ timeout: 2_000 }).catch(() => undefined);
          await info.waitFor({ timeout: 2_000 }).catch(() => undefined);
        }
        await info.locator("[data-room-shared]").waitFor({ timeout: 10_000 });
        await press(info.locator("[data-room-info-invite-code]"), phone);

        const code = page.locator("[data-invite-code]");

        await code.waitFor({ timeout: 10_000 });
        expect(await code.innerText()).toBe(CODE);
        expect(await page.locator("[data-invite-code-until]").innerText()).toContain("2030-03-");
        expect(await inside(code, size.width)).toBe(true);
        expect(await inside(page.locator("[data-invite-code-copy]"), size.width)).toBe(true);
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
