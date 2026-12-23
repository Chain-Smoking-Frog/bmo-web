import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, Page } from "playwright-core";

// The rooms not added under the settings' messengers section, as a hand works it (docs/web.md, 「Settings」, the
// messengers section): each chat service the reader set a messenger account on stands with a switch keeping or not
// the messages of the rooms that account reads on no list, their own choice, read back as it was set, and a service
// that lists its rooms offers a per-room dialog, whose rooms never added each take their own choice. It drives the
// console tests/support/browser-console.ts stands up, whose receiver lists two chat services and one room of the first
// that was never added, and whose reader here holds an account on both; the suite stands up no console, so there it
// skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
// A reader with their own messenger account on both chat services.
const ACCOUNT = { name: "messenger-keeping", password: "fixture-password-4406" };

// The room of the first chat service that was never added, as the console's stand-in receiver lists it.
const QUIET_ROOM = -9_002_000_000_009;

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

// Whether nothing stands over the middle of what a finger presses.
async function reached(page: Page, selector: string): Promise<boolean> {
  return page.locator(selector).first().evaluate((element) => {
    const box = element.getBoundingClientRect();
    const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);

    return top !== null && (top === element || element.contains(top));
  });
}

describe.skipIf(!origin || !touchReady())("the settings' rooms not added", () => {
  async function opened(width: number, height: number, phone: boolean) {
    const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, serviceWorkers: "block", reducedMotion: "reduce" });
    const at = cookie.indexOf("=");

    await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

    const page = await context.newPage();

    await page.goto(`${origin}/siren?settings=messengers`, { waitUntil: "load" });
    await page.getByRole("tab", { name: wording("settings.label.tab_history") }).click();

    return { context, page };
  }

  // Scrolls a control into view and checks that a finger reaches it before pressing it.
  async function press(page: Page, selector: string): Promise<void> {
    await page.locator(selector).first().scrollIntoViewIfNeeded();
    expect(await reached(page, selector)).toBe(true);
    await page.locator(selector).first().click();
  }

  test("keeps the group's place while it is first read, says a failed read there, and stands no group for no service", async () => {
    const { context, page } = await opened(1280, 900, false);
    const group = page.locator("[data-messenger-keeping]");

    try {
      // Held until the skeleton is seen standing under the group's title and line, then answered as it would be.
      let release = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });

      await page.route("**/api/account/messengers/keeping", async (route) => {
        await held;
        await route.continue();
      });
      await page.goto(`${origin}/siren?settings=messengers`, { waitUntil: "load" });
      await page.getByRole("tab", { name: wording("settings.label.tab_history") }).click();
      await group.locator("[data-keeping-loading]").waitFor({ timeout: 30_000 });
      expect(await group.getByText(wording("messengers.label.keeping_title"), { exact: true }).count()).toBe(1);

      // Each sentence of the group's line stands on a line of its own.
      const intro = group.locator("p").first();

      expect(await intro.evaluate((element) => (element as HTMLElement).innerText.trim().split("\n"))).toEqual(
        wording("messengers.message.keeping_intro").split("\n")
      );
      release();
      await group.locator("[data-keeping-service]").first().waitFor({ timeout: 15_000 });
      expect(await group.locator("[data-keeping-loading]").count()).toBe(0);

      // A first read that failed for no reason given says so in the rows' place, in the pack's words.
      await page.unroute("**/api/account/messengers/keeping");
      await page.route("**/api/account/messengers/keeping", (route) =>
        route.fulfill({ status: 502, contentType: "application/json", body: "{}" })
      );
      await page.goto(`${origin}/siren?settings=messengers`, { waitUntil: "load" });
      await page.getByRole("tab", { name: wording("settings.label.tab_history") }).click();
      await group.locator("[data-keeping-failed]").getByText(wording("messengers.error.keeping_read_failed"), { exact: true }).waitFor({ timeout: 30_000 });
      expect(await group.locator("[data-keeping-loading]").count()).toBe(0);
      expect(await group.locator("[data-keeping-service]").count()).toBe(0);

      // A reader answered no service is shown no group at all.
      await page.unroute("**/api/account/messengers/keeping");
      await page.route("**/api/account/messengers/keeping", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
      await page.goto(`${origin}/siren?settings=messengers`, { waitUntil: "load" });
      await page.locator("[data-messenger='chat-a']").waitFor({ timeout: 30_000 });
      await page.getByRole("tab", { name: wording("settings.label.tab_history") }).click();
      await group.waitFor({ state: "detached", timeout: 15_000 });
    } finally {
      await context.close();
    }
  }, 120_000);

  for (const [width, height, phone] of [[1280, 900, false], [360, 780, true]] as const) {
    test(`switches a chat service's rooms not added off and on, read back as set, ${width}px wide`, async () => {
      const { context, page } = await opened(width, height, phone);
      const service = phone ? "chat-b" : "chat-a";
      const row = `[data-keeping-service='${service}']`;
      const toggle = `${row} [data-keeping-switch]`;

      try {
        await page.locator(row).waitFor({ timeout: 30_000 });
        expect(await page.locator("[data-keeping-service]").count()).toBe(2);
        expect(await page.locator(`[data-keeping-service='chat-b'] [data-keeping-rooms]`).count()).toBe(0);
        await page.locator(row).getByText(wording("messengers.label.keeping_on"), { exact: true }).waitFor();

        await press(page, toggle);
        await page.locator(row).getByText(wording("messengers.label.keeping_off"), { exact: true }).waitFor({ timeout: 15_000 });

        // Read back on a fresh open, as the receiver holds it.
        await page.goto(`${origin}/siren?settings=messengers`, { waitUntil: "load" });
        await page.getByRole("tab", { name: wording("settings.label.tab_history") }).click();
        await page.locator(row).getByText(wording("messengers.label.keeping_off"), { exact: true }).waitFor({ timeout: 30_000 });
        expect(await page.locator(toggle).getAttribute("aria-checked")).toBe("false");

        await press(page, toggle);
        await page.locator(row).getByText(wording("messengers.label.keeping_on"), { exact: true }).waitFor({ timeout: 15_000 });
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`sets a room never added to its own choice and back to its service's, ${width}px wide`, async () => {
      // The room starts following its service, whatever an earlier run left on the console.
      const reset = await fetch(`${origin}/api/account/messengers/chat-a/rooms/${QUIET_ROOM}/keeping`, {
        method: "PUT",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ keep: null })
      });

      expect(reset.ok).toBe(true);

      const { context, page } = await opened(width, height, phone);

      try {
        await page.locator("[data-keeping-service='chat-a'] [data-keeping-rooms]").waitFor({ timeout: 30_000 });
        await press(page, "[data-keeping-service='chat-a'] [data-keeping-rooms]");

        const list = page.locator("[data-keeping-room-list]");
        const quiet = list.locator("[data-keeping-room]").filter({ hasText: "quiet-room" });
        const choice = quiet.locator("[data-keeping-room-choice]");

        await choice.waitFor({ timeout: 15_000 });
        expect((await choice.textContent())?.trim()).toBe(wording("messengers.label.room_keep_follow"));

        // The choice is as wide as its words, so none of it is cut at a phone's width.
        const cut = await choice.evaluate((element) =>
          [element, ...element.querySelectorAll("*")].filter((one) => one.scrollWidth > one.clientWidth).map((one) => one.outerHTML.slice(0, 80))
        );

        expect(cut).toEqual([]);

        await choice.scrollIntoViewIfNeeded();
        await choice.click();
        await page.getByRole("option", { name: wording("messengers.label.room_keep_off"), exact: true }).click();
        await quiet.getByText(wording("messengers.label.room_keep_off"), { exact: true }).waitFor({ timeout: 15_000 });

        // Closed and opened again, the list reads the choice back as the receiver holds it.
        await page.getByRole("button", { name: wording("common.action.close"), exact: true }).last().click();
        await list.waitFor({ state: "detached", timeout: 15_000 });
        await press(page, "[data-keeping-service='chat-a'] [data-keeping-rooms]");
        await quiet.getByText(wording("messengers.label.room_keep_off"), { exact: true }).waitFor({ timeout: 15_000 });

        await choice.click();
        await page.getByRole("option", { name: wording("messengers.label.room_keep_follow"), exact: true }).click();
        await quiet.getByText(wording("messengers.label.room_keep_follow"), { exact: true }).waitFor({ timeout: 15_000 });
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
