import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, fingerOn, touchReady } from "./touch";

import type { ArchivedMessage, MessagePage } from "../../apps/web/shared/types";
import type { Browser, BrowserContext, Page } from "playwright-core";

// A `Job#<number>` in a room message opens that item's dialog through `?todo=`, and a number naming no readable item
// opens none (docs/web.md, 「A bubble reads as its message does in the chat」). The room is a fixture served through
// the page's own routes, an agent's markdown bubble and a person's plain one. The item is the one the job stand-in of
// tests/support/browser-console.ts keeps on a member's own board; an administrator's board does not carry it, so
// their read of it alone is answered through the page's routes too. The suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const MEMBER = { name: "agent-room-person", password: "fixture-password-3962" };
const ADMINISTRATOR = { name: "pictures", password: "fixture-password-2262" };
const CHAT = -100_000_004_985;
// A number the job stand-in holds no item under.
const UNKNOWN = 4984;

let browser: Browser | null = null;
let member = "";
let administrator = "";
let item = 0;
let title = "";
let held: unknown = null;
let rows: ArchivedMessage[] = [];

const row = (id: string, agent: boolean): ArchivedMessage => ({
  chatId: CHAT,
  messageId: id,
  senderId: agent ? 1 : 2,
  senderName: agent ? "agent-a" : "tester",
  sentAt: 1_791_400_000 + Number(id),
  text: `see Job#${item} and Job#${UNKNOWN}, not #${item}`,
  imagePath: null,
  replyToMessageId: null,
  agent
});

async function signIn(account: typeof MEMBER): Promise<string> {
  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(account) });

  expect(login.ok).toBe(true);

  return login.headers.get("set-cookie")!.split(";")[0]!;
}

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  member = await signIn(MEMBER);
  administrator = await signIn(ADMINISTRATOR);

  const board = (await (await fetch(`${origin}/api/todos`, { headers: { cookie: member } })).json()) as { queue: { id: number; title: string }[] };

  held = board.queue[0];
  ({ id: item, title } = board.queue[0]!);
  rows = [row("1", true), row("2", false)];
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

const link = (page: Page, id: number, bubble = 0) => page.locator(`[data-message] a[data-todo="${id}"]`).nth(bubble);

const asked = (page: Page) => new URL(page.url()).searchParams.get("todo");

// The room's fixtures are the context's, so a new tab is served them too.
async function roomAt(cookie: string, width: number, height: number): Promise<{ context: BrowserContext; page: Page }> {
  const phone = width < 600;
  const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route(/\/api\/rooms$/, (route) =>
    route.fulfill({ json: [{ chatId: CHAT, title: "tester", messageCount: rows.length, lastMessageAt: rows.at(-1)!.sentAt, unread: 0, firstUnread: null, readTo: null }] })
  );
  await context.route(new RegExp(`/api/rooms/${CHAT}/`), async (route) => {
    const messages: MessagePage = { messages: rows, judgements: [], hasMore: false };

    if (new URL(route.request().url()).pathname.endsWith("/messages")) await route.fulfill({ json: messages });
    else await route.fulfill({ status: 404, json: { message: "no such fixture" } });
  });

  // The stand-in answers no item by its `ids`, so the tooltip's read is answered here: the one item there is.
  await context.route(/\/api\/todos\/items\?/, (route) => route.fulfill({ json: [held] }));
  if (cookie === administrator) await context.route(new RegExp(`/api/todos/${item}$`), (route) => route.fulfill({ json: held }));

  const page = await context.newPage();

  await page.goto(`${origin}/rooms/${CHAT}`, { waitUntil: "load" });
  await link(page, item).waitFor({ timeout: 60_000 });

  return { context, page };
}

// Each kind of reader stands in a shell of its own, and presses one of the two kinds of bubble.
const READERS = [
  { reader: "a member", session: () => member, bubble: 1, refusal: "Not Found" },
  { reader: "an administrator", session: () => administrator, bubble: 0, refusal: "no such item" }
] as const;

