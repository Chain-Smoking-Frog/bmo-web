import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { openRoomInfo, roomInfo } from "./room-info";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, Locator, Page } from "playwright-core";
import type { AvatarRef, RoomMembersView } from "../../apps/web/shared/types";

// A member-list profile picture opens whole (docs/web.md, 「Profile photos」): the room information's members tab draws
// each member by the one profile-photo component, so a finger on a member's picture — the place the owner found it
// missing — opens that member's picture in the same whole-picture viewer that a room's bar and a bubble's face already
// open, standing over the member list, and back closes the picture alone and leaves the view. The member's picture and
// the room's people are served through the page's own routes, since the harness's receiver keeps neither. It drives the
// console tests/support/browser-console.ts stands up; the suite stands up no console, so there it skips. The owner
// asked for the press at a phone's width; it is read at a desk's too.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "room-info", password: "fixture-password-3755" };
const RECORD_CHAT = -9_000_000_000_099;
const MEMBER = { person: 9_000_000_000_101, name: "member-a" };
const FACE_URL = "/api/images/member-face.png";

// The one member, no console user, so the row is the member alone rather than a link to a person's page.
const MEMBERS = {
  members: [{ ...MEMBER, face: MEMBER.person, status: null, account: null, inConsole: false, muted: null, supervisor: null }],
  chatMembers: "listed",
  entry: { letIn: false, takeOut: false, messenger: false, leaves: true },
  mayMute: false,
  supervisors: []
} satisfies RoomMembersView;

// The member's own picture, read off the common list.
const AVATARS: AvatarRef[] = [{ kind: "person", id: MEMBER.person, url: FACE_URL }];

// A one-pixel picture, for the member's face and the viewer that opens it.
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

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

// The room open at a width, its people and the member's picture answered here.
async function roomOpen(width: number, height: number, phone: boolean): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, serviceWorkers: "block", reducedMotion: "reduce", locale: "ko-KR" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

  const page = await context.newPage();

  await page.route(`**/api/rooms/${RECORD_CHAT}/members`, (route) => route.fulfill({ json: MEMBERS }));
  await page.route("**/api/avatars", (route) => route.fulfill({ json: AVATARS }));
  await page.route("**/api/images/**", (route) => route.fulfill({ contentType: "image/png", body: PIXEL }));
  await page.goto(`${origin}/rooms/${RECORD_CHAT}`, { waitUntil: "load" });
  await page.locator("[data-message-id]").first().waitFor({ timeout: 30_000 });

  return { page, close: () => context.close() };
}

// A member's picture, once the face has arrived: the picture stands on a control that opens it whole.
function memberPicture(sheet: Locator): Locator {
  return sheet.getByRole("button", { name: wording("room.aria.avatar_enlarge", { name: MEMBER.name }), exact: true });
}

describe.skipIf(!origin || !touchReady())("a member-list profile picture", () => {
  for (const [width, height, phone] of [[1280, 900, false], [360, 780, true]] as const) {
    test(`opens whole when pressed and closes back to the list, at ${width}px wide`, async () => {
      const { page, close } = await roomOpen(width, height, phone);

      try {
        const sheet = await openRoomInfo(page);
        const picture = memberPicture(sheet);

        await picture.waitFor({ timeout: 20_000 });

        // The member's face is drawn from their picture, the same address the viewer will open.
        const face = picture.locator("img").first();

        expect((await face.getAttribute("src")) ?? "").toContain(FACE_URL);

        // No picture is open before the press; a whole-picture viewer opens over the list after it.
        const viewer = page.getByRole("dialog").filter({ has: page.locator("[data-image-stage]") });

        expect(await viewer.count()).toBe(0);

        if (phone) await picture.tap();
        else await picture.click();

        await viewer.waitFor({ timeout: 10_000 });

        // The viewer holds the very picture the member wears, named for them.
        const opened = viewer.locator("[data-image-stage] img");

        expect((await opened.getAttribute("src")) ?? "").toContain(FACE_URL);
        expect((await opened.getAttribute("alt")) ?? "").toBe(wording("room.label.avatar_of", { name: MEMBER.name }));

        // Closing the picture leaves the member list standing where it was.
        await page.goBack();
        await viewer.waitFor({ state: "detached", timeout: 10_000 });
        await roomInfo(page).waitFor({ timeout: 10_000 });
        await picture.waitFor({ timeout: 10_000 });
      } finally {
        await close();
      }
    }, 90_000);
  }
});
