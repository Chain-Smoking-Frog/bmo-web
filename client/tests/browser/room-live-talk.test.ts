import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, BrowserContext, Page, Route } from "playwright-core";
import type { LiveTalkLine } from "../../apps/web/shared/live-talk";
import type { ArchivedMessage, MessagePage, RoomSessionActs } from "../../apps/web/shared/types";

// A live talk in a room, in a real browser (docs/web.md, 「Live talk」): the button right of the clip, the three states,
// speaking over an answer, turning it off and the times of a turn. The microphone is the browser's fake one, playing a
// stretch of the trial voice's speech and then silence, round and round; the console's server is stood in for by the
// page's own routes, and the voice detector's files come from the console given in BMO_CONSOLE_TEST_URL, which
// tests/support/browser-console.ts stands up (docs/checks.md). The suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "live-talk", password: "fixture-password-5239" };
const SIZES = [{ width: 390, height: 844, phone: true }, { width: 1280, height: 800, phone: false }];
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

// An answer of one sentence with half a minute of a quiet tone for its sound, long enough to be spoken over.
function answer(): string {
  const samples = new Int16Array(24_000 * 30);

  for (let at = 0; at < samples.length; at++) samples[at] = Math.round(Math.sin(at / 9) * 300);

  const lines: LiveTalkLine[] = [
    { type: "heard", messageId: "500", text: "a made-up question", speaker: null, unknown: null },
    { type: "words", text: "A made-up answer." },
    { type: "timing", hearMs: 200, heardMs: 300, wordsMs: 400, sentenceMs: 500, voiceMs: 300, serverMs: 1100, speech: null },
    { type: "sentence", index: 0, text: "A made-up answer." },
    { type: "sound", index: 0, data: Buffer.from(samples.buffer).toString("base64") },
    { type: "ended", answerId: "501", handed: false }
  ];

  return lines.map((line) => `${JSON.stringify(line)}\n`).join("");
}

interface Asked {
  turns: number;
  // Whether each turn said it was spoken over the answer.
  over: boolean[];
  cuts: unknown[];
  // What the second turn waits on, so that the held answer stands to be read.
  hold: PromiseWithResolvers<void>;
}

