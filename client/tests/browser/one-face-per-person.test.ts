import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { openRoomInfo } from "./room-info";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { AvatarRef, ArchivedMessage, RoomMembersView } from "../../apps/web/shared/types";
import type { Browser, Locator, Page } from "playwright-core";

// One person, one face and one place in the line, on the screen (docs/web.md, 「Profile photos」, 「One sender's run is
// one block」 and the room screen's members entry). The harness's room is answered as the console's server answers it
// once it has joined a person's numbers: the room's line carries two lines of one person, said on two chat services
// and joined by the console's account, every number of theirs and the room of their own wearing the one address the
// picture is kept under, and the room's people holding that person once. They stand as one run under one name beside
// one photo the browser holds once, the room's bar wears that same one picture, and the do-not-wake switch stands
// under that one row — at a desk's width and at a phone's, where the face and the switch are what a finger reaches and
// nothing may stand past the window.
// Where the person set no photo in the console the account has no face of its own: each number is answered its own
// chat service's picture, the room keeps its own, and the run stands on the picture of its first line's number, or on
// its letter where that number carries none, never on the newer picture another number of theirs carries.
// Joining the numbers and choosing the face are the server's own, and its tests read them; this reads what the screen
// draws from the answer. It drives the console tests/support/browser-console.ts stands up; the suite stands up no
// console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "room-members", password: "fixture-password-2995" };
const CHAT = -9_000_000_000_099;

// The two numbers one person stands under, the account behind them, the number their one picture is kept under, and a
// second sender whose line parts their run from what came before.
const FIRST = 9_000_000_000_881;
const SECOND = 9_000_000_000_882;
const OTHER = 9_000_000_000_883;
const ACCOUNT_ID = "7";
const FACE = `/api/avatars/person/${SECOND}?v=777`;
const OTHER_FACE = `/api/avatars/person/${OTHER}?v=111`;
const NOW = 1_788_000_000;

// The pictures each number and the room carry where nothing was set in the console: the second number's, the newer,
// is the one a chat service handed in last.
const FIRST_OWN = `/api/avatars/person/${FIRST}?v=555`;
const ROOM_OWN = `/api/avatars/room/${CHAT}?v=222`;

// A one-pixel picture, for every face the screen draws.
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

const said = (messageId: number, senderId: number, senderName: string, sentAt: number, over: Record<string, unknown> = {}): ArchivedMessage => ({
  chatId: CHAT,
  messageId: String(messageId),
  senderId,
  senderName,
  sentAt,
  text: `words ${messageId}`,
  imagePath: null,
  replyToMessageId: null,
  agent: false,
  ...over
});

// The room's line as the console's server answers it: the two numbers of one account carry one identity and the name
// that person last went by, and another person's line stands between them and what came before.
const LINE = {
  messages: [
    said(9_401, OTHER, "Dana", NOW),
    said(9_402, FIRST, "Carol", NOW + 1, { personKey: `a${ACCOUNT_ID}` }),
    said(9_403, SECOND, "Carol", NOW + 2, { personKey: `a${ACCOUNT_ID}` })
  ],
  judgements: [],
  hasMore: false
};

// The console's own picture answer: every number of the account wears the one address the face is kept under, and the
// room of that person's own wears it as its server answers a one-to-one whose person set a photo (「Profile photos」).
const AVATARS: AvatarRef[] = [
  { kind: "person", id: FIRST, url: FACE },
  { kind: "person", id: SECOND, url: FACE },
  { kind: "person", id: OTHER, url: OTHER_FACE },
  { kind: "room", id: CHAT, url: FACE }
];

// The room's people as its server gives them once one account's numbers stand in one row: that person once, under the
// first number their chat service listed, holding the mute read of every number in the row.
const PEOPLE = {
  members: [{ person: FIRST, face: FIRST, name: "Carol", status: null, account: ACCOUNT_ID, inConsole: true, muted: true, supervisor: null }],
  chatMembers: "listed",
  entry: { letIn: false, takeOut: false, messenger: false, leaves: true },
  mayMute: true,
  supervisors: []
} satisfies RoomMembersView;

// The console's picture answer where the person set no photo: each number its own chat service's, the room its own.
const OWN_AVATARS: AvatarRef[] = [
  { kind: "person", id: FIRST, url: FIRST_OWN },
  { kind: "person", id: SECOND, url: FACE },
  { kind: "person", id: OTHER, url: OTHER_FACE },
  { kind: "room", id: CHAT, url: ROOM_OWN }
];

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

