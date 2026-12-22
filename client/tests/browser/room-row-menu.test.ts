import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { HOLD_MS } from "bmo-ui/app/domain/longpress";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { INVITE_ACCOUNTS, INVITE_ROOM } from "../support/invite-room";
import { openRoomInfo, roomInfo } from "./room-info";
import { BROWSER_HOOK_MS, centreOf, fingerOn, touchReady } from "./touch";

import type { Browser, BrowserContext, Locator, Page } from "playwright-core";

// A room's menu in a room list (docs/web.md, 「A room's menu in a room list」), worked by hand in the invite room the
// harness's receiver keeps (tests/support/invite-room.ts), by a member who writes there and did not open it: at a desk a
// right press on the sidebar's room opens the menu at the pointer, offering the room information and leaving but not
// the removal of its registration, and the room information opens on the room's screen; then on the room-list screen
// the leave is asked first, naming the room, and gone through it says so and the room leaves every list. On a phone a
// held finger on the room-list screen's room opens the same menu without opening the room, and the leave goes the same
// way. It drives the console tests/support/browser-console.ts stands up; the suite stands up no console, so there it
// skips. An administrator's menu over the record room, whose supervisor holds a session, offers that session handed
// over and reset and the room's registration removed, and each opens its own dialog from the list. With the reads the
// menu asks held back, it stands at the press all the same, and what they decide fills in under what already stands,
// low on the screen too, where the whole menu stands above the press. Where the console says a unit holds that room,
// the list's menu, the room screen's menu, framed too, and its room information offer no removal of it.

const origin = process.env.BMO_CONSOLE_TEST_URL;
// The administrator the list's waiting menu is driven as, the record room its supervisor answers
// (tests/browser/session-acts.test.ts), and the administrator who leads that room, whom alone its removal is offered.
const ADMINISTRATOR = { name: "session-acts", password: "fixture-password-4115" };
const LEADER = { name: "room-info", password: "fixture-password-3755" };
const RECORD_CHAT = -9_000_000_000_099;
const RECORD_LISTED = `[data-room-row="${RECORD_CHAT}"]:not(nav [data-room-row="${RECORD_CHAT}"])`;
const ROW = `[data-room-row="${INVITE_ROOM}"]`;
// The room-list screen's row, apart from the sidebar's in its `nav`.
const LISTED = `${ROW}:not(nav ${ROW})`;

let browser: Browser | null = null;

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

// A browser standing in an account's login at a width.
async function signedIn(account: { name: string; password: string }, width: number, height: number, phone: boolean): Promise<BrowserContext> {
  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(account) });

  expect(login.ok).toBe(true);

  const cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  const at = cookie.indexOf("=");
  const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, locale: "ko-KR", serviceWorkers: "block", reducedMotion: "reduce" });

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

  return context;
}

function menuItem(page: Page, key: string): Locator {
  return page.getByRole("menuitem", { name: wording(key), exact: true });
}

// The menu standing: the room information and leaving offered, the removal of the room's registration not, and every
// entry inside the screen's width.
async function menuStands(page: Page): Promise<void> {
  await menuItem(page, "room.action.info").waitFor({ timeout: 10_000 });
  await menuItem(page, "members.action.leave").waitFor({ timeout: 10_000 });
  expect(await menuItem(page, "room.action.remove_registration").count()).toBe(0);

  const width = page.viewportSize()!.width;

  for (const entry of await page.getByRole("menuitem").all()) {
    const box = (await entry.boundingBox())!;

    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
  }
}

