import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, BrowserContext, Page } from "playwright-core";

// The sidebar holds the rooms that have been added and none that was not, though the owner's words stand in it
// (docs/web.md, 「Sidebar」), on a desk's width and in a phone's drawer alike. Its new chat button offers the
// administrator a menu of the two ways to bring a room in: the room add dialog, which brings such a room in at once,
// and once its registration is removed it leaves, and lists the contacts of the reader's own account, searching the
// service for a name no contact holds; and the room open dialog, which opens a console room and goes to it. A member whose rooms section writes has the second way
// alone, and the button opens its dialog with no menu. It drives the console tests/support/browser-console.ts stands
// up, whose receiver lists one such room beside the added ones; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "sidebar-rooms", password: "fixture-password-2941" };
const WRITER = { name: "room-writer", password: "fixture-password-2401" };
const RECORD_CHAT = -9_000_000_000_099;
const NUMBERED_CHAT = -9_002_000_000_001;

const WIDE = { width: 1280, height: 800 };
const PHONE = { width: 360, height: 740 };

let browser: Browser | null = null;
let cookie = "";
let writerCookie = "";

async function signedIn(account: { name: string; password: string }): Promise<string> {
  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(account) });

  expect(login.ok).toBe(true);

  return login.headers.get("set-cookie")!.split(";")[0]!;
}

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  cookie = await signedIn(ACCOUNT);
  writerCookie = await signedIn(WRITER);
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

