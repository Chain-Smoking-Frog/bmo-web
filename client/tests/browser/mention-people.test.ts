import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, BrowserContext } from "playwright-core";

// An @ in a room offers every person the room lists (docs/web.md, the room screen's mention section): a pick writes the
// name behind its @, the list stays shut after Esc through the key's release, and the words go out with the @ off and
// the person told by the span their name stands at.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up, and serves
// the room's answerers and people through the page's own routes.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "mention-agents", password: "fixture-password-2346" };
const CHAT = -9_000_000_000_098;
const PEOPLE = [
  { name: "person-a", person: 9_000_000_000_201, account: null },
  { name: "person-b", person: 9_000_000_000_202, account: null }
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

async function open(width: number, height: number, said: unknown[]): Promise<BrowserContext> {
  const context = await browser!.newContext({ viewport: { width, height }, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route(new RegExp(`/api/rooms/${CHAT}/answerers$`), (route) => route.fulfill({ json: { default: "", voice: null, agents: [] } }));
  await context.route(new RegExp(`/api/rooms/${CHAT}/mentionable$`), (route) => route.fulfill({ json: { people: PEOPLE } }));
  await context.route(new RegExp(`/api/rooms/${CHAT}/say$`), async (route) => {
    said.push(route.request().postDataJSON());
    await route.fulfill({ status: 500, json: { statusCode: 500, message: "stopped here" } });
  });

  return context;
}

describe.skipIf(!origin || !touchReady())("the people an @ offers", () => {
  for (const [width, height] of [[1280, 900], [360, 780]] as const) {
    test(`are every one the room lists, written behind an @, and go out as spans at ${width}`, async () => {
      const said: unknown[] = [];
      const context = await open(width, height, said);
      const page = await context.newPage();

      try {
        await page.goto(`${origin}/rooms/${CHAT}`, { waitUntil: "domcontentloaded" });

        const box = page.locator("[data-composer-words]").first();

        await box.waitFor({ timeout: 30_000 });
        await page.waitForTimeout(2_500);
        await box.click();
        await box.type("hi @", { delay: 40 });
        await page.locator("[data-mentions]").waitFor({ timeout: 30_000 });

        const names = (await page.locator("[data-mentions] [role='option'] [data-mention-name]").allInnerTexts()).map((name) => name.trim());

        expect(names).toEqual(["person-a", "person-b"]);

        // Esc puts the list away and the key's release does not bring it back.
        await box.press("Escape");
        await page.waitForTimeout(300);
        expect(await page.locator("[data-mentions]").count()).toBe(0);

        await box.press("Backspace");
        await box.type("@", { delay: 40 });
        await page.locator("[data-mentions]").waitFor({ timeout: 30_000 });
        await box.press("Enter");

        expect(await box.innerText()).toBe("hi @person-a ");
        expect(await page.locator("[data-mentions]").count()).toBe(0);

        await box.type("ok", { delay: 40 });
        await box.press("Enter");
        await page.waitForTimeout(1_000);

        expect(said[0]).toMatchObject({ text: "hi person-a ok", mentions: [{ offset: 3, length: 8, person: PEOPLE[0]!.person }] });
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