describe.skipIf(!origin || !touchReady())("an item number in a room message", () => {
  for (const [width, height] of [[1280, 900], [360, 780]] as const) {
    const press = (page: Page, id: number, bubble: number) => (width < 600 ? link(page, id, bubble).tap() : link(page, id, bubble).click());

    for (const { reader, session, bubble, refusal } of READERS) {
      test(`opens the item's dialog in the same window for ${reader} at ${width}px`, async () => {
        const { context, page } = await roomAt(session(), width, height);

        try {
          await press(page, item, bubble);
          await page.getByRole("dialog").getByText(title).first().waitFor({ timeout: 30_000 });

          expect(asked(page)).toBe(String(item));
          expect(context.pages()).toHaveLength(1);
          // One link in each bubble: the bare number beside it is words.
          expect(await page.locator(`[data-message] a[data-todo="${item}"]`).count()).toBe(rows.length);
        } finally {
          await context.close();
        }
      }, 120_000);

      test(`opens no dialog for an item ${reader} cannot read and drops it from the address at ${width}px`, async () => {
        const { context, page } = await roomAt(session(), width, height);

        try {
          await press(page, UNKNOWN, bubble);
          // The failed read is said in the server's own words.
          await page.getByText(refusal).first().waitFor({ timeout: 30_000 });
          await page.waitForFunction(() => !new URL(location.href).searchParams.has("todo"), null, { timeout: 30_000 });

          // Below a desk's width the one dialog standing is the drawer the address opened the panel in.
          expect(await page.getByRole("dialog").count()).toBe(width < 1280 ? 1 : 0);
        } finally {
          await context.close();
        }
      }, 120_000);
    }
  }

  test("names the item under the pointer, and says of a number with no item that there is none", async () => {
    const { context, page } = await roomAt(member, 1280, 900);
    const tooltip = (words: string) => page.getByRole("tooltip").filter({ hasText: words });

    try {
      for (const bubble of [0, 1]) {
        await link(page, item, bubble).hover();
        await tooltip(title).waitFor({ state: "attached", timeout: 30_000 });
        await page.getByText(`#${item} ${title}`, { exact: true }).first().waitFor({ timeout: 30_000 });
        await page.mouse.move(0, 0);
        await tooltip(title).waitFor({ state: "detached", timeout: 30_000 });
      }

      await link(page, UNKNOWN).hover();
      await tooltip(wording("todo.status.item_missing", { id: UNKNOWN })).waitFor({ state: "attached", timeout: 30_000 });
    } finally {
      await context.close();
    }
  }, 120_000);

  test("names the item to a keyboard focus on the link", async () => {
    const { context, page } = await roomAt(member, 1280, 900);

    try {
      // The focus the keyboard brings, since one it did not bring names nothing: back off the link and onto it again.
      await link(page, item).focus();
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Tab");
      await page.getByText(`#${item} ${title}`, { exact: true }).first().waitFor({ timeout: 30_000 });
    } finally {
      await context.close();
    }
  }, 120_000);

  for (const [bubble, kind] of [[0, "a markdown"], [1, "a plain"]] as const) {
    test(`names the item to a finger resting on the link in ${kind} bubble, whose lift opens no dialog`, async () => {
      const { context, page } = await roomAt(member, 360, 780);

      try {
        const finger = await fingerOn(page);
        const box = (await link(page, item, bubble).boundingBox())!;

        await finger.press({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

        const head = page.getByText(`#${item} ${title}`, { exact: true }).first();

        await head.waitFor({ timeout: 30_000 });

        const drawn = (await page.locator("[data-reka-popper-content-wrapper]").filter({ has: head }).boundingBox())!;

        expect(drawn.x).toBeGreaterThanOrEqual(0);
        expect(drawn.x + drawn.width).toBeLessThanOrEqual(360);
        expect(asked(page)).toBeNull();

        await finger.tap({ x: 180, y: 700 });
        await head.waitFor({ state: "hidden", timeout: 30_000 });
      } finally {
        await context.close();
      }
    }, 120_000);
  }

  test("leaves a modified press to the browser, which opens the item in a new tab", async () => {
    const { context, page } = await roomAt(member, 1280, 900);

    try {
      const opened = context.waitForEvent("page");

      await link(page, item).click({ modifiers: ["Control"] });

      const tab = await opened;

      await tab.getByRole("dialog").getByText(title).first().waitFor({ timeout: 60_000 });
      expect(asked(tab)).toBe(String(item));
      expect(asked(page)).toBeNull();
    } finally {
      await context.close();
    }
  }, 120_000);
});