// The leave asked first, naming the room and what leaving does, gone through by `press`; then the notice says it and
// the room leaves the list.
async function leaveConfirmed(page: Page, press: (target: Locator) => Promise<void>): Promise<void> {
  await press(menuItem(page, "members.action.leave"));

  const ask = page.getByRole("dialog", { name: wording("room.message.leave_ask") });

  await ask.waitFor({ timeout: 10_000 });
  expect(await ask.textContent()).toContain("invite-room");
  expect(await ask.textContent()).toContain(wording("room.message.leave_note"));
  await press(ask.getByRole("button", { name: wording("members.action.leave"), exact: true }));
  await page.getByText(wording("room.message.left"), { exact: true }).first().waitFor({ timeout: 10_000 });
  await page.locator(ROW).first().waitFor({ state: "detached", timeout: 10_000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

// The three reads the record room's menu asks, held back until the returned release is called.
async function heldReads(page: Page): Promise<() => void> {
  const { promise, resolve } = Promise.withResolvers<void>();

  await page.route(new RegExp(`/api/rooms/${RECORD_CHAT}/(entry|governance|session-agents)$`), async (route) => {
    await promise;
    await route.continue();
  });

  return () => resolve();
}

// A press on the record room low on the screen with its reads held: the menu stands within `withinMs` of the press
// with the room information and a loading entry, and the reads fill the rest in without moving what already stood or
// bringing anything under the press.
async function standsBeforeReads(page: Page, press: () => Promise<void>, withinMs: number): Promise<void> {
  const release = await heldReads(page);
  const listed = page.locator(RECORD_LISTED).first();

  await listed.waitFor({ timeout: 60_000 });

  // The room stands near the top of its list, so the list is pushed down until the room is at the bottom edge.
  const row = (await listed.boundingBox())!;
  const push = Math.floor(page.viewportSize()!.height - row.y - row.height) - 16;

  await page.addStyleTag({ content: `[data-room-row-menu] { padding-top: ${push}px; }` });

  const pressY = (await centreOf(page, RECORD_LISTED)).y;

  const info = menuItem(page, "room.action.info");
  const loading = menuItem(page, "common.status.loading");
  const reset = menuItem(page, "agent_session.action.reset");
  const pressed = Date.now();

  await press();
  await info.waitFor({ timeout: withinMs });
  expect(Date.now() - pressed).toBeLessThanOrEqual(withinMs);
  await loading.waitFor({ timeout: 1_000 });
  expect(await reset.count()).toBe(0);
  await page.getByRole("menu").evaluate((menu) => Promise.all(menu.getAnimations().map((one) => one.finished)));

  const stood = (await info.boundingBox())!;

  release();
  await reset.waitFor({ timeout: 10_000 });
  await menuItem(page, "members.action.leave").waitFor({ timeout: 10_000 });
  await loading.waitFor({ state: "detached", timeout: 10_000 });

  // The entries' width follows their words, so only where the entry stands is held.
  const filled = (await info.boundingBox())!;
  const menu = (await page.getByRole("menu").boundingBox())!;

  expect({ x: filled.x, y: filled.y }).toEqual({ x: stood.x, y: stood.y });
  expect(menu.y + menu.height).toBeLessThanOrEqual(pressY);
}

// The console's read of the room list with the record room in it as `altered` leaves it, or out of it for null.
async function listAnswers(page: Page, altered: ((room: Record<string, unknown>) => Record<string, unknown>) | null): Promise<void> {
  await page.route((url) => url.pathname.endsWith("/api/rooms"), async (route) => {
    const response = await route.fetch();
    const rooms = await response.json() as Record<string, unknown>[];

    await route.fulfill({ response, json: rooms.flatMap((room) => (room.chatId !== RECORD_CHAT ? [room] : altered === null ? [] : [altered(room)])) });
  });
}

// The record room's own screen, known by its head alone: its menu and its room information offer the removal, or with
// the room held by a unit neither does. A framed screen (`embed=1`) is the same one.
async function screenOffers(page: Page, held: boolean, query = ""): Promise<void> {
  await listAnswers(page, null);
  await page.route((url) => url.pathname.endsWith(`/api/rooms/${RECORD_CHAT}/head`), async (route) => {
    const response = await route.fetch();

    await route.fulfill({ response, json: { ...(await response.json() as object), ...(held ? { heldByUnit: true } : {}) } });
  });
  // The screen is drawn on the server, so a press counts only once it has asked for what the browser alone reads.
  const hydrated = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith(`/api/rooms/${RECORD_CHAT}/session-agents`), { timeout: 60_000 });

  await page.goto(`${origin}/rooms/${RECORD_CHAT}${query}`, { waitUntil: "load" });
  await hydrated;
  const info = await openRoomInfo(page);

  // The room's governance is a read of its own, which the picture's button stands by, so it is waited for first.
  await info.locator("[data-room-info-set-picture]").waitFor({ timeout: 30_000 });
  expect(await info.locator("[data-room-info-delete]").count()).toBe(held ? 0 : 1);
  await page.keyboard.press("Escape");
  await info.waitFor({ state: "hidden", timeout: 10_000 });
  await page.locator("[data-title-bar] [data-room-menu]").click();
  // The session's acts are a read of their own, standing above the removal's group.
  await menuItem(page, "agent_session.action.reset").waitFor({ timeout: 10_000 });
  expect(await menuItem(page, "room.action.remove_registration").count()).toBe(held ? 0 : 1);
}

describe.skipIf(!origin || !touchReady())("a room's menu in a room list", () => {
  test("a right press on a sidebar room opens its menu and its information, and the room-list screen leaves it, 1280px wide", async () => {
    const context = await signedIn(INVITE_ACCOUNTS.leavers[0], 1280, 900, false);

    try {
      const page = await context.newPage();

      await page.goto(`${origin}/rooms`, { waitUntil: "load" });

      const sidebarRoom = page.locator(`nav ${ROW}`).first();

      await sidebarRoom.waitFor({ timeout: 60_000 });
      await sidebarRoom.click({ button: "right" });
      await menuStands(page);
      await menuItem(page, "room.action.info").click();
      await page.waitForURL((url) => url.pathname.endsWith(`/rooms/${INVITE_ROOM}`) && !url.searchParams.has("info"), { timeout: 30_000 });
      await roomInfo(page).locator("[data-room-members]").waitFor({ timeout: 30_000 });
      await page.keyboard.press("Escape");
      await roomInfo(page).waitFor({ state: "hidden", timeout: 10_000 });

      await page.goto(`${origin}/rooms`, { waitUntil: "load" });

      const listed = page.locator(LISTED).first();

      await listed.waitFor({ timeout: 60_000 });
      await listed.click({ button: "right" });
      await menuStands(page);
      await leaveConfirmed(page, (target) => target.click());
      expect(await page.locator(ROW).count()).toBe(0);
    } finally {
      await context.close();
    }
  }, BROWSER_HOOK_MS * 2);

  test("a held finger on a room opens its menu without opening the room, and leaves it, 360px wide", async () => {
    const context = await signedIn(INVITE_ACCOUNTS.leavers[1], 360, 780, true);

    try {
      const page = await context.newPage();

      await page.goto(`${origin}/rooms`, { waitUntil: "load" });
      await page.locator(LISTED).first().waitFor({ timeout: 60_000 });

      const finger = await fingerOn(page);

      await finger.press(await centreOf(page, LISTED));
      await menuStands(page);
      expect(new URL(page.url()).pathname).toMatch(/\/rooms$/);
      await leaveConfirmed(page, (target) => target.tap());
      expect(new URL(page.url()).pathname).toMatch(/\/rooms$/);
    } finally {
      await context.close();
    }
  }, BROWSER_HOOK_MS * 2);

  test("an administrator's menu hands the room's session over, resets it and removes the room, each through its dialog, 1280px wide", async () => {
    const context = await signedIn(LEADER, 1280, 900, false);

    try {
      const page = await context.newPage();
      const listed = page.locator(RECORD_LISTED).first();

      await page.goto(`${origin}/rooms`, { waitUntil: "load" });
      await listed.waitFor({ timeout: 60_000 });

      for (const [key, dialog] of [
        ["agent_session.action.handoff", page.locator("[data-agent-session-dialog][data-kind='handoff']")],
        ["agent_session.action.reset", page.locator("[data-agent-session-dialog][data-kind='reset']")],
        ["room.action.remove_registration", page.getByRole("dialog", { name: wording("room.title.remove_registration") })]
      ] as const) {
        await listed.click({ button: "right" });
        await menuItem(page, key).click();
        await dialog.waitFor({ timeout: 10_000 });
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "hidden", timeout: 10_000 });
      }

      expect(new URL(page.url()).pathname).toMatch(/\/rooms$/);
      expect(await page.locator(RECORD_LISTED).count()).toBe(1);
    } finally {
      await context.close();
    }
  }, BROWSER_HOOK_MS * 2);

  test("the list's menu offers no removal of a room a unit holds, 1280px wide", async () => {
    const context = await signedIn(LEADER, 1280, 900, false);

    try {
      const page = await context.newPage();

      await listAnswers(page, (room) => ({ ...room, heldByUnit: true }));
      await page.goto(`${origin}/rooms`, { waitUntil: "load" });
      await page.locator(RECORD_LISTED).first().click({ button: "right", timeout: 60_000 });
      await menuItem(page, "agent_session.action.reset").waitFor({ timeout: 10_000 });
      expect(await menuItem(page, "room.action.remove_registration").count()).toBe(0);
    } finally {
      await context.close();
    }
  }, BROWSER_HOOK_MS * 2);

  for (const [title, held, query, width, phone] of [
    ["a held room's screen offers no removal, 360px wide", true, "", 360, true],
    ["a held room's framed screen offers no removal, 1280px wide", true, "?embed=1", 1280, false],
    ["a room no unit holds is offered its removal on its screen, 360px wide", false, "", 360, true]
  ] as const) {
    test(title, async () => {
      const context = await signedIn(LEADER, width, phone ? 780 : 900, phone);

      try {
        await screenOffers(await context.newPage(), held, query);
      } finally {
        await context.close();
      }
    }, BROWSER_HOOK_MS * 2);
  }

  test("a right press opens the menu before the room's reads are back, 1280px wide", async () => {
    const context = await signedIn(ADMINISTRATOR, 1280, 900, false);

    try {
      const page = await context.newPage();

      await page.goto(`${origin}/rooms`, { waitUntil: "load" });
      await standsBeforeReads(page, () => page.locator(RECORD_LISTED).first().click({ button: "right" }), 1_000);
    } finally {
      await context.close();
    }
  }, BROWSER_HOOK_MS * 2);

  test("a held finger opens the menu before the room's reads are back, 360px wide", async () => {
    const context = await signedIn(ADMINISTRATOR, 360, 780, true);

    try {
      const page = await context.newPage();

      await page.goto(`${origin}/rooms`, { waitUntil: "load" });

      const finger = await fingerOn(page);

      await standsBeforeReads(page, async () => finger.press(await centreOf(page, RECORD_LISTED)), HOLD_MS + 1_000);
    } finally {
      await context.close();
    }
  }, BROWSER_HOOK_MS * 2);
});