// The room open at one size, its line, its pictures and its people answered as the console's server gives them.
async function opened(width: number, height: number, phone: boolean, avatars: AvatarRef[] = AVATARS): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, serviceWorkers: "block", reducedMotion: "reduce", locale: "ko-KR" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route("**/api/avatars", (route) => route.fulfill({ json: avatars }));
  await context.route("**/api/avatars/**", (route) => route.fulfill({ contentType: "image/png", body: PIXEL }));
  await context.route(new RegExp(`/api/rooms/${CHAT}/messages(\\?|$)`), (route) => route.fulfill({ json: LINE }));
  await context.route(`**/api/rooms/${CHAT}/members`, (route) => route.fulfill({ json: PEOPLE }));

  const page = await context.newPage();

  await page.goto(`${origin}/rooms/${CHAT}`, { waitUntil: "load" });
  await page.locator(`[data-message-id="${9_403}"]`).waitFor({ timeout: 30_000 });

  return { page, close: () => context.close() };
}

// How far the page's widest box stands past the window.
async function overflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

// Where each box a finger reaches stands: none past the window's edge, none of nothing. Their count is answered.
async function reached(locator: Locator, width: number, height: number): Promise<number> {
  const boxes = await locator.evaluateAll((nodes) => nodes.map((node) => {
    const box = (node as HTMLElement).getBoundingClientRect();

    return { x: box.x, right: box.right, width: box.width, top: box.top, bottom: box.bottom, height: box.height };
  }));

  expect(boxes.length).toBeGreaterThan(0);

  for (const box of boxes) {
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(width + 1);
    expect(box.top).toBeGreaterThanOrEqual(0);
    expect(box.bottom).toBeLessThanOrEqual(height + 1);
    expect(box.width).toBeGreaterThan(0);
    expect(box.height).toBeGreaterThan(0);
  }

  return boxes.length;
}

