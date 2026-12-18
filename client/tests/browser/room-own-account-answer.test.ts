import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { AgentFace, ArchivedMessage, AvatarRef } from "../../apps/web/shared/types";
import type { Browser, Page } from "playwright-core";

// A room read through the owner's own messenger account, where the voice agent answers in that account, on the screen
// (docs/web.md, 「An answer sent in a person's own account wears the agent's face」 and 「Which messages stand on the
// right」). The room's line is answered as the console's server answers it: the owner's two lines and the agent's
// answer between them all stand under the owner's sender, the answer carrying the agent the receiver named on it. The
// owner reads his own two lines on the right under his name beside his picture, and the agent's answer on the left
// under the agent's label beside the agent's picture, at a desk's width and at a phone's, every line reached by
// scrolling and nothing standing past the window. Judging each line is the server's own, and its tests read it; this
// reads what the screen draws from the answer. It drives the console tests/support/browser-console.ts stands up; the
// suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
// The owner's account, the harness's first, to which the owner's sender is linked.
const ACCOUNT = { name: "agent-topbar", password: "fixture-password-1558" };
const CHAT = -9_000_000_000_097;
// The sender the harness's receiver names as the owner's, and the number the agent's own picture is kept under.
const OWNER_SENDER = 1;
const OWNER_FACE = `/api/avatars/person/${OWNER_SENDER}?v=301`;
const AGENT_FACE = "/api/agent-faces/agent-a?v=302";
const NOW = 1_788_000_000;
const FIRST = 9_701;
const ANSWER = 9_702;
const NEXT = 9_703;

const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

const said = (messageId: number, sentAt: number, text: string, over: Record<string, unknown> = {}): ArchivedMessage => ({
  chatId: CHAT,
  messageId: String(messageId),
  senderId: OWNER_SENDER,
  senderName: "owner",
  sentAt,
  text,
  imagePath: null,
  replyToMessageId: null,
  agent: false,
  ...over
});

// Long enough words that a phone's window holds the three lines only by scrolling.
const LONG = Array.from({ length: 40 }, (_, at) => `line ${at + 1}`).join("\n");

const LINE = {
  messages: [
    said(FIRST, NOW, "typed in the messenger"),
    said(ANSWER, NOW + 1, `the answer through his account\n${LONG}`, { agent: true, voicedBy: "agent-a", speaker: "agent-a", speakerLabel: "Agent A" }),
    said(NEXT, NOW + 2, "and his next line")
  ],
  judgements: [],
  hasMore: false
};

const AVATARS: AvatarRef[] = [
  { kind: "person", id: OWNER_SENDER, url: OWNER_FACE }
];
const FACES: AgentFace[] = [{ name: "agent-a", picture: AGENT_FACE, numbered: true }];

let browser: Browser | null = null;
let cookie = "";

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ACCOUNT) });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  const shown = await fetch(`${origin}/api/account/own-photo`, {
    method: "PUT",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ shown: true })
  });

  expect(shown.ok).toBe(true);
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

async function opened(width: number, height: number, phone: boolean): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, serviceWorkers: "block", reducedMotion: "reduce", locale: "ko-KR" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route("**/api/avatars", (route) => route.fulfill({ json: AVATARS }));
  await context.route("**/api/avatars/**", (route) => route.fulfill({ contentType: "image/png", body: PIXEL }));
  await context.route("**/api/agent-faces", (route) => route.fulfill({ json: FACES }));
  await context.route("**/api/agent-faces/**", (route) => route.fulfill({ contentType: "image/png", body: PIXEL }));
  await context.route(new RegExp(`/api/rooms/${CHAT}/messages(\\?|$)`), (route) => route.fulfill({ json: LINE }));

  const page = await context.newPage();

  await page.goto(`${origin}/rooms/${CHAT}`, { waitUntil: "load" });
  await page.locator(`[data-message-id="${NEXT}"]`).waitFor({ timeout: 30_000 });

  return { page, close: () => context.close() };
}

// What the browser draws for one line once it is scrolled into view: whether it reads as the reader's own, which half
// of the window its run's face stands in, whether its bubble stays inside the window, the name at its run's head and the face beside it.
async function drawn(page: Page, messageId: number, width: number): Promise<{ mine: boolean; half: "left" | "right"; name: string; face: string; inside: boolean }> {
  const row = page.locator(`[data-message-id="${messageId}"]`);

  await row.scrollIntoViewIfNeeded();

  return row.evaluate((node, windowWidth) => {
    const run = node.closest("[data-run]")!;
    const bubble = node.querySelector("[data-bubble]") as HTMLElement;
    const box = bubble.getBoundingClientRect();
    // A bubble may be wider than half a phone's window, so its side is read off the run's face, which stands at the
    // edge of the side the run is laid out from.
    const face = run.querySelector("[data-profile-face]")!.getBoundingClientRect();
    const middle = face.x + face.width / 2;

    return {
      mine: (node as HTMLElement).dataset.mine !== undefined,
      half: middle > windowWidth / 2 ? "right" : "left",
      name: run.querySelector("[data-name]")?.textContent?.trim() ?? "",
      face: run.querySelector("img[data-profile-face]")?.getAttribute("src") ?? "",
      inside: box.x >= 0 && box.right <= windowWidth + 1
    };
  }, width);
}

describe.skipIf(!origin || !touchReady())("an agent's answer sent in the owner's own account, on the screen", () => {
  for (const [where, width, height, phone] of [["a desk", 1_280, 900, false], ["a phone", 360, 640, true]] as const) {
    test(`stands his lines on the right under his name and face, and the agent's on the left under its own, on ${where}`, async () => {
      const { page, close } = await opened(width, height, phone);

      try {
        // Three runs: the agent's answer stands apart from his lines though all three share one sender.
        expect(await page.locator("[data-run]").count()).toBe(3);

        const first = await drawn(page, FIRST, width);
        const answer = await drawn(page, ANSWER, width);
        const next = await drawn(page, NEXT, width);

        expect([first.mine, answer.mine, next.mine]).toEqual([true, false, true]);
        expect([first.half, answer.half, next.half]).toEqual(["right", "left", "right"]);
        expect([first.inside, answer.inside, next.inside]).toEqual([true, true, true]);

        // The agent's answer stands under the agent's label beside the agent's own picture, never the owner's.
        expect(answer.name).toBe("Agent A");
        expect(answer.face).toEndWith(AGENT_FACE);
        // His own lines stand under his own picture.
        expect(first.face).toEndWith(OWNER_FACE);
        expect(next.face).toEndWith(OWNER_FACE);

        // Nothing stands past the window at this width.
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      } finally {
        await close();
      }
    }, 90_000);
  }
});
