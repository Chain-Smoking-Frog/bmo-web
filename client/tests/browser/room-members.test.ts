import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { openRoomInfo, roomInfo } from "./room-info";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, Locator, Page } from "playwright-core";
import type { RoomMembersView } from "../../apps/web/shared/types";

// A room's members (docs/web.md, the room screen's members entry), in the room the console made on the record road
// that the harness's receiver stands. The members are served through the page's own route, since the harness's
// receiver serves none: the menu opens the sheet, a member known as an account carries the console user's mark and
// leads to their page, one who is not stands alone, a long name is cut inside its row, Back closes the sheet, a room
// with no members at all says so with why its chat service gave none, and a refused read stands in the sheet's error
// band with no list. Beside them stands each member's do-not-wake switch under their row for a reader the receiver
// would take a writing from, nowhere for one it would not, the write going as it is pressed, the row standing
// afterwards as what was kept, and a refusal putting the switch back with the pack's sentence under the list. A
// messenger's room stands the switches too, since the mute is the receiver's own setting, and its add-dialog opens
// for the administrator with the people guide line and supervisors alone to choose.
// It drives the console tests/support/browser-console.ts
// stands up; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "room-members", password: "fixture-password-2995" };
const RECORD_CHAT = -9_000_000_000_099;
const LONG = "member-c-with-a-name-far-longer-than-any-row-of-the-room-information-is-wide-at-any-width-it-opens-at-on-any-screen-at-all";

// As the console's members route answers: the members, none let in in the console, and a reader who may let nobody in,
// so no row carries more than the line it names.
const MEMBERS = {
  members: [
    { person: 9_000_000_000_101, name: "member-a", status: "status-a", account: "7", inConsole: false, muted: null },
    { person: 9_000_000_000_102, name: "member-b", status: null, account: null, inConsole: false, muted: null },
    { person: null, name: LONG, status: "status-c", account: null, inConsole: false, muted: null }
  ],
  chatMembers: "listed",
  entry: { letIn: false, takeOut: false, messenger: false, leaves: true },
  mayMute: false
} satisfies RoomMembersView;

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

// The room open at a width, its members answered as `served` says, and the room information opened from the room's
// name on its members tab.
// A signed-in browser at one size, its page clean of any earlier run's stand-ins.
async function opened(width: number, height: number, phone: boolean): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

  return { page: await context.newPage(), close: () => context.close() };
}

// Where `served` names a hold, the answer waits for it, so what stands while the read runs can be measured.
async function sheetOpen(width: number, height: number, phone: boolean, served: { status: number; body: unknown; held?: Promise<void> }): Promise<{ page: Page; close: () => Promise<void> }> {
  const { page, close } = await opened(width, height, phone);

  await page.route(`**/api/rooms/${RECORD_CHAT}/members`, async (route) => {
    await served.held;
    await route.fulfill({ status: served.status, contentType: "application/json", body: JSON.stringify(served.body) });
  });
  await page.goto(`${origin}/rooms/${RECORD_CHAT}`, { waitUntil: "load" });
  await page.locator("[data-message]").first().waitFor({ timeout: 30_000 });
  await openRoomInfo(page);

  return { page, close };
}

// What the rows the receiver keeps are stood in by: the members read answers from this, and every write the page makes
// changes it, so what a row goes on showing is what was kept.
interface KeptMember {
  account: string;
  name: string;
  muted: boolean;
}

const keptMembers = (): KeptMember[] => [
  { account: "7", name: "member-a", muted: true },
  { account: "12", name: "member-b", muted: false }
];

// The members tab open for a reader the receiver would take a writing from, its routes stood in for the receiver's
// rows: the members read answers from `kept`, and a write puts one member's mute down or up. Where `refused` stands,
// the console's route refuses the way a refusal from the receiver is said, keeping what it kept.
async function muteSheet(width: number, height: number, phone: boolean, kept: KeptMember[], refused = false): Promise<{ page: Page; close: () => Promise<void>; writes: string[] }> {
  const { page, close } = await opened(width, height, phone);
  const writes: string[] = [];

  await page.route(`**/api/rooms/${RECORD_CHAT}/members`, (route) => {
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        members: kept.map((one) => ({ person: null, name: one.name, status: null, account: one.account, inConsole: true, muted: one.muted })),
        chatMembers: "listed",
        entry: { letIn: true, takeOut: true, messenger: false, leaves: true },
        mayMute: true
      } satisfies RoomMembersView)
    });
  });
  await page.route(`**/api/rooms/${RECORD_CHAT}/accounts/*/mutes*`, (route) => {
    const request = route.request();
    const account = request.url().match(/\/accounts\/(\d+)\/mutes/)?.[1] ?? "";
    const held = kept.find((one) => one.account === account);

    writes.push(`${request.method()} ${account}`);

    if (refused || held === undefined) {
      route.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ statusCode: 403, message: wording(refused ? "members.error.mute_forbidden" : "members.error.mute_failed") }) });
      return;
    }

    held.muted = request.method() === "PUT";

    route.fulfill(request.method() === "PUT" ? { status: 200, contentType: "application/json", body: JSON.stringify({ account, muted: true }) } : { status: 204 });
  });

  await page.goto(`${origin}/rooms/${RECORD_CHAT}`, { waitUntil: "load" });
  await page.locator("[data-message]").first().waitFor({ timeout: 30_000 });
  await openRoomInfo(page);

  return { page, close, writes };
}

