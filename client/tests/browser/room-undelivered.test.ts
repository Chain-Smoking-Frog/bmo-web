import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";
import { fileSizeText } from "../../apps/web/shared/file-sizes";

import type { Browser, BrowserContext, Page } from "playwright-core";
import type { ArchivedMessage } from "../../apps/web/shared/types";

// A message a chat service of the room did not take, as its writer meets it on a wide screen and on a phone
// (docs/web.md, the room screen's section on a message being sent): the mark beside its time names the service and opens
// on why, and an act the service did not take is said once in the notice at the top. The room's line and the act's answer
// are given through the page's routes. It drives the console tests/support/browser-console.ts stands up; the suite
// stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "agent-topbar", password: "fixture-password-1558" };
const ROOM = 43;
const OWNER_SENDER = 1;
const TEST_MS = 120_000;
const at = Math.floor(Date.now() / 1000);

const said = (messageId: string, text: string, more: Partial<ArchivedMessage> = {}): ArchivedMessage => ({
  chatId: ROOM, messageId, senderId: OWNER_SENDER, senderName: "owner", sentAt: at - 600 + Number(messageId) - 9000, text, imagePath: null, replyToMessageId: null, ...more
});
const LINE: ArchivedMessage[] = [
  said("9000", "went"),
  said("9001", "did not go", { undelivered: [{ provider: "telegram", reason: "refused", code: "read-only" }] }),
  said("9002", "no road", { undelivered: [{ provider: "", reason: "no-road", code: null }] }),
  said("9004", "account off", { undelivered: [{ provider: "teams", reason: "refused", code: "account-unavailable" }] }),
  said("9005", "chat unready", { undelivered: [{ provider: "teams", reason: "refused", code: "read-only" }] }),
  said("9006", "unconfirmed", { undelivered: [{ provider: "teams", reason: "refused", code: "failed", unsure: true }] }),
  said("9007", "files did not go", {
    // The page carried none of the files, and the record names them under the protocol's own code.
    undelivered: [{ provider: "telegram", reason: "refused", code: "no-picture-sent", files: [{ name: "look.png", bytes: 1024 * 1024 }] }]
  }),
  said("9003", "words went, files did not", {
    // The service took the message and left four files out; the record names them and measures what it was told.
    undelivered: [
      {
        provider: "teams",
        reason: "refused",
        code: "partly",
        files: [
          { name: "holiday.png", bytes: 3 * 1024 * 1024 },
          { name: "notes.txt" },
          { name: "sheet.pdf", bytes: 2048 },
          { name: "plan.docx", bytes: 1024 }
        ]
      }
    ]
  })
];

const SCREENS = [
  { name: "a wide screen", viewport: { width: 1280, height: 900 } },
  { name: "a phone", viewport: { width: 360, height: 780 } }
] as const;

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

async function opened(viewport: { width: number; height: number }): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser!.newContext({ viewport, serviceWorkers: "block", reducedMotion: "reduce" });
  const cut = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, cut), value: cookie.slice(cut + 1), url: origin! }]);
  await context.route(/\/api\/control$/, (route) => route.fulfill({ json: { reachable: true, ownerChatId: 42 } }));
  await context.route(new RegExp(`/api/rooms/${ROOM}/messages(\\?|$)`), (route) => {
    const after = new URL(route.request().url()).searchParams.get("after");

    return route.fulfill({ json: { messages: LINE.filter((one) => after === null || Number(one.messageId) > Number(after)), judgements: [], hasMore: false } });
  });
  await context.route(new RegExp(`/api/rooms/${ROOM}/messages/9000/pin$`), (route) =>
    route.fulfill({ json: { messageId: "9000", notCarried: [{ provider: "kakao", reason: "refused", code: "unchangeable" }] } })
  );

  const page = await context.newPage();

  await page.goto(`${origin}/rooms/${ROOM}`, { waitUntil: "load" });
  await page.locator('[data-message="m9002"]').waitFor({ timeout: 60_000 });

  return { context, page };
}