async function open(size: (typeof SIZES)[number], live: boolean, asked: Asked): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser!.newContext({
    viewport: { width: size.width, height: size.height },
    isMobile: size.phone,
    hasTouch: size.phone,
    serviceWorkers: "block",
    permissions: ["microphone"]
  });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route(/\/api\/live-turn-ends$/, (route: Route) => route.fulfill({ json: { ended: false, ms: 5 } }));
  await context.route(new RegExp(`/api/rooms/${CHAT}/`), async (route: Route) => {
    const path = new URL(route.request().url()).pathname;

    if (path.endsWith("/messages")) {
      const page: MessagePage = {
        messages: [{ chatId: CHAT, messageId: "1", senderId: 777_002, senderName: "tester", sentAt: 1_791_400_000, text: "a first line", imagePath: null, replyToMessageId: null }],
        judgements: [],
        hasMore: false
      };

      await route.fulfill({ json: page });
    } else if (path.endsWith("/read")) {
      await route.fulfill({ json: { unread: 0, firstUnread: null, readTo: null } });
    } else if (path.endsWith("/session-agents")) {
      const acts: RoomSessionActs = { ownRoom: false, agents: [], live };

      await route.fulfill({ json: acts });
    } else if (path.endsWith("/live-turn")) {
      asked.turns++;
      asked.over.push(route.request().postDataBuffer()!.includes('name="over"'));

      if (asked.turns > 1) await asked.hold.promise;

      await route.fulfill({ status: 200, contentType: "application/x-ndjson", body: answer() });
    } else if (path.endsWith("/live-cut")) {
      asked.cuts.push(route.request().postDataJSON());
      await route.fulfill({ json: { answerId: "502" } });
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

const box = async (page: Page, selector: string) => (await page.locator(selector).first().boundingBox())!;

// Whether a press at the middle of what the selector names lands on it.
const reaches = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((element) => {
    const at = element.getBoundingClientRect();

    return element.contains(document.elementFromPoint(at.x + at.width / 2, at.y + at.height / 2));
  });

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
  const fresh = (): Asked => ({ turns: 0, over: [], cuts: [], hold: Promise.withResolvers<void>() });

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

  for (const size of SIZES) {
    test(`at ${size.width} wide listens, speaks, is spoken over, thinks, shows its times and turns off`, async () => {
      const asked = fresh();
      const { context, page } = await open(size, true, asked);

      try {
        const button = "[data-live-talk]";

        await page.locator(button).waitFor({ state: "visible", timeout: WAIT_MS });

        const clip = (await box(page, "form button:has([class*='attach-file'])"));
        const talk = await box(page, button);

        expect(talk.x).toBeGreaterThanOrEqual(clip.x + clip.width);
        expect(talk.x - (clip.x + clip.width)).toBeLessThanOrEqual(8);
        expect(Math.abs(talk.y + talk.height / 2 - (clip.y + clip.height / 2))).toBeLessThanOrEqual(1);
        expect(await reaches(page, button)).toBe(true);

        await page.locator(button).click();
        await state(page, "listening");
        expect(await page.locator(button).getAttribute("aria-pressed")).toBe("true");
        await state(page, "speaking");

        // The stage stands under the bar with both sides' words, and the conversation keeps room under it.
        const stage = page.locator("[data-live-stage]");

        expect(await stage.locator('[data-live-caption="person"] [data-live-words]').textContent()).toBe("a made-up question");
        expect(await stage.locator('[data-live-caption="agent"] [data-live-words]').textContent()).toBe("A made-up answer.");
        expect(await stage.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
        // The answer's tone raises the middle bars well off the row silence draws, so the tap on the sound is read.
        await until(() =>
          stage.locator("canvas").evaluate((element: HTMLCanvasElement) => {
            const width = Math.floor(element.width / 4);
            const { data } = element.getContext("2d")!.getImageData((element.width - width) / 2, 0, width, element.height);
            const rows = Array.from({ length: element.height }, (_, row) => data.subarray(row * width * 4, (row + 1) * width * 4).some((value) => value > 0));

            return rows.filter(Boolean).length > element.height * 0.4;
          })
        );

        // The bar's ground reaches from the navbar's head to the stage's foot.
        await until(async () => {
          const ground = await box(page, "[data-choose-row] > div > div");
          const bar = await box(page, "[data-live-stage]");

          return ground.y <= 0 && Math.abs(ground.y + ground.height - (bar.y + bar.height)) <= 1;
        });

        const room = () =>
          stage.evaluate((element) => {
            const feed = [...document.querySelectorAll<HTMLElement>("*")].find((one) => one.style.getPropertyValue("--room-head") !== "")!;

            return Number.parseFloat(feed.style.getPropertyValue("--room-head")) - element.getBoundingClientRect().bottom + feed.getBoundingClientRect().top;
          });

        await until(async () => Math.abs(await room()) <= 1);

        const times = page.locator("[data-live-times]");

        await times.waitFor({ state: "visible" });
        expect(await times.locator("[data-live-time]").count()).toBe(7);
        expect(await times.locator('[data-live-time="judge"]').isVisible()).toBe(true);
        expect(await page.locator("[data-live-status]").evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
        expect(await reaches(page, "[data-live-status] button[aria-label]")).toBe(true);
        expect(await reaches(page, "[data-live-latest]")).toBe(true);
        expect(await reaches(page, button)).toBe(true);

        // The microphone's next round of speech is said over the answer, which is cut once it is heard as words.
        await until(() => asked.turns === 2);
        expect(asked.over).toEqual([false, true]);
        await state(page, "speaking");
        expect(asked.cuts).toEqual([]);
        asked.hold.resolve();
        await until(() => asked.cuts.length > 0);
        expect(asked.cuts).toEqual([{ messageId: "500", text: "A made-up answer." }]);

        await page.locator("[data-live-status] button[aria-label]").first().click();
        await page.locator("[data-live-status]").waitFor({ state: "detached" });
        await stage.waitFor({ state: "detached" });
        expect(await page.locator(button).getAttribute("aria-pressed")).toBe("false");
      } finally {
        asked.hold.resolve();
        await context.close();
      }
    }, TEST_MS);

    test(`at ${size.width} wide a room with no live talk has no button for one`, async () => {
      const { context, page } = await open(size, false, fresh());

      try {
        await page.waitForLoadState("networkidle");
        expect(await page.locator("[data-live-talk]").count()).toBe(0);
      } finally {
        await context.close();
      }
    }, TEST_MS);
  }
});

// The record a live talk leaves in its room (docs/web.md, 「Live talk」): its lines folded under one head.
const SAID_AT = 1_791_400_000;

function line(id: number, over: Partial<ArchivedMessage> = {}): ArchivedMessage {
  return { chatId: CHAT, messageId: String(id), senderId: 777_002, senderName: "tester", sentAt: SAID_AT + id, text: `line ${id}`, imagePath: null, replyToMessageId: null, ...over };
}

const spoken = (id: number): ArchivedMessage =>
  line(id, id % 2 === 0 ? { live: true } : { live: true, senderId: 777_003, senderName: "agent-a", agent: true });

async function openRecord(size: (typeof SIZES)[number], messages: ArchivedMessage[], marked: string[], query = ""): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser!.newContext({ viewport: { width: size.width, height: size.height }, isMobile: size.phone, hasTouch: size.phone, serviceWorkers: "block" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route(new RegExp(`/api/rooms/${CHAT}/`), async (route: Route) => {
    const path = new URL(route.request().url()).pathname;

    if (path.endsWith("/messages")) {
      await route.fulfill({ json: { messages, judgements: [], hasMore: false } satisfies MessagePage });
    } else if (path.endsWith("/read")) {
      marked.push((route.request().postDataJSON() as { messageId: string }).messageId);
      await route.fulfill({ json: { unread: 0, firstUnread: null, readTo: null } });
    } else {
      await route.fulfill({ status: 404, json: { message: "no such fixture" } });
    }
  });

  const page = await context.newPage();

  await page.goto(`${origin}/rooms/${CHAT}${query}`, { waitUntil: "load" });
  await page.locator("[data-live-record-head]").first().waitFor({ state: "visible", timeout: WAIT_MS });

  return { context, page };
}

// Whether the row stands wholly inside the part of the conversation that is in view.
const inView = (page: Page, id: number) =>
  page.locator(`[data-message="m${id}"]`).evaluate((element) => {
    const at = element.getBoundingClientRect();

    return element.contains(document.elementFromPoint(at.x + at.width / 2, at.y + at.height / 2));
  });

describe.skipIf(!ready)("a live talk's record in a room", () => {
  for (const size of SIZES) {
    test(`at ${size.width} wide stands folded, opens and folds back to the same room, and is read while folded`, async () => {
      const marked: string[] = [];
      const { context, page } = await openRecord(size, [line(1), spoken(2), spoken(3), spoken(4)], marked);

      try {
        const head = page.locator("[data-live-record-head]");
        const record = page.locator("[data-live-record]");

        expect(await page.locator("[data-message]").count()).toBe(1);
        expect(await head.textContent()).toContain("3");
        expect(await head.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
        await until(() => marked.includes("4"));

        const folded = (await record.boundingBox())!;

        await head.click();
        await page.locator('[data-message="m4"]').waitFor({ state: "visible" });
        expect(await page.locator("[data-message]").count()).toBe(4);
        await head.click();
        await page.locator('[data-message="m2"]').waitFor({ state: "detached" });

        const again = (await record.boundingBox())!;

        expect([again.width, again.height]).toEqual([folded.width, folded.height]);
      } finally {
        await context.close();
      }
    }, TEST_MS);

    test(`at ${size.width} wide a record opened at the end of a long room is read from its head, which stands clear of the choosing column`, async () => {
      const before = Array.from({ length: 30 }, (_, at) => line(10 + at));
      const after = Array.from({ length: 30 }, (_, at) => spoken(50 + at));
      const { context, page } = await openRecord(size, [...before, ...after], []);

      try {
        const head = page.locator("[data-live-record-head]");
        // The vertical middles of the head's icon, words, figures and arrow.
        const middles = await head.evaluate((element) =>
          [...element.children].map((part) => {
            const at = part.getBoundingClientRect();

            return at.y + at.height / 2;
          })
        );

        expect(middles.length).toBe(4);
        expect(Math.max(...middles) - Math.min(...middles)).toBeLessThanOrEqual(1);

        await head.click();
        await page.locator('[data-message="m79"]').waitFor({ state: "attached" });
        // The record outgrows the view, which is read from its head and first line rather than carried to its foot.
        await until(async () => (await head.boundingBox())!.y < size.height / 3 && (await inView(page, 50)));

        const stood = (await head.boundingBox())!;

        await page.locator("[data-room-menu]").click();
        await page.getByRole("menuitem").filter({ has: page.locator("[class*='checklist']") }).click();
        await page.locator("[data-choose-row] [role=checkbox]").waitFor();
        await until(async () => (await head.boundingBox())!.x > stood.x);

        await head.evaluate((element) => Promise.all(element.parentElement!.getAnimations().map((animation) => animation.finished)));

        const slid = (await head.boundingBox())!;

        expect(slid.x + slid.width).toBeLessThanOrEqual(size.width);
      } finally {
        await context.close();
      }
    }, TEST_MS);

    test(`at ${size.width} wide a press on a quote of a folded line opens the record and brings the line into view`, async () => {
      const after = Array.from({ length: 30 }, (_, at) => line(10 + at));
      const reply = line(50, { replyToMessageId: "3", replyQuote: { messageId: "3", scope: "message", senderName: "agent-a", text: "line 3" } });
      const { context, page } = await openRecord(size, [line(1), spoken(2), spoken(3), spoken(4), ...after, reply], []);

      try {
        await page.locator("[data-quote] button").first().or(page.locator("[data-quote]").first()).first().click();
        await page.locator('[data-message="m3"]').waitFor({ state: "visible" });
        await until(async () => inView(page, 3));
      } finally {
        await context.close();
      }
    }, TEST_MS);

    test(`at ${size.width} wide a room opened at a folded line stands with its record open and the line in view`, async () => {
      const after = Array.from({ length: 30 }, (_, at) => line(10 + at));
      const { context, page } = await openRecord(size, [line(1), spoken(2), spoken(3), spoken(4), ...after], [], "?at=3");

      try {
        await page.locator('[data-message="m3"]').waitFor({ state: "visible", timeout: WAIT_MS });
        await until(async () => inView(page, 3));
      } finally {
        await context.close();
      }
    }, TEST_MS);

    test(`at ${size.width} wide the keyboard and choosing all reach into a folded record`, async () => {
      const { context, page } = await openRecord(size, [line(1), spoken(2), spoken(3), line(4)], []);

      try {
        // The last row shown, not one folded away, is the one the keyboard enters the feed at.
        await page.locator('[data-message="m4"][tabindex="0"]').focus();
        await page.keyboard.press("ArrowUp");
        await page.locator('[data-message="m3"]:focus').waitFor();
        await page.locator("[data-live-record-head]").click();
        await page.locator('[data-message="m3"]').waitFor({ state: "detached" });
        expect(await page.locator('[data-message="m4"]').getAttribute("tabindex")).toBe("0");

        await page.locator("[data-room-menu]").click();
        await page.getByRole("menuitem").filter({ has: page.locator("[class*='checklist']") }).click();
        await page.locator("[data-choose-row] [role=checkbox]").click();
        await page.locator('[data-message="m2"]').waitFor({ state: "visible" });
      } finally {
        await context.close();
      }
    }, TEST_MS);
  }
});

// A record heard again from its head (docs/web.md, 「Live talk」): the person's lines play their recordings, the
// agent's are said again, and the line heard is marked and followed.
const recorded = (id: number): ArchivedMessage =>
  line(id, { live: true, attachments: [{ id: 1, kind: "audio", name: "said.wav", bytes: null, type: "audio/wav", available: true }] });

// Silence as a sound file, of the length asked for.
function wav(seconds: number): Buffer {
  const data = Math.round(8_000 * seconds) * 2;
  const head = Buffer.alloc(44);

  head.write("RIFF", 0);
  head.writeUInt32LE(36 + data, 4);
  head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(8_000, 24);
  head.writeUInt32LE(16_000, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write("data", 36);
  head.writeUInt32LE(data, 40);

  return Buffer.concat([head, Buffer.alloc(data)]);
}

describe.skipIf(!ready)("a live talk's record heard again", () => {
  for (const size of SIZES) {
    test(`at ${size.width} wide plays on from its first line, follows the line heard, and moves and pauses at the head`, async () => {
      // The first recording is short, so the replay goes on by itself to the agent's line after it.
      const messages = [line(1), recorded(2), ...Array.from({ length: 28 }, (_, at) => (at % 2 === 0 ? spoken(3 + 2 * at) : recorded(100 + at)))];
      const { context, page } = await openRecord(size, messages.sort((one, other) => one.sentAt - other.sentAt), []);
      const said: unknown[] = [];

      try {
        await context.route(new RegExp(`/api/media/audio/${CHAT}/`), (route: Route) =>
          route.fulfill({ contentType: "audio/wav", body: wav(route.request().url().includes(`/${CHAT}/2?`) ? 0.3 : 30) })
        );
        await context.route(new RegExp(`/api/rooms/${CHAT}/session-agents`), (route: Route) =>
          route.fulfill({ json: { ownRoom: false, agents: [], live: true } satisfies RoomSessionActs })
        );
        await context.route(new RegExp(`/api/rooms/${CHAT}/live-speech$`), async (route: Route) => {
          said.push(route.request().postDataJSON());
          await route.fulfill({ contentType: "application/x-ndjson", body: answer() });
        });

        await page.reload({ waitUntil: "load" });
        await page.locator("[data-live-record-head]").first().waitFor({ state: "visible", timeout: WAIT_MS });

        const ids = messages.filter((one) => one.live).map((one) => one.messageId);
        const toggle = page.locator("[data-live-replay-toggle]");
        const place = page.locator("[data-live-replay-place]");
        const playing = () => page.locator("[data-playing]").getAttribute("data-message-id");

        expect(await reaches(page, "[data-live-replay-toggle]")).toBe(true);
        expect(await page.locator("[data-live-replay]").evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
        await toggle.click();
        await page.locator(`[data-message="m${ids[1]}"][data-playing]`).waitFor({ timeout: WAIT_MS });
        await until(() => said.length > 0);
        expect(said).toEqual([{ messageId: ids[1] }]);
        expect(await place.textContent()).toBe(`2 / ${ids.length}`);
        expect(await page.locator("[data-playing]").count()).toBe(1);

        await page.locator("[data-live-replay] [role=slider]").focus();
        await page.keyboard.press("End");
        await until(async () => (await playing()) === ids.at(-1));
        await until(() => inView(page, Number(ids.at(-1))));
        expect(await place.textContent()).toBe(`${ids.length} / ${ids.length}`);
        // Far down its record, the head's controls still stand within reach.
        expect(await reaches(page, "[data-live-replay-toggle]")).toBe(true);

        await toggle.click();
        await toggle.locator("[class*='play-arrow']").waitFor();
        expect(await playing()).toBe(ids.at(-1)!);
        await toggle.click();
        await toggle.locator("[class*='pause']").waitFor();

        // A live talk turning on ends the replay, which its microphone would hear.
        await page.locator("[data-live-talk]").click();
        await page.locator("[data-playing]").waitFor({ state: "detached" });
        await until(() => toggle.isDisabled());
      } finally {
        await context.close();
      }
    }, TEST_MS);
  }
});