describe.skipIf(!origin || !touchReady())("one person's face and run on the screen", () => {
  for (const [where, width, height, phone] of [["a desk", 1_280, 900, false], ["a phone", 360, 780, true]] as const) {
    test(`stands the two numbers of one account as one run, one name and one photo on ${where}`, async () => {
      const { page, close } = await opened(width, height, phone);

      try {
        const names = (await page.locator("[data-name]").allInnerTexts()).map((one) => one.trim());

        // One name for the person, though their lines stand under two numbers, and the other sender keeps their own.
        expect(names.filter((one) => one === "Carol")).toHaveLength(1);
        expect(names.filter((one) => one === "Dana")).toHaveLength(1);

        // The two numbers of one account stand in one run of the line, and the other sender in their own.
        expect(await page.locator("[data-run]").count()).toBe(2);

        // The run's face is drawn once beside its bubbles, from the one address the picture is kept under, wide enough
        // for a finger and inside the window.
        const faces = page.locator(`[data-run] img[src*="${FACE}"]`);

        expect(await reached(faces, width, height)).toBe(1);
        expect(await faces.first().evaluate((node) => (node as HTMLElement).getBoundingClientRect().width)).toBeGreaterThanOrEqual(28);

        // No number of theirs is left asking for a picture of its own, so the browser holds one copy for one person;
        // the other sender still stands on their own picture.
        expect(await page.locator(`img[src*="/person/${FIRST}?"], img[src*="/person/${FIRST}&"]`).count()).toBe(0);
        expect(await page.locator(`img[src*="${OTHER_FACE}"]`).count()).toBe(1);

        // The run's second line carries no name of its own: one head for one run.
        expect(await page.locator(`[data-message-id="${9_403}"] [data-name]`).count()).toBe(0);

        // Nothing stands past the window at this width.
        expect(await overflow(page)).toBeLessThanOrEqual(0);
      } finally {
        await close();
      }
    }, 90_000);

    test(`stands that person once in the room's people, their switch reachable, on ${where}`, async () => {
      const { page, close } = await opened(width, height, phone);

      try {
        const sheet = await openRoomInfo(page, wording("room_info.label.members"));
        const rows = sheet.locator("[data-room-member]");

        await rows.first().waitFor({ timeout: 20_000 });

        // The account stands once, under the first number its chat service listed, and not again under its other.
        expect(await rows.count()).toBe(1);
        expect(await rows.first().getAttribute("data-room-member")).toBe(String(FIRST));

        // The row's face is drawn from the one address, and a finger reaches it inside the window.
        expect(await reached(sheet.locator(`img[data-member-picture][src*="${FACE}"]`), width, height)).toBe(1);

        // The do-not-wake switch stands under that one row, thrown as the mute read of the numbers in it said, and
        // the press writes the number the row stands under.
        await page.route(new RegExp(`/api/rooms/${CHAT}/members/${FIRST}/mutes`), async (route) => {
          await route.fulfill({ json: { muted: false, mayWrite: true } });
        });

        const held = sheet.locator("[data-member-mute]").first();

        await held.waitFor({ timeout: 10_000 });
        expect(await held.getAttribute("aria-checked")).toBe("true");
        await reached(held, width, height);

        const written = page.waitForRequest(
          (one) => one.method() === "DELETE" && new URL(one.url()).pathname.endsWith(`/api/rooms/${CHAT}/members/${FIRST}/mutes`),
          { timeout: 10_000 }
        );

        if (phone) await held.tap();
        else await held.click();

        expect((await written).method()).toBe("DELETE");
        await held.waitFor({ timeout: 10_000 });
        expect(await held.getAttribute("aria-checked")).toBe("false");
        expect(await overflow(page)).toBeLessThanOrEqual(0);
      } finally {
        await close();
      }
    }, 90_000);

    test(`wears that one photo in the room's own bar, and no second copy of it, on ${where}`, async () => {
      const { page, close } = await opened(width, height, phone);

      try {
        // The room's bar wears the picture its person set, the very address the line's face stands on: one picture for
        // one person across the screen, and the browser is handed it once.
        const bar = page.locator(`[data-room-mark] img[src*="${FACE}"]`);

        expect(await reached(bar, width, height)).toBe(1);

        // Every face drawn on the screen stands on one of these two addresses: one picture per person, whatever the
        // number their row stands under.
        const worn = await page.locator("img[data-profile-face]").evaluateAll((nodes) => [...new Set(nodes.map((node) => (node as HTMLImageElement).getAttribute("src") ?? ""))]);

        expect(worn).toHaveLength(2);
        expect(worn.filter((one) => one.endsWith(FACE))).toHaveLength(1);
        expect(worn.filter((one) => one.endsWith(OTHER_FACE))).toHaveLength(1);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
      } finally {
        await close();
      }
    }, 90_000);
  }
});

describe.skipIf(!origin || !touchReady())("one person's numbers where they set no photo in the console", () => {
  for (const [where, width, height, phone] of [["a desk", 1_280, 900, false], ["a phone", 360, 780, true]] as const) {
    test(`stands the run on its first number's own picture, and the room on its own, on ${where}`, async () => {
      const { page, close } = await opened(width, height, phone, OWN_AVATARS);

      try {
        // The run's face is the picture the first line's number carries, inside the window and wide enough for a finger.
        const faces = page.locator(`[data-run] img[src*="${FIRST_OWN}"]`);

        expect(await reached(faces, width, height)).toBe(1);

        // The room's bar keeps the room's own picture, and the newer picture of the second number is worn nowhere.
        expect(await reached(page.locator(`[data-room-mark] img[src*="${ROOM_OWN}"]`), width, height)).toBe(1);
        expect(await page.locator(`img[src*="${FACE}"]`).count()).toBe(0);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
      } finally {
        await close();
      }
    }, 90_000);

    test(`stands the run on its letter where its first number carries no picture, on ${where}`, async () => {
      const { page, close } = await opened(width, height, phone, OWN_AVATARS.filter((one) => !(one.kind === "person" && one.id === FIRST)));

      try {
        // The run that opens on the pictureless number stands as its letter, not on its other number's picture.
        const run = page.locator("[data-run]").filter({ has: page.locator(`[data-message-id="${9_402}"]`) });
        const face = run.locator("[data-profile-face]").first();

        await face.waitFor({ timeout: 10_000 });
        expect(await face.locator("img").count()).toBe(0);
        expect((await face.innerText()).trim()).toBe("C");
        await reached(face, width, height);
        expect(await page.locator(`img[src*="${FACE}"]`).count()).toBe(0);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
      } finally {
        await close();
      }
    }, 90_000);
  }
});
