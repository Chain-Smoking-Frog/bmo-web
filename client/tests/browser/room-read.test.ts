import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, BrowserContext, Page } from "playwright-core";
import type { ArchivedMessage } from "../../apps/web/shared/types";

// A message of the writer's own that its chat services told someone read, as its writer meets it on a wide screen and
// on a phone (docs/web.md, the room screen's section on a message being sent): the check beside its time turns the
// success colour and its words count who read it, while one nobody read and one no service told of keep the plain
// check. The room's line is given through the page's routes. It drives the console tests/support/browser-console.ts
// stands up; the suite stands up no console, so there it skips.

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
  said("9000", "read by two", { readCount: 2 }),
  said("9001", "read by nobody", { readCount: 0 }),
  said("9002", "no service told")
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

  const page = await context.newPage();

  await page.goto(`${origin}/rooms/${ROOM}`, { waitUntil: "load" });
  await page.locator('[data-message="m9002"]').waitFor({ timeout: 60_000 });

  return { context, page };
}

// What a message's mark draws: its words, whether it is the read one, its colour, the success colour and the plain
// letters' colour as the browser resolves each where the mark stands, and its box.
async function markOf(page: Page, id: string) {
  const icon = page.locator(`[data-message="m${id}"] [data-send-mark] [role="img"]`);

  return {
    label: await icon.getAttribute("aria-label"),
    read: (await icon.getAttribute("data-send-read")) !== null,
    box: (await icon.boundingBox())!,
    ...(await icon.evaluate((element) => {
      const probe = (colour: string): string => {
        const span = document.createElement("span");

        span.style.color = colour;
        element.parentElement!.appendChild(span);

        const drawn = getComputedStyle(span).color;

        span.remove();

        return drawn;
      };

      return { colour: getComputedStyle(element).color, success: probe("var(--ui-success)"), plain: probe("inherit") };
    }))
  };
}

describe.skipIf(!origin || !touchReady())("a message someone read", () => {
  for (const screen of SCREENS) {
    test(`turns its check green and counts who read it on ${screen.name}`, async () => {
      const { context, page } = await opened(screen.viewport);

      try {
        const read = await markOf(page, "9000");

        expect(read.read).toBe(true);
        expect(read.label).toBe(wording("room.status.read", { n: 2 }));
        expect(read.colour).toBe(read.success);
        expect(read.colour).not.toBe(read.plain);
        expect(read.box.x + read.box.width).toBeLessThanOrEqual(screen.viewport.width);

        for (const id of ["9001", "9002"]) {
          const sent = await markOf(page, id);

          expect(sent.read).toBe(false);
          expect(sent.label).toBe(wording("room.status.sent"));
          expect(sent.colour).toBe(sent.plain);
          // The green check takes the plain one's place, the same size, so the line around it does not move.
          expect([sent.box.width, sent.box.height]).toEqual([read.box.width, read.box.height]);
        }

        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(screen.viewport.width);
      } finally {
        await context.close();
      }
    }, TEST_MS);
  }
});