describe.skipIf(!origin || !touchReady())("a message a chat service did not take", () => {
  for (const screen of SCREENS) {
    test(`is marked with the service and opens on why on ${screen.name}`, async () => {
      const { context, page } = await opened(screen.viewport);

      try {
        const mark = (id: string) => page.locator(`[data-message="m${id}"] [data-send-undelivered]`);

        expect(await mark("9000").count()).toBe(0);

        for (const [id, title, why] of [
          ["9001", wording("room.status.undelivered", { name: wording("room.label.road_telegram") }), wording("room.error.carry_read_only")],
          ["9002", wording("room.status.undelivered_any"), wording("room.error.carry_no_road")],
          // A service that took the message up but cannot speak in the account now says the account, never a disconnection.
          ["9004", wording("room.status.undelivered", { name: wording("room.label.road_teams") }), wording("room.error.carry_box_held")],
          // A send a person's own client page could not carry, and a send it could not prove, each say what they are.
          ["9005", wording("room.status.undelivered", { name: wording("room.label.road_teams") }), wording("room.error.carry_chat_unready")],
          ["9006", wording("room.status.undelivered_unsure", { name: wording("room.label.road_teams") }), wording("room.error.carry_send_unconfirmed")]
        ] as const) {
          expect(await mark(id).getAttribute("aria-label")).toBe(title);
          await mark(id).click();

          const menu = page.getByRole("menu");

          await menu.waitFor();
          expect((await menu.innerText()).split("\n").map((line) => line.trim()).filter(Boolean)).toEqual([title, why]);

          const box = (await menu.boundingBox())!;

          expect(box.x).toBeGreaterThanOrEqual(0);
          expect(box.x + box.width).toBeLessThanOrEqual(screen.viewport.width);
          await page.keyboard.press("Escape");
          await menu.waitFor({ state: "detached" });
        }

        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(screen.viewport.width);
      } finally {
        await context.close();
      }
    }, TEST_MS);

    test(`names the files a service left out on ${screen.name}`, async () => {
      const { context, page } = await opened(screen.viewport);

      try {
        const mark = page.locator('[data-message="m9003"] [data-send-undelivered]');
        const allMark = page.locator('[data-message="m9007"] [data-send-undelivered]');

        // The words went, so the mark says the send was part only, and the menu says which files did not go.
        const title = wording("room.status.undelivered_partly", { name: wording("room.label.road_teams") });
        const files = wording("room.error.carry_files", {
          // Each file that did not go, named, with the size the console itself measures where the record holds one.
          names: `holiday.png (${fileSizeText(3 * 1024 * 1024)}), notes.txt, sheet.pdf (${fileSizeText(2048)}), ${wording("room.error.carry_files_more", { n: 1 })}`
        });

        expect(await mark.getAttribute("aria-label")).toBe(title);

        await mark.click();

        const menu = page.getByRole("menu");

        await menu.waitFor();
        expect((await menu.innerText()).split("\n").map((line) => line.trim()).filter(Boolean)).toEqual([
          title,
          wording("room.error.carry_partly"),
          files
        ]);

        const box = (await menu.boundingBox())!;

        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(screen.viewport.width);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(screen.viewport.width);
        await page.keyboard.press("Escape");
        await menu.waitFor({ state: "detached" });

        // Where none of the files went, the line says none went and names them; the mark is the plain one.
        const allTitle = wording("room.status.undelivered", { name: wording("room.label.road_telegram") });
        const allFiles = wording("room.error.carry_files", { names: `look.png (${fileSizeText(1024 * 1024)})` });

        expect(await allMark.getAttribute("aria-label")).toBe(allTitle);

        await allMark.click();

        const allMenu = page.getByRole("menu");

        await allMenu.waitFor();
        expect((await allMenu.innerText()).split("\n").map((line) => line.trim()).filter(Boolean)).toEqual([
          allTitle,
          wording("room.error.carry_no_files"),
          allFiles
        ]);

        const allBox = (await allMenu.boundingBox())!;

        expect(allBox.x).toBeGreaterThanOrEqual(0);
        expect(allBox.x + allBox.width).toBeLessThanOrEqual(screen.viewport.width);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(screen.viewport.width);
        await page.keyboard.press("Escape");
        await allMenu.waitFor({ state: "detached" });
      } finally {
        await context.close();
      }
    }, TEST_MS);

    test(`says an act the service did not take on ${screen.name}`, async () => {
      const { context, page } = await opened(screen.viewport);

      try {
        await page.locator('[data-message="m9000"] [data-bubble]').first().click({ button: "right" });
        await page.getByRole("menuitem", { name: wording("room.action.pin") }).click();

        const title = page.getByText(wording("room.error.act_not_carried", { names: wording("room.label.road_kakao") }));

        await title.waitFor();
        await page.getByText(wording("room.error.carry_unchangeable")).waitFor();

        const box = (await title.boundingBox())!;

        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(screen.viewport.width);
      } finally {
        await context.close();
      }
    }, TEST_MS);
  }
});
