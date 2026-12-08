import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { openRoomInfo } from "./room-info";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser } from "playwright-core";

// A picture set in the console (docs/web.md, 「Profile photos」): one's own in the account settings, kept by the account
// service, and a room's from the room's menu, kept by the receiver, each a file picked, shown in its place, saved through
// the console's own picture route, and taken away: one's own to no picture, since nothing stands in for it, a room's back
// to the provider's. Those routes' answers are served through the page's own routes. It drives the console
// tests/support/browser-console.ts stands up; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "pictures", password: "fixture-password-2262" };
// A room every account of the console under test reads (tests/support/browser-console.ts, the rooms each account reads).
const READ_CHAT = -9_002_000_000_003;
// The sender the harness links to this account: one's own picture is set for it, the account being no owner.
const OWN_SENDER = 9;
// One grey pixel.
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg==", "base64");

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

describe.skipIf(!origin || !touchReady())("a picture set in the console", () => {
  for (const [width, height, phone] of [[1280, 900, false], [360, 780, true]] as const) {
    test(`is picked, shown, saved and cleared, for oneself and for a room, ${width}px wide`, async () => {
      const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, serviceWorkers: "block", reducedMotion: "reduce" });
      const at = cookie.indexOf("=");
      const asked: string[] = [];

      let ownSet = false;

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
      // One's own picture, once saved, stands in the list every screen reads, so its delete is offered.
      await context.route(/\/api\/avatars(?:\?.*)?$/, async (route) => {
        const kept = (await (await route.fetch()).json()) as unknown[];

        await route.fulfill({ json: ownSet ? [...kept, { kind: "person", id: OWN_SENDER, url: `/api/avatars/person/${OWN_SENDER}?v=1` }] : kept });
      });
      await context.route(/\/api\/(?:avatars\/(?:person|room)\/|account\/picture$)/, async (route) => {
        const request = route.request();

        // A picture is read at the same address it is set at, and only what sets or drops one is answered here.
        if (request.method() === "GET") return await route.fallback();
        asked.push(`${request.method()} ${new URL(request.url()).pathname.replace(/^.*\/api/, "")}`);
        ownSet = request.method() === "PUT" ? true : request.method() === "DELETE" ? false : ownSet;
        await route.fulfill({ json: { items: [] } });
      });
      // The room's picture stands for whoever governs the room, which the receiver of the console under test judges
      // by its own leaders; the room tried here is answered as governed.
      await context.route(/\/api\/rooms\/-?\d+\/governance$/, async (route) => await route.fulfill({ json: { governs: true } }));

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/siren?settings=account`, { waitUntil: "load" });

        const own = page.locator("[data-picture-setting='own']");

        await own.waitFor({ timeout: 30_000 });
        await own.locator("input[type=file]").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: PIXEL });
        await own.locator("[data-picture-save]").click();
        await page.getByText(wording("picture.message.saved")).waitFor({ timeout: 10_000 });
        await own.locator("[data-picture-clear]").click();
        await page.getByText(wording("picture.message.removed")).waitFor({ timeout: 10_000 });

        await page.goto(`${origin}/rooms/${READ_CHAT}`, { waitUntil: "load" });
        await page.locator("[data-message]").first().waitFor({ timeout: 30_000 });
        await (await openRoomInfo(page)).locator("[data-room-info-set-picture]").click();

        const room = page.locator("[data-picture-setting='room']");

        await room.waitFor({ timeout: 10_000 });
        await room.locator("input[type=file]").setInputFiles({ name: "room.png", mimeType: "image/png", buffer: PIXEL });
        await room.locator("[data-picture-save]").click();
        await page.getByText(wording("picture.message.saved")).waitFor({ timeout: 10_000 });

        expect(asked).toEqual(["PUT /account/picture", "DELETE /account/picture", `PUT /avatars/room/${READ_CHAT}`]);
      } finally {
        await context.close();
      }
    }, 90_000);
  }
});
