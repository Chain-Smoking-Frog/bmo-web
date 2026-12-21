import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { roomInfo } from "./room-info";
import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, BrowserContext, Locator, Page } from "playwright-core";

// Rooms shared with other servers on the console (docs/web.md, 「Shared rooms」), on a desk's width and a phone's: a
// shared room made and come into from the new chat button, a shared room's mark and invite code, and its members' rights. It drives the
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

const ME = "@1:server-a";
const OTHER = "@2:server-b";
const EVERY = ["read", "write", "invite", "kick", "redact", "settings", "bring_supervisor", "supervisor_tools"];
const SHARED = {
  me: ME,
  owner: ME,
  admins: [],
  members: [
    { user: ME, name: "member-a", server: "server-a", sponsor: null, grants: EVERY, permissions: EVERY },
    { user: OTHER, name: "member-b", server: "server-b", sponsor: null, grants: ["read"], permissions: ["read"] }
  ],
  settings: {
    title: "shared-room",
    supervisors_allowed: true,
    supervisor_messages_per_10min: 5,
    supervisors_answer_each_other: false,
    succession_wait_secs: 604_800,
    succession_mode: "vote",
    vote_early_close: true,
    succession_period_secs: 259_200,
    history_visible: true
  },
  transfer: null,
  succession: { claims: [], open: false, votes: {}, voters: [] }
};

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

// The room marked shared in what the console answers of its rooms, then its information opened from its name.
async function sharedRoomInfo(context: BrowserContext): Promise<{ page: Page; info: Locator }> {
  for (const path of [/\/api\/rooms$/, /\/api\/rooms\/-?\d+\/head$/]) {
    await context.route(path, async (route) => {
      const answer = await route.fetch();
      const said = (await answer.json()) as { chatId?: number; federated?: boolean } | { chatId: number; federated?: boolean }[];

      for (const room of Array.isArray(said) ? said : [said]) if (!("chatId" in room) || room.chatId === ROOM) room.federated = true;
      await route.fulfill({ response: answer, json: said });
    });
  }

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

  return { page, info };
}

// The call a press made, waited for up to five seconds.
async function told(asked: unknown[], count: number): Promise<unknown> {
  for (let tries = 0; tries < 50 && asked.length < count; tries += 1) await Bun.sleep(100);

  return asked[count - 1];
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

      await context.route(/\/api\/rooms\/-?\d+\/invite-code$/, (route) => route.fulfill({ json: { code: CODE, expiresAt: 1_900_000_000 } }));

      try {
        const { page, info } = await sharedRoomInfo(context);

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

    test(`lets its owner change a member's rights, the settings and who is in it, on ${width}`, async () => {
      const context = await contextFor(size);
      const asked: [string, string, unknown][] = [];

      await context.route(/\/api\/rooms\/-?\d+\/federation(\/.*)?$/, (route) => {
        const request = route.request();

        if (request.method() === "GET") return route.fulfill({ json: SHARED });
        asked.push([request.method(), decodeURIComponent(new URL(request.url()).pathname.split("/federation/")[1]!), request.postDataJSON()]);

        return route.fulfill({ status: 204 });
      });

      // The reader as a console member who may leave, whose way out in a shared room is its own section's.
      const session = await fetch(`${origin}/api/_auth/session`, { headers: { cookie } });
      const reader = ((await session.json()) as { user: { id: number } }).user.id;

      await context.route(/\/api\/rooms\/-?\d+\/members$/, (route) =>
        route.fulfill({
          json: {
            members: [{ person: null, face: null, name: "member-a", status: null, account: String(reader), inConsole: true, muted: null, supervisor: null }],
            chatMembers: "listed",
            entry: { letIn: false, takeOut: false, messenger: false, leaves: true },
            mayMute: false,
            supervisors: []
          }
        })
      );

      try {
        const { page, info } = await sharedRoomInfo(context);
        const section = info.locator("[data-room-federation]");
        const other = section.locator(`[data-room-federation-member="${OTHER}"]`);
        const discard = page.getByRole("button", { name: wording("common.action.discard"), exact: true });
        const settings = page.getByRole("dialog", { name: wording("room_federation.title.settings") });

        await info.locator("[data-room-members] > li").first().waitFor({ timeout: 10_000 });
        await section.locator("[data-room-federation-member]").first().waitFor({ timeout: 10_000 });
        expect(await info.locator("[data-room-leave]").count()).toBe(0);
        await press(other.locator("[data-room-federation-manage]"), phone);
        const write = other.locator('[data-room-federation-permission="write"]');

        await write.waitFor({ timeout: 10_000 });
        expect(await inside(write, size.width)).toBe(true);
        expect(await inside(other.locator("[data-room-federation-kick]"), size.width)).toBe(true);
        await press(write, phone);
        expect(await told(asked, 1)).toEqual(["PUT", `grants/${OTHER}`, { permissions: ["read", "write"] }]);

        await press(section.locator("[data-room-federation-settings-open]"), phone);
        await settings.waitFor({ timeout: 10_000 });
        await page.keyboard.press("Escape");
        await settings.waitFor({ state: "hidden", timeout: 10_000 });
        expect(await discard.count()).toBe(0);

        await press(section.locator("[data-room-federation-settings-open]"), phone);
        const history = settings.getByRole("switch", { name: wording("room_federation.label.history") });

        await press(history, phone);
        await page.keyboard.press("Escape");
        await discard.waitFor({ timeout: 10_000 });
        await page.keyboard.press("Escape");
        await discard.waitFor({ state: "hidden", timeout: 10_000 });
        await press(settings.getByRole("button", { name: wording("common.action.save"), exact: true }), phone);
        await settings.waitFor({ state: "hidden", timeout: 10_000 });
        expect(await told(asked, 2)).toEqual(["PUT", "settings", { history_visible: false }]);

        await press(other.locator("[data-room-federation-kick]"), phone);
        const question = page.getByRole("dialog", { name: wording("room_federation.title.kick") });

        await question.getByText(wording("room_federation.message.irreversible")).waitFor({ timeout: 10_000 });
        await press(question.getByRole("button", { name: wording("members.action.take_out"), exact: true }), phone);
        expect(await told(asked, 3)).toEqual(["POST", "kicks", { user: OTHER }]);
      } finally {
        // A change has the room list read again, which may still be under way.
        await context.unrouteAll({ behavior: "ignoreErrors" });
        await context.close();
      }
    }, 120_000);
  }
});
