import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, Page } from "playwright-core";
import type { ArchivedMessage } from "../../apps/web/shared/types";

// A press on a line still on its way holds nothing (docs/web.md, 「Scroll anchoring」): the line is sent in the
// owner's chat, pressed before the send answers, and the kept line that then takes its row, taller than it, is
// followed to the end, the scroll never moving back up on any frame, at a desk's width and a phone's. It drives the
// console tests/support/browser-console.ts stands up, serving the room's page through the page's own routes; the
// suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
// The owner's account, the harness's first, so the kept line stands as the reader's own as the sent one does.
const ACCOUNT = { name: "agent-topbar", password: "fixture-password-1558" };
const ROOM = 42;
const OWNER_SENDER = 1;
const SENT_ID = "9700";
// A link: its card is drawn only on the kept line, which so stands taller than the one on its way.
const WORDS = "words with a link https://example.com/page";
const WIDTHS = [
  { width: 1280, height: 800, phone: false },
  { width: 360, height: 780, phone: true }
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

type Sample = { scrollTop: number; gap: number; height: number };

function earlier(): ArchivedMessage[] {
  const now = Math.floor(Date.now() / 1000);

  return Array.from({ length: 24 }, (_, at) => ({
    chatId: ROOM, messageId: String(9_600 + at), senderId: at % 2 === 0 ? 7 : OWNER_SENDER, senderName: at % 2 === 0 ? "person-b" : "owner",
    sentAt: now - 2_400 + at * 60, text: `words said in the room, line ${at + 1}`, imagePath: null, replyToMessageId: null
  }));
}

// Every frame from here on: the scroll, how far it stands from the end and the sent row's height.
async function record(page: Page): Promise<void> {
  await page.evaluate(() => {
    const samples: Sample[] = [];
    const row = [...document.querySelectorAll<HTMLElement>("[data-row]")].at(-1)!;
    let scroller: HTMLElement = row;

    while (!/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement!;

    const sample = (): void => {
      samples.push({
        scrollTop: scroller.scrollTop,
        gap: scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight,
        height: row.getBoundingClientRect().height
      });
      requestAnimationFrame(sample);
    };

    Reflect.set(window, "pressSamples", samples);
    sample();
  });
}

async function frames(page: Page, count: number): Promise<void> {
  await page.evaluate(
    async (count) =>
      await new Promise<void>((done) => {
        let seen = 0;
        const next = (): void => {
          seen += 1;

          if (seen >= count) {
            done();
          } else {
            requestAnimationFrame(next);
          }
        };

        requestAnimationFrame(next);
      }),
    count
  );
}

describe.skipIf(!origin || !touchReady())("a line pressed while it is being sent", () => {
  for (const viewport of WIDTHS) {
    test(`stays followed to the end as the kept line takes its row, ${viewport.width}px`, async () => {
      const context = await browser!.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        isMobile: viewport.phone,
        hasTouch: viewport.phone,
        serviceWorkers: "block",
        reducedMotion: "reduce"
      });
      const at = cookie.indexOf("=");
      const archive = earlier();
      let served = false;
      let answer = (): void => undefined;
      const held = new Promise<void>((resolve) => {
        answer = resolve;
      });

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
      await context.route(/\/api\/control$/, (route) => route.fulfill({ json: { reachable: true, ownerChatId: ROOM } }));
      await context.route(/\/api\/events(\?|$)/, async (route) => {
        if (served) return;

        served = true;
        await route.fulfill({ status: 200, contentType: "text/event-stream", body: `event: run\ndata: {"run":"press-run"}\n\n` });
      });
      await context.route(new RegExp(`/api/rooms/${ROOM}/messages(\\?|$)`), (route) => {
        const after = new URL(route.request().url()).searchParams.get("after");

        return route.fulfill({
          json: { messages: archive.filter((one) => after === null || Number(one.messageId) > Number(after)), judgements: [], hasMore: false }
        });
      });
      await context.route(new RegExp(`/api/rooms/${ROOM}/links/${SENT_ID}$`), (route) =>
        route.fulfill({
          json: [{ index: 0, url: "https://example.com/page", host: "example.com", title: "A page", description: null, siteName: null, image: false }]
        })
      );
      await context.route(new RegExp(`/api/rooms/${ROOM}/say$`), async (route) => {
        await held;
        archive.push({
          chatId: ROOM, messageId: SENT_ID, senderId: OWNER_SENDER, senderName: "owner", sentAt: Math.floor(Date.now() / 1000), text: WORDS,
          imagePath: null, replyToMessageId: null
        });
        await route.fulfill({ json: { messageId: SENT_ID } });
      });

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/rooms/${ROOM}`, { waitUntil: "load" });
        await page.locator(`[data-message="m9623"]`).waitFor({ timeout: 60_000 });

        const box = page.locator("[data-composer-words]").first();

        await box.fill(WORDS);

        if (viewport.phone) {
          await page.locator('form button[type="submit"]').tap();
        } else {
          await box.press("Enter");
        }

        const row = page.locator("[data-row]").filter({ hasText: "words with a link" });

        await row.waitFor({ timeout: 30_000 });
        await frames(page, 30);
        await record(page);

        if (viewport.phone) {
          await row.tap();
        } else {
          await row.click();
        }

        await frames(page, 2);
        answer();
        await page.locator(`[data-message="m${SENT_ID}"]`).waitFor({ timeout: 30_000 });
        await frames(page, 90);

        const samples = await page.evaluate(() => Reflect.get(window, "pressSamples") as Sample[]);

        // The kept line stands taller than the one on its way, which is what the press must not have held.
        expect(samples.at(-1)!.height).toBeGreaterThan(samples[0]!.height);
        expect(samples.at(-1)!.gap).toBeLessThanOrEqual(1);
        expect(samples.filter((sample, index) => index > 0 && sample.scrollTop < samples[index - 1]!.scrollTop)).toEqual([]);
      } finally {
        await context.close();
      }
    }, 180_000);
  }
});
