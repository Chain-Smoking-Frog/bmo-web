import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, BrowserContext, Page, Route, WebSocketRoute } from "playwright-core";
import type { MessagePage, RoomSessionActs } from "../../apps/web/shared/types";

// A live talk in a room, in a real browser (docs/web.md, 「Live talk」): the microphone's sound going over the socket as
// it is said, a spoken line played from its sound, speaking over it while the view is shrunk, and ending the talk. The microphone is the browser's fake one, playing a
// stretch of the trial voice's speech and then silence, round and round; the console's server is stood in for by the
// page's own routes, and the voice detector's files come from the console given in BMO_CONSOLE_TEST_URL, which
// tests/support/browser-console.ts stands up (docs/checks.md). The suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "live-talk", password: "fixture-password-5239" };
const PHONE = { width: 390, height: 844 };
const CHAT = -100_000_005_239;
const TRIAL = new URL("../../apps/web/public/briefing-trial.ogg", import.meta.url).pathname;
const SPEECH_SECONDS = 4.6;
const SILENCE_SECONDS = 6;
const WAIT_MS = 30_000;
const TEST_MS = 150_000;
const ready = origin !== undefined && touchReady() && Bun.which("ffmpeg") !== null;

let scratch = "";
let browser: Browser | null = null;
let cookie = "";

beforeAll(async () => {
  if (!ready) return;

  scratch = mkdtempSync(join(tmpdir(), "live-talk-"));

  const heard = join(scratch, "heard.wav");
  const made = Bun.spawnSync(["ffmpeg", "-loglevel", "error", "-t", String(SPEECH_SECONDS), "-i", TRIAL, "-af", `apad=pad_dur=${SILENCE_SECONDS}`, "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", heard]);

  expect(made.exitCode).toBe(0);

  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ACCOUNT) });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  browser = await chromium.launch({
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", `--use-file-for-fake-audio-capture=${heard}`, "--autoplay-policy=no-user-gesture-required"]
  });
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();

  if (scratch !== "") rmSync(scratch, { recursive: true, force: true });
}, BROWSER_HOOK_MS);

// Half a minute of a quiet tone, long enough to be spoken over.
function line(): Buffer {
  const made = Bun.spawnSync(["ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=220:duration=30", "-af", "volume=0.05", "-ac", "1", "-ar", "24000", "-f", "wav", "-"]);

  expect(made.exitCode).toBe(0);

  return Buffer.from(made.stdout);
}

// The voice engine's word that a line of the room stands to be heard, as the console's event stream carries it.
function sounding(): string {
  const briefing = { id: 9, chatId: CHAT, messageId: "501", kind: "speech", title: null, state: "speaking", durationMs: null, plays: true, voiceMessageId: null, synthesisId: 3, soundAt: Date.now(), finishedAt: null };

  return `event: voice\ndata: ${JSON.stringify({ id: 1, kind: "briefing.sounding", at: Date.now(), data: briefing })}\n\n`;
}

interface Asked {
  // What the browser said on the talk's socket, and how many bytes of sound it sent.
  words: { type: string }[];
  bytes: number;
  socket: WebSocketRoute | null;
  // What the event stream waits on before it tells of the spoken line.
  speak: PromiseWithResolvers<void>;
}

async function open(live: boolean, asked: Asked): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser!.newContext({
    viewport: PHONE,
    isMobile: true,
    hasTouch: true,
    serviceWorkers: "block",
    permissions: ["microphone"]
  });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.routeWebSocket(new RegExp(`/api/rooms/${CHAT}/live\\?`), (socket) => {
    asked.socket = socket;
    socket.onMessage((message) => {
      if (typeof message === "string") asked.words.push(JSON.parse(message) as { type: string });
      else asked.bytes += message.length;
    });
  });

  let told = false;

  await context.route(/\/api\/events(\?|$)/, async (route: Route) => {
    await asked.speak.promise;

    // Told once; the stream opened again after it is left standing.
    if (told) return;

    told = true;
    await route.fulfill({ status: 200, contentType: "text/event-stream", body: sounding() });
  });
  await context.route(/\/api\/briefings\/9\/sound$/, (route: Route) => route.fulfill({ status: 200, contentType: "audio/wav", body: line() }));
  await context.route(new RegExp(`/api/rooms/${CHAT}/`), async (route: Route) => {
    const path = new URL(route.request().url()).pathname;

    if (path.endsWith("/messages")) {
      const page: MessagePage = {
        messages: [
          { chatId: CHAT, messageId: "1", senderId: 777_002, senderName: "tester", sentAt: 1_791_400_000, text: "a first line", imagePath: null, replyToMessageId: null },
          { chatId: CHAT, messageId: "501", senderId: 777_003, senderName: "helper", sentAt: 1_791_400_001, text: "A made-up answer.", imagePath: null, replyToMessageId: null }
        ],
        judgements: [],
        hasMore: false
      };

      await route.fulfill({ json: page });
    } else if (path.endsWith("/read")) {
      await route.fulfill({ json: { unread: 0, firstUnread: null, readTo: null } });
    } else if (path.endsWith("/session-agents")) {
      const acts: RoomSessionActs = { ownRoom: false, agents: [], live };

      await route.fulfill({ json: acts });
    } else {
      await route.fulfill({ status: 404, json: { message: "no such fixture" } });
    }
  });

  const page = await context.newPage();

  await page.goto(`${origin}/rooms/${CHAT}`, { waitUntil: "load" });
  await page.locator("[data-message]").first().waitFor({ state: "visible", timeout: WAIT_MS });
  await page.locator("[data-composer-words]").first().waitFor({ state: "attached" });

  return { context, page };
}

