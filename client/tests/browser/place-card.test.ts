import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium, devices } from "playwright-core";

import { BROWSER_HOOK_MS, centreOf, fingerOn, touchReady } from "./touch";

import type { Browser } from "playwright-core";

// A shared place stands as a card in place of the archive's words for it, leading to the map (docs/web.md, the room
// screen's place card). The harness browser-console.ts seeds two into PLACE_CHAT: person-b's live location (m1) and
// a venue the reader shared (m2). It drives the console that harness stands up, so the suite skips this where none
// is served.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "pictures", password: "fixture-password-2262" };
const PLACE_CHAT = 48;
const LIVE_MAP = "https://www.google.com/maps/search/?api=1&query=37.5665,126.978";

let browser: Browser | null = null;
let cookie = "";

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ACCOUNT) });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  browser = await chromium.launch({ args: ["--use-angle=swiftshader"] });
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

// The room on a desk or a phone, the map's own site answered by the test so no press leaves the machine.
async function room(device: "desk" | "phone") {
  const context = await browser!.newContext({ ...(device === "desk" ? { viewport: { width: 1280, height: 1000 } } : { ...devices["Pixel 5"], viewport: { width: 360, height: 780 } }), serviceWorkers: "block" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route("https://www.google.com/**", (route) => route.fulfill({ contentType: "text/html", body: "map" }));

  const page = await context.newPage();

  await page.goto(`${origin}/rooms/${PLACE_CHAT}`, { waitUntil: "load" });
  await page.locator('[data-message="m1"] [data-place]').scrollIntoViewIfNeeded();

  return { context, page };
}

describe.skipIf(!origin || !touchReady())("a shared place", () => {
  for (const device of ["desk", "phone"] as const) {
    test(`stands as a card within its bubble in place of the words, on either side, on a ${device}`, async () => {
      const { context, page } = await room(device);

      try {
        const drawn = await page.evaluate(() =>
          ["m1", "m2"].map((id) => {
            const row = document.querySelector(`[data-message="${id}"]`)!;
            const card = row.querySelector<HTMLAnchorElement>("[data-place]")!;
            const bubble = row.querySelector("[data-bubble]")!.getBoundingClientRect();
            const box = card.getBoundingClientRect();
            const clock = row.querySelector("[data-clock]")!.getBoundingClientRect();

            return {
              href: card.href,
              detail: card.querySelector("[data-place-detail]")!.textContent!.trim(),
              // The sender's name is marked as words too.
              words: row.querySelector("[data-words]:not([data-name])") !== null,
              preview: row.querySelector("[data-link-preview]") !== null,
              inside: box.left >= bubble.left && box.right <= bubble.right,
              clipped: card.scrollWidth > card.clientWidth,
              clockUnder: clock.top >= box.bottom,
              mine: row.hasAttribute("data-mine")
            };
          })
        );
        const standing = { words: false, preview: false, inside: true, clipped: false, clockUnder: true };

        expect(drawn).toEqual([
          { ...standing, href: LIVE_MAP, detail: "37.56650, 126.97800", mine: false },
          { ...standing, href: "https://www.google.com/maps/search/?api=1&query=-33.8568,151.2153", detail: "1 Example Street, Example District, Example City 00000", mine: true }
        ]);
      } finally {
        await context.close();
      }
    }, 90_000);
  }

  test("opens the map in a new tab on a finger's tap, and chooses the message on a finger's hold", async () => {
    const { context, page } = await room("phone");

    try {
      const finger = await fingerOn(page);
      const card = '[data-message="m1"] [data-place]';
      const [map] = await Promise.all([context.waitForEvent("page"), finger.tap(await centreOf(page, card))]);

      await map.waitForURL(LIVE_MAP);
      expect(await page.getByRole("menu").count()).toBe(0);
      await map.close();

      await finger.press(await centreOf(page, card));
      // Choosing has opened, and the hold's end opened no map.
      await page.waitForFunction(() => document.querySelector('[data-message="m1"]')!.classList.contains("cursor-pointer"));
      expect(context.pages()).toHaveLength(1);
    } finally {
      await context.close();
    }
  }, 90_000);
});
