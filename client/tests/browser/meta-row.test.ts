import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, BrowserContext, Route } from "playwright-core";
import type { ArchivedMessage } from "../../apps/web/shared/types";

// The time of a message covers nothing that closes its bubble (docs/web.md, the room screen's meta line section). The
// room is a fixture this test serves through the page's own routes, in the console tests/support/browser-console.ts
// stands up; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "secret-request", password: "fixture-password-2649" };
const CHAT = -100_000_005_262;
const TEST_MS = 120_000;

let browser: Browser | null = null;
let cookie = "";
let owner = 0;

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ACCOUNT) });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  owner = ((await (await fetch(`${origin}/api/owner`, { headers: { cookie } })).json()) as { chatId: number | null }).chatId ?? 1;
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

const file = { id: 1, kind: "document" as const, name: "a-report-with-a-long-name.pdf", bytes: 12_345, type: "application/pdf", available: true };
const reaction = (emoji: string) => ({ emoji, by: "1", name: "tester" });

// One message of each kind whose bubble ends in something other than its words.
const KINDS: Record<string, Partial<ArchivedMessage>> = {
  link: { text: "Read https://example.com/readme" },
  file: { text: "", attachments: [file] },
  "worded-file": { text: "ok", attachments: [file] },
  awaited: { text: "", attachments: [{ ...file, available: false, awaiting: true }] },
  unreceivable: { text: "", attachments: [{ ...file, available: false }] },
  button: { text: "ok", buttons: [{ text: "Open the report in the browser now", url: "https://example.com/report" }] },
  sound: { text: "", attachments: [{ ...file, kind: "audio", name: "a-recording.mp3", type: "audio/mpeg" }] },
  reactions: { text: "ok", reactions: ["👍", "❤", "🔥", "🎉"].map(reaction) },
  "many-reactions": { text: "ok", reactions: ["👍", "❤", "🔥", "🎉", "👏", "😁", "🤔", "😢", "🙏", "👌", "💯", "⚡"].map(reaction) }
};

function rows(): ArchivedMessage[] {
  const clock = Math.floor(Date.now() / 1000) - 600;

  return Object.values(KINDS).flatMap((kind, at) =>
    [false, true].map((mine) => ({
      chatId: CHAT,
      messageId: String(9_000 + at * 2 + Number(mine)),
      senderId: mine ? owner : 777_002,
      senderName: mine ? ACCOUNT.name : "agent-a",
      sentAt: clock + at * 2 + Number(mine),
      text: "",
      imagePath: null,
      replyToMessageId: null,
      ...kind
    }))
  );
}

async function open(line: ArchivedMessage[], viewport: { width: number; height: number; phone: boolean }): Promise<BrowserContext> {
  const context = await browser!.newContext({ viewport, isMobile: viewport.phone, hasTouch: viewport.phone, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route(/\/api\/control$/, (route) => route.fulfill({ json: { reachable: true, ownerChatId: owner } }));
  await context.route(/\/api\/events(\?|$)/, (route) =>
    route.fulfill({ contentType: "text/event-stream", body: `retry: 500\n\nevent: run\ndata: {"run":"fixture"}\n\n` })
  );
  await context.route(/\/api\/rooms$/, (route) =>
    route.fulfill({ json: [{ chatId: CHAT, title: "meta room", messageCount: line.length, lastMessageAt: line.at(-1)!.sentAt, unread: 0, firstUnread: null, readTo: null }] })
  );
  await context.route(new RegExp(`/api/rooms/${CHAT}/`), (route: Route) => {
    const url = new URL(route.request().url());

    if (url.pathname.endsWith("/messages")) return route.fulfill({ json: { messages: url.searchParams.has("after") ? [] : line, judgements: [], hasMore: false } });
    if (url.pathname.endsWith("/read")) return route.fulfill({ json: { unread: 0, firstUnread: null, readTo: null } });

    return route.fulfill({ status: 404, json: { message: "no such fixture" } });
  });

  return context;
}

describe.skipIf(!origin || !touchReady())("the time of a message", () => {
  for (const viewport of [{ width: 1280, height: 2400, phone: false }, { width: 360, height: 2400, phone: true }]) {
    test(`covers nothing that closes its bubble at ${viewport.width}px`, async () => {
      const line = rows();
      const context = await open(line, viewport);

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/rooms/${CHAT}`, { waitUntil: "load" });

        const covered: string[] = [];

        await page.locator(`[data-message="m${line.at(-1)!.messageId}"]`).waitFor({ timeout: 30_000 });

        // Newest first, so each row scrolled to is beside one already drawn.
        for (const [at, row] of [...line.entries()].reverse()) {
          const message = page.locator(`[data-message="m${row.messageId}"]`);

          await message.scrollIntoViewIfNeeded({ timeout: 30_000 });
          await message.locator("[data-meta-trail]").waitFor({ timeout: 30_000 });

          const found = await message.evaluate((element) => {
            const bubble = element.querySelector("[data-bubble]")!.getBoundingClientRect();
            const trail = element.querySelector("[data-meta-trail]")!.getBoundingClientRect();
            const parts = [...element.querySelectorAll("[data-link-preview], [data-attachment]:not([role=group]) > *, [data-attachment] button, [data-attachment] a, [data-button], [data-sound] button, [data-sound] a, [data-reaction]")];

            return {
              parts: parts.length,
              inside: trail.left >= bubble.left && trail.right <= bubble.right && trail.bottom <= bubble.bottom,
              covered: parts.filter((part) => {
                const box = part.getBoundingClientRect();

                return box.right > trail.left + 0.5 && box.left < trail.right - 0.5 && box.bottom > trail.top + 0.5 && box.top < trail.bottom - 0.5;
              }).length
            };
          });

          expect(found.parts).toBeGreaterThan(0);
          if (!found.inside || found.covered > 0) covered.push(`${Object.keys(KINDS)[Math.floor(at / 2)]}${at % 2 ? " mine" : ""}`);
        }

        expect(covered).toEqual([]);
      } finally {
        await context.close();
      }
    }, TEST_MS);
  }
});