// Waits for what only the page's routes are told.
async function until(holds: () => boolean | Promise<boolean>): Promise<void> {
  const end = performance.now() + WAIT_MS;

  while (!(await holds())) {
    if (performance.now() > end) throw new Error("the console did not ask in time");

    await Bun.sleep(50);
  }
}

const state = (page: Page, name: string) => page.locator(`[data-live-state="${name}"]`).waitFor({ state: "visible", timeout: WAIT_MS });

describe.skipIf(!ready)("a live talk in a room", () => {
  const fresh = (): Asked => ({ words: [], bytes: 0, socket: null, speak: Promise.withResolvers<void>() });

  test("the voice detector's files answer a signed-in reader", async () => {
    const files: [string, string | null][] = [
      ["vad.worklet.bundle.min.js", "javascript"],
      ["silero_vad_v5.onnx", null],
      ["ort-wasm-simd-threaded.mjs", "javascript"],
      ["ort-wasm-simd-threaded.wasm", "application/wasm"]
    ];

    for (const [file, type] of files) {
      const answered = await fetch(`${origin}/live-talk/${file}`, { headers: { cookie } });

      expect({ file, status: answered.status }).toEqual({ file, status: 200 });
      expect((await answered.arrayBuffer()).byteLength).toBeGreaterThan(0);

      if (type !== null) expect(answered.headers.get("content-type")).toContain(type);
    }
  }, TEST_MS);

  test("sends what is said, plays what is spoken, is spoken over while shrunk and ends", async () => {
    const asked = fresh();
    const { context, page } = await open(true, asked);
    const said = (type: string): number => asked.words.filter((word) => word.type === type).length;

    try {
      const button = "[data-live-talk]";
      const stage = page.locator("[data-live-stage]");

      await page.locator(button).tap();
      await stage.waitFor({ state: "visible", timeout: WAIT_MS });
      await state(page, "listening");
      await until(() => said("pause") > 0);
      expect(asked.bytes).toBeGreaterThan(16_000);
      asked.socket!.send(JSON.stringify({ type: "part", messageId: "500", text: "a made-up question", speaker: null, unknown: null, hearMs: 100, to: asked.bytes / 2 }));
      await stage.locator('[data-live-caption="person"] [data-live-words]', { hasText: "a made-up question" }).waitFor();

      asked.speak.resolve();
      await state(page, "speaking");
      expect(await stage.locator('[data-live-caption="agent"] [data-live-words]').textContent()).toBe("A made-up answer.");
      await stage.locator('[data-live-time="total"]').waitFor();

      await page.locator("[data-live-shrink]").tap();
      await stage.waitFor({ state: "detached" });
      await page.locator("[data-live-status]").waitFor({ state: "visible" });

      // The microphone's next round of speech is said over the line.
      await until(() => said("cut") > 0);
      expect(asked.words.find((word) => word.type === "cut")).toMatchObject({ messageId: "501" });
      await state(page, "listening");

      await page.locator("[data-live-enlarge]").tap();
      await stage.locator("[data-live-end]").tap();
      await stage.waitFor({ state: "detached" });
      await page.locator("[data-live-status]").waitFor({ state: "detached" });
      expect(await page.locator(button).getAttribute("aria-pressed")).toBe("false");
    } finally {
      asked.speak.resolve();
      await context.close();
    }
  }, TEST_MS);

  test("a room with no live talk has no button for one", async () => {
    const { context, page } = await open(false, fresh());

    try {
      await page.waitForLoadState("networkidle");
      expect(await page.locator("[data-live-talk]").count()).toBe(0);
    } finally {
      await context.close();
    }
  }, TEST_MS);
});