// A member's do-not-wake switch as the tab stands it: named for that member, and whether it is on.
function muteSwitch(line: Locator, name: string): Locator {
  return line.getByRole("switch", { name: wording("members.aria.no_wake", { name }) });
}

async function mutedState(line: Locator, name: string): Promise<boolean> {
  return (await muteSwitch(line, name).getAttribute("aria-checked")) === "true";
}

describe.skipIf(!origin || !touchReady())("a room's members", () => {
  for (const [width, height, phone] of [[1280, 900, false], [360, 780, true]] as const) {
    test(`stand with the console user's mark on a known account alone, ${width}px wide`, async () => {
      const { page, close } = await sheetOpen(width, height, phone, { status: 200, body: MEMBERS });

      try {
        const rows = page.locator("[data-room-members] > li");

        await rows.first().waitFor({ timeout: 10_000 });
        expect(await rows.count()).toBe(3);

        // The known account carries the mark and leads to their page; the others carry neither.
        const marked = page.locator("[data-console-user]");

        expect(await marked.count()).toBe(1);
        expect(await marked.getAttribute("href")).toEndWith("/people/7");
        expect((await marked.innerText()).replace(/\s+/g, " ")).toContain(wording("members.label.console_user"));
        expect(await page.getByText(wording("members.label.console_user"), { exact: true }).count()).toBe(1);
        // A reader the receiver would take no writing from sees the list with no switches at all.
        expect(await page.locator("[data-member-no-wake]").count()).toBe(0);
        expect(await page.locator("[data-room-members] a").count()).toBe(1);
        expect(await page.locator("[data-member-status]").allInnerTexts()).toEqual(["status-a", "status-c"]);

        // A long name is cut inside its row, and no row runs past the sheet.
        const cut = await page.getByText(LONG, { exact: true }).evaluate((line) => ({ cut: line.scrollWidth > line.clientWidth, right: line.getBoundingClientRect().right }));
        const sheet = await roomInfo(page).boundingBox();

        expect(cut.cut).toBe(true);
        expect(cut.right).toBeLessThanOrEqual(sheet!.x + sheet!.width);

        // A side sheet against the right edge on a wide screen, a drawer up from the bottom edge on a narrow one.
        if (phone) {
          // The drawer slides in whatever motion the reader asked for, so it is measured once it has come to rest.
          await page.waitForFunction(() => {
            const drawer = document.querySelector("[role=dialog]")?.getBoundingClientRect();

            return drawer !== undefined && Math.round(drawer.bottom) === window.innerHeight && drawer.top > 0;
          }, undefined, { timeout: 10_000 });
        } else {
          expect(Math.round(sheet!.x + sheet!.width)).toBe(width);
          expect(sheet!.x).toBeGreaterThan(0);
        }

        if (!phone) {
          // The marked row answers a pointer with a background its rest does not have.
          const resting = await marked.evaluate((row) => getComputedStyle(row).backgroundColor);

          await marked.hover();
          await page.waitForFunction((rest) => getComputedStyle(document.querySelector("[data-console-user]")!).backgroundColor !== rest, resting, { timeout: 5_000 });
        }

        // Back closes the sheet and leaves the room where it stood.
        await page.goBack();
        await roomInfo(page).waitFor({ state: "detached", timeout: 10_000 });
        expect(new URL(page.url()).pathname).toEndWith(`/rooms/${RECORD_CHAT}`);
      } finally {
        await close();
      }
    }, 90_000);
  }

  test("while the first read runs, stand one row's place, the members landing in its stead", async () => {
    let release = () => {};
    const held = new Promise<void>((done) => { release = done; });
    const { page, close } = await sheetOpen(1280, 900, false, { status: 200, body: MEMBERS, held });

    try {
      const sheet = roomInfo(page);
      const waiting = sheet.getByRole("status", { name: wording("members.status.loading") });

      await waiting.waitFor({ timeout: 10_000 });
      expect(await waiting.evaluate((status) => status.querySelector(":scope > div:last-child")!.children.length)).toBe(1);

      release();
      await page.locator("[data-room-members] > li").first().waitFor({ timeout: 10_000 });
      expect(await waiting.count()).toBe(0);
    } finally {
      release();
      await close();
    }
  }, 90_000);

  test("with no members of a room no chat service carries, say there are none and why, and stand no list", async () => {
    const none = { members: [], chatMembers: "no-service", entry: { letIn: false, takeOut: false, messenger: false, leaves: true }, mayMute: false } satisfies RoomMembersView;
    const { page, close } = await sheetOpen(360, 780, true, { status: 200, body: none });

    try {
      const empty = page.locator("[data-room-members-none]");

      await empty.waitFor({ timeout: 10_000 });
      expect(await empty.locator("p").allInnerTexts()).toEqual([wording("members.label.none"), wording("members.label.no_service")]);
      expect(await page.locator("[data-room-members]").count()).toBe(0);
      expect(await page.getByRole("alert").count()).toBe(0);
    } finally {
      await close();
    }
  }, 90_000);

  // A room a messenger carries takes its people from the messenger, which the tab and its dialog both say; the
  // do-not-wake switches stand there too, and its add-dialog opens for the administrator with supervisors alone to
  // choose (docs/web.md, the room screen's section on opening a room and letting people in).
  for (const [width, height, phone] of [
    [1280, 900, false],
    [360, 780, true]
  ] as const) {
    test(`of a room a messenger carries, say people are added in the messenger, stand the add for the administrator and the switches under the members, ${width}px wide`, async () => {
      const writes: string[] = [];
      const carriedView = {
        ...MEMBERS,
        members: [
          { person: 9_000_000_000_101, name: "member-a", status: "status-a", account: null, inConsole: false, muted: false },
          { person: 9_000_000_000_102, name: "member-b", status: null, account: null, inConsole: false, muted: true },
          { person: null, name: LONG, status: "status-c", account: null, inConsole: false, muted: null }
        ],
        entry: { letIn: false, takeOut: false, messenger: true, leaves: true },
        mayMute: true
      } satisfies RoomMembersView;
      const { page, close } = await opened(width, height, phone);

      await page.route(`**/api/rooms/${RECORD_CHAT}/members`, (route) => route.fulfill({ json: carriedView }));
      await page.route(`**/api/rooms/${RECORD_CHAT}/members/*/mutes*`, (route) => {
        const request = route.request();
        const person = request.url().match(/\/members\/(\d+)\/mutes/)?.[1] ?? "";

        writes.push(`${request.method()} ${person}`);
        route.fulfill(request.method() === "PUT" ? { status: 200, contentType: "application/json", body: JSON.stringify({ person: Number(person), muted: true }) } : { status: 204 });
      });
      await page.route(`**/api/rooms/${RECORD_CHAT}/supervisors`, (route) => {
        route.fulfill({ json: { supervisors: [], candidates: [{ name: "sup-a", label: "Sup A" }], standing: [] } });
      });
      await page.goto(`${origin}/rooms/${RECORD_CHAT}`, { waitUntil: "load" });
      await page.locator("[data-message]").first().waitFor({ timeout: 30_000 });
      await openRoomInfo(page);

      try {
        const said = page.locator("[data-room-messenger-members]");

        await said.waitFor({ timeout: 10_000 });
        expect(await said.innerText()).toBe(wording("members.label.messenger_room"));

        // The add stands, since the administrator may call supervisors in wherever the room stands; the switches
        // stand too, under each member with a number of their own, and nowhere under the one without.
        expect(await page.locator("[data-room-let-in]").count()).toBe(1);

        const lines = page.locator("[data-member-no-wake]");

        await lines.first().waitFor({ timeout: 10_000 });
        expect(await lines.count()).toBe(2);
        expect(await mutedState(lines.first(), "member-a")).toBe(false);
        expect(await mutedState(lines.nth(1), "member-b")).toBe(true);

        // member-a's words are held back from waking the supervisors: the write goes by their number on the record.
        await muteSwitch(lines.first(), "member-a").click();
        await page.waitForFunction(() => document.querySelectorAll("[data-member-no-wake] [role=switch]")[0]?.getAttribute("aria-checked") === "true", undefined, { timeout: 10_000 });
        expect(writes).toEqual(["PUT 9000000000101"]);

        // The line stands inside the sheet's width, read whole without a sideways scroll.
        const box = (await said.boundingBox())!;

        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);

        // The add-dialog of a messenger's room says people are added in the messenger, asks for none, and offers
        // supervisors alone.
        await page.locator("[data-room-let-in]").click();
        const dialog = page.getByRole("dialog", { name: wording("members.title.let_in") });

        await dialog.waitFor({ timeout: 10_000 });
        expect(await dialog.locator("[data-let-in-messenger]").innerText()).toBe(wording("members.label.messenger_room"));
        if (phone) await dialog.getByLabel(wording("members.label.choice"), { exact: true }).first().tap();
        else await dialog.getByLabel(wording("members.label.choice"), { exact: true }).first().click();
        if (phone) await page.locator("[data-reka-popper-content-wrapper] input").first().tap();
        await page.getByRole("option").filter({ hasText: "Sup A" }).first().waitFor({ timeout: 10_000 });
        expect(await page.getByRole("option").filter({ hasText: "member-a" }).count()).toBe(0);
      } finally {
        await close();
      }
    }, 90_000);
  }

  test("refused, say the refusal in the sheet's error band and stand no list", async () => {
    const said = wording("members.error.unheld");
    const { page, close } = await sheetOpen(1280, 900, false, { status: 409, body: { statusCode: 409, message: said } });

    try {
      await page.getByRole("alert").filter({ hasText: said }).waitFor({ timeout: 10_000 });
      expect(await page.locator("[data-room-members]").count()).toBe(0);
      expect(await page.getByRole("button", { name: wording("common.action.refresh") }).count()).toBeGreaterThan(0);
    } finally {
      await close();
    }
  }, 90_000);

  for (const [width, height, phone] of [[1280, 900, false], [360, 780, true]] as const) {
    test(`stand each member's do-not-wake switch under their row for a reader who may set it, and stand again as it was written, ${width}px wide`, async () => {
      const kept = keptMembers();
      const { page, close, writes } = await muteSheet(width, height, phone, kept);

      try {
        const lines = page.locator("[data-member-no-wake]");

        await lines.first().waitFor({ timeout: 10_000 });
        // One line under each member the console knows as an account, on the member's own column, wearing the
        // switch's words.
        expect(await lines.count()).toBe(2);
        expect(await lines.first().innerText()).toContain(wording("members.label.no_wake"));
        expect(await lines.nth(1).getByRole("switch").count()).toBe(1);

        // The line stands under the member's own words: its first word begins where their name begins, and its
        // control stays inside the sheet.
        const name = await page.getByText("member-a", { exact: true }).boundingBox();
        const words = lines.first().locator("> span");
        const first = await words.first().boundingBox();
        const sheet = await roomInfo(page).boundingBox();

        expect(Math.round(first!.x)).toBe(Math.round(name!.x));

        const member = lines.first();

        expect(await mutedState(member, "member-a")).toBe(true);
        expect(await mutedState(lines.nth(1), "member-b")).toBe(false);

        // member-b's words are held back from waking the supervisors: the write goes by their account, and the
        // switch stands on.
        await muteSwitch(lines.nth(1), "member-b").click();
        await page.waitForFunction(() => document.querySelectorAll("[data-member-no-wake] [role=switch]")[1]?.getAttribute("aria-checked") === "true", undefined, { timeout: 10_000 });
        expect(writes).toEqual(["PUT 12"]);
        expect(kept[1]!.muted).toBe(true);

        // And member-a is let speak again: the removal of their mute.
        await muteSwitch(member, "member-a").click();
        await page.waitForFunction(() => document.querySelectorAll("[data-member-no-wake] [role=switch]")[0]?.getAttribute("aria-checked") === "false", undefined, { timeout: 10_000 });
        expect(writes).toEqual(["PUT 12", "DELETE 7"]);
        expect(kept[0]!.muted).toBe(false);

        // The sheet read again: each member stands as it was kept.
        await page.goBack();
        await roomInfo(page).waitFor({ state: "detached", timeout: 10_000 });
        await openRoomInfo(page);
        const again = page.locator("[data-member-no-wake]");

        await again.first().waitFor({ timeout: 10_000 });
        expect(await mutedState(again.first(), "member-a")).toBe(false);
        expect(await mutedState(again.nth(1), "member-b")).toBe(true);
      } finally {
        await close();
      }
    }, 90_000);
  }

  test("write refused, put the switch back, say the refusal under the list and keep the member's mute as it stood", async () => {
    const kept = keptMembers();
    const { page, close } = await muteSheet(1280, 900, false, kept, true);

    try {
      const member = page.locator("[data-member-no-wake]").first();

      await member.waitFor({ timeout: 10_000 });
      await muteSwitch(member, "member-a").click();

      const said = wording("members.error.mute_forbidden");

      await page.getByRole("alert").filter({ hasText: said }).first().waitFor({ timeout: 10_000 });
      expect(await mutedState(member, "member-a")).toBe(true);
      expect(kept[0]!.muted).toBe(true);
    } finally {
      await close();
    }
  }, 90_000);
});