async function contextFor(size: { width: number; height: number }, signedCookie = cookie): Promise<BrowserContext> {
  const phone = size.width < 640;
  const context = await browser!.newContext({ viewport: size, hasTouch: phone, isMobile: phone, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = signedCookie.indexOf("=");

  await context.addCookies([{ name: signedCookie.slice(0, at), value: signedCookie.slice(at + 1), url: origin! }]);

  return context;
}

// The rooms the sidebar shows, by name, once the added rooms stand in it; a phone's drawer is opened first.
async function shownRooms(page: Page, phone: boolean): Promise<string[]> {
  await page.goto(`${origin}/siren`, { waitUntil: "load" });

  const rooms = page.getByRole("navigation", { name: wording("common.label.room") });
  const used = rooms.getByRole("link", { name: /unread-room/ });

  // The title bar's toggle answers only once the page has hydrated, so a tap that opened nothing is made again.
  for (let tap = 0; phone && tap < 10 && !(await used.isVisible()); tap += 1) {
    await page.locator("[data-title-bar] [data-slot='toggle']").tap();
    await used.waitFor({ timeout: 2_000 }).catch(() => undefined);
  }
  await used.waitFor({ timeout: 20_000 });

  return (await rooms.getByRole("link").allInnerTexts()).map((text) => text.replace(/\s+/g, " ").trim());
}

// The new chat button's menu, opened, with its items' names; a test then chooses one of them.
async function newChatMenu(page: Page): Promise<string[]> {
  await page.locator("[data-new-chat]:visible").click();

  const items = page.getByRole("menuitem");

  await items.first().waitFor({ timeout: 20_000 });

  return (await items.allInnerTexts()).map((text) => text.trim());
}

describe.skipIf(!origin || !touchReady())("the sidebar's rooms", () => {
  for (const [width, size] of [["a desk's width", WIDE], ["a phone", PHONE]] as const) {
    test(`hold the added rooms and leave out the one the owner speaks in but never added, on ${width}`, async () => {
      const context = await contextFor(size);

      try {
        const shown = await shownRooms(await context.newPage(), size === PHONE);

        expect(shown.some((name) => name.includes("unread-room"))).toBe(true);
        expect(shown.some((name) => name.includes("record-room"))).toBe(true);
        expect(shown.some((name) => name.includes("numbered-room"))).toBe(false);
      } finally {
        await context.close();
      }
    }, 90_000);
  }

  test("the room added from the room add dialog stands at once, says the mode it was added in, and leaves once its registration is removed", async () => {
    const context = await contextFor(WIDE);

    try {
      const page = await context.newPage();

      expect((await shownRooms(page, false)).some((name) => name.includes("numbered-room"))).toBe(false);

      await newChatMenu(page);
      await page.getByRole("menuitem", { name: wording("room.action.new_chat_add") }).click();

      const dialog = page.getByRole("dialog", { name: wording("room.title.room_add") });

      await dialog.getByRole("button", { name: wording("room.label.room_add_service") }).click();
      await page.getByRole("option", { name: wording("room.label.road_other", { key: "chat-a" }) }).click();
      await dialog.getByRole("option", { name: /numbered-room/ }).locator("button").click();
      await dialog.getByRole("button", { name: wording("common.action.add") }).click();
      await dialog.waitFor({ state: "hidden", timeout: 20_000 });

      const rooms = page.getByRole("navigation", { name: wording("common.label.room") });

      await rooms.getByRole("link", { name: /numbered-room/ }).waitFor({ timeout: 20_000 });

      // Opened again, the dialog says the room was added already.
      await newChatMenu(page);
      await page.getByRole("menuitem", { name: wording("room.action.new_chat_add") }).click();
      await dialog.getByRole("button", { name: wording("room.label.room_add_service") }).click();
      await page.getByRole("option", { name: wording("room.label.road_other", { key: "chat-a" }) }).click();

      const line = dialog.getByRole("option", { name: /numbered-room/ });

      await line.getByText(wording("room.label.room_add_held_added")).waitFor({ timeout: 20_000 });
      // Closed by its corner close; where the service chosen counts as a change, leaving asks first and is discarded.
      await dialog.getByRole("button", { name: wording("common.action.close"), exact: true }).first().click();

      const discard = page.getByRole("button", { name: wording("common.action.discard"), exact: true });

      await Promise.race([discard.waitFor({ timeout: 20_000 }).then(() => discard.click()), dialog.waitFor({ state: "hidden", timeout: 20_000 })]);
      await dialog.waitFor({ state: "hidden", timeout: 20_000 });

      expect((await page.request.post(`${origin}/api/rooms/${NUMBERED_CHAT}/remove`)).ok()).toBe(true);
      expect((await shownRooms(page, false)).some((name) => name.includes("numbered-room"))).toBe(false);
    } finally {
      await context.close();
    }
  }, 120_000);

  test("the room add dialog lists the contacts of the signed-in person's own account, and says so", async () => {
    const context = await contextFor(WIDE);

    try {
      const page = await context.newPage();

      await shownRooms(page, false);
      await newChatMenu(page);
      await page.getByRole("menuitem", { name: wording("room.action.new_chat_add") }).click();

      const dialog = page.getByRole("dialog", { name: wording("room.title.room_add") });

      await dialog.getByRole("button", { name: wording("room.label.room_add_service") }).click();
      await page.getByRole("option", { name: wording("room.label.road_other", { key: "chat-a" }) }).click();
      await dialog.getByRole("tab", { name: wording("room.label.room_add_tab_contacts") }).click();

      const contacts = dialog.getByRole("listbox", { name: wording("room.label.room_add_tab_contacts") });

      await contacts.getByRole("option").first().waitFor({ timeout: 20_000 });

      expect(await contacts.getByRole("option").allInnerTexts()).toEqual([expect.stringMatching(/^contact-of-account-\d+\b/)]);
      await dialog.getByText(wording("room.message.room_add_contacts_mine"), { exact: true }).waitFor({ timeout: 5_000 });
    } finally {
      await context.close();
    }
  }, 120_000);

  test("on a phone, a name no contact holds is searched on the service, every person found offered to pick and none opened, and nobody found said", async () => {
    const context = await contextFor(PHONE);

    try {
      const page = await context.newPage();

      await shownRooms(page, true);
      await newChatMenu(page);
      await page.getByRole("menuitem", { name: wording("room.action.new_chat_add") }).tap();

      const dialog = page.getByRole("dialog", { name: wording("room.title.room_add") });
      const service = wording("room.label.road_other", { key: "chat-a" });

      await dialog.getByRole("button", { name: wording("room.label.room_add_service") }).tap();
      await page.getByRole("option", { name: service }).tap();
      await dialog.getByRole("tab", { name: wording("room.label.room_add_tab_contacts") }).tap();
      await dialog.getByRole("listbox", { name: wording("room.label.room_add_tab_contacts") }).getByRole("option").first().waitFor({ timeout: 20_000 });

      const search = dialog.getByRole("textbox", { name: wording("room.label.room_add_search") });
      const find = dialog.getByRole("button", { name: wording("room.label.room_add_people_search", { service }) });
      const add = page.getByRole("button", { name: wording("common.action.add") });

      // No contact holds the name, so the list says so and the service may be searched for it.
      await search.fill("far-person");
      const noMatch = dialog.getByText(wording("room.status.room_add_no_match"), { exact: true });

      await noMatch.waitFor({ timeout: 5_000 });

      // The search is held until its place is seen kept by a skeleton under the button that asked, which spins.
      let release: () => void = () => {};
      const held = new Promise<void>((resolve) => (release = resolve));

      await context.route(/\/api\/room-add\/[^/]+\/people\?/, async (route) => {
        await held;
        await route.fallback();
      });
      await find.tap();
      await dialog.getByRole("status", { name: wording("room.status.room_add_people_loading", { service }) }).waitFor({ timeout: 5_000 });
      release();

      const people = dialog.getByRole("listbox", { name: wording("room.label.room_add_people", { service }) });

      await people.getByRole("option").first().waitFor({ timeout: 20_000 });

      // The people found take the place of the line that said no contact holds the name.
      expect(await noMatch.count()).toBe(0);

      // Both people of the name are offered, neither chosen for the reader, and nothing can be added yet.
      expect(await people.getByRole("option").count()).toBe(2);
      expect(await people.getByRole("option", { selected: true }).count()).toBe(0);
      expect(await add.isDisabled()).toBe(true);

      // The search's rows lie inside a phone's width, each at least a button's height, as a contact's row is.
      const rows = await people.getByRole("option").evaluateAll((options) => options.map((option) => option.getBoundingClientRect()).map((box) => ({ left: box.left, right: box.right, height: box.height })));

      for (const row of rows) {
        expect(row.left).toBeGreaterThanOrEqual(0);
        expect(row.right).toBeLessThanOrEqual(PHONE.width);
        expect(row.height).toBeGreaterThanOrEqual(32);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(PHONE.width);

      // The second one picked is the one chosen, and the dialog says a one-to-one starts with that person.
      await people.getByRole("option").nth(1).locator("button").tap();
      expect(await people.getByRole("option").nth(1).getAttribute("aria-selected")).toBe("true");
      expect(await people.getByRole("option").nth(0).getAttribute("aria-selected")).toBe("false");
      await dialog.getByText(wording("room.message.room_add_person_one_to_one"), { exact: true }).waitFor({ timeout: 5_000 });
      expect(await add.isDisabled()).toBe(false);

      // Another name lets the search and its pick go; a name nobody holds is said plainly.
      await search.fill("nobody-here");
      await find.tap();
      await dialog.getByText(wording("room.status.room_add_no_people", { service }), { exact: true }).waitFor({ timeout: 20_000 });
      expect(await add.isDisabled()).toBe(true);

      // With a found person chosen, Back takes the dialog away and leaves the page where it stood; the dialog keeps
      // no unsaved-changes guard (docs/web.md, 「Sidebar」), so nothing is asked.
      await search.fill("far-person");
      await find.tap();
      await people.getByRole("option").first().waitFor({ timeout: 20_000 });
      await people.getByRole("option").first().locator("button").tap();

      const address = page.url();

      await page.goBack();
      await dialog.waitFor({ state: "hidden", timeout: 10_000 });
      expect(page.url()).toBe(address);
      expect(await page.getByRole("button", { name: wording("common.action.discard"), exact: true }).count()).toBe(0);
    } finally {
      await context.close();
    }
  }, 120_000);

  test("the administrator's new chat menu holds every way, and its console room opens the room open dialog that goes to the room made", async () => {
    const context = await contextFor(WIDE);
    const asked: unknown[] = [];

    // The receiver's stand-in adds chat service rooms alone, so the room the dialog makes is answered here as the
    // record room the fixture lists.
    await context.route(/\/api\/rooms$/, async (route) => {
      if (route.request().method() !== "POST") return route.fallback();

      asked.push(route.request().postDataJSON());

      return route.fulfill({ json: { chatId: RECORD_CHAT, title: "made-room" } });
    });

    try {
      const page = await context.newPage();

      await shownRooms(page, false);
      expect(await newChatMenu(page)).toEqual([
        wording("room.action.new_chat_add"),
        wording("room.action.new_chat_open"),
        wording("room.action.new_chat_share"),
        wording("room.action.new_chat_join")
      ]);
      await page.getByRole("menuitem", { name: wording("room.action.new_chat_open") }).click();

      const dialog = page.getByRole("dialog", { name: wording("room.title.room_open") });

      await dialog.getByRole("textbox", { name: wording("room.label.room_open_title") }).fill("made-room");
      await dialog.getByRole("button", { name: wording("room.action.room_open") }).click();
      await dialog.waitFor({ state: "hidden", timeout: 20_000 });
      await page.waitForURL(`**/rooms/${RECORD_CHAT}`, { timeout: 20_000 });

      // Nobody was picked, so the room is asked for with no people and no organisations, the agents standing as the
      // dialog opened.
      expect(asked).toEqual([{ title: "made-room", accounts: [], units: [], supervisors: expect.any(Array) }]);
    } finally {
      await context.close();
    }
  }, 120_000);

  test("a member whose rooms section writes is offered the console's ways, a room added from a chat service not among them", async () => {
    const context = await contextFor(WIDE, writerCookie);

    try {
      const page = await context.newPage();

      await page.goto(`${origin}/`, { waitUntil: "load" });

      const button = page.locator("[data-new-chat]:visible");

      await button.waitFor({ timeout: 20_000 });
      expect(await button.getAttribute("aria-label")).toBe(wording("room.title.new_chat"));

      const items = page.getByRole("menuitem");

      // The button answers only once the page has hydrated, so a press that opened nothing is made again.
      for (let press = 0; press < 10 && !(await items.first().isVisible()); press += 1) {
        await button.click();
        await items.first().waitFor({ timeout: 2_000 }).catch(() => undefined);
      }

      expect((await items.allInnerTexts()).map((text) => text.trim())).toEqual([
        wording("room.action.new_chat_open"),
        wording("room.action.new_chat_share"),
        wording("room.action.new_chat_join")
      ]);
    } finally {
      await context.close();
    }
  }, 120_000);
});
