import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { withPlace } from "../support/item-place";

import type { Browser, Frame, Page } from "playwright-core";
import type { ArchivedMessage, TodoItem } from "../../apps/web/shared/types";

// A room embedded (docs/web.md, 「A room embedded」): a room's page asked with `embed=1` stands bare — its conversation
// and its input, with no sidebar of the shell and no toggle for one — inside a frame of the console's own page, and the
// same page asked plainly stands in the shell. Asked with `back=1` too, its bar begins with a back button, which hands
// the press to the framing window; asked with `color=`, its head's letter stands on that colour; an item link pressed
// in it opens the item on the console framing it. A page of another site may frame neither.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "room-head", password: "fixture-password-3051" };
const CHAT = 42;
const PHONE = { width: 360, height: 780 };
const DESK = { width: 1280, height: 900 };
const LINE: ArchivedMessage = {
  chatId: CHAT, messageId: "9500", senderId: 7, senderName: "person-b", sentAt: Math.floor(Date.now() / 1000) - 600,
  text: "said before", imagePath: null, replyToMessageId: null
};
const ITEM = 5056;
const LINKED: TodoItem = withPlace({
  id: ITEM, title: "item-title", instruction: "Do the thing.", goal: null, background: null, conversation: [], requester: "requester-a", requesterId: null,
  chatId: null, approved: true, awaitingApproval: false, recommended: false, done: false, worker: null, priority: 3, position: 0, status: "open", model: null,
  agent: null, ranOn: null, note: null, reports: [], unfinished: null, rejections: 0, unfinishedResolvedAt: null, unfinishedResolution: null, heldAt: null,
  heldReason: null, dropReason: null, heldKind: null, noticesOff: null, mergedInto: null, mergedAt: null, mergedIntoTitle: null, mergedFrom: [], attempts: 0,
  stopped: null, holding: null, waiting: null, deployWaits: false, orderActive: false, seconds: null, spans: [], createdAt: LINE.sentAt, doneAt: null
});
// A test signs in, loads the console and opens a room, each at the dev server's pace.
const TEST_MS = 120_000;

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

async function signedIn(viewport: { width: number; height: number }): Promise<Page> {
  const context = await browser!.newContext({ viewport, hasTouch: viewport.width < 600, isMobile: viewport.width < 600 });
  const [name, value] = cookie.split("=");

  await context.addCookies([{ name: name!, value: value!, url: origin! }]);

  return context.newPage();
}

// A page of the console's own origin that frames `path`, as a bundle's screen does.
async function framing(page: Page, path: string): Promise<void> {
  await page.goto(`${origin}/api/health`);
  await page.setContent(`<iframe id="room" src="${origin}${path}" style="width:100%;height:100vh;border:0"></iframe>`);
}

// A press made before a frame's app has stood is lost.
async function stood(frame: Frame): Promise<void> {
  await frame.waitForFunction(() => Reflect.get(document.querySelector("#__nuxt") ?? {}, "__vue_app__")?.$nuxt?.isHydrating === false);
}

describe.skipIf(!origin || !touchReady())("a room embedded", () => {
  test("stands bare in a frame of the console's own, with its input and no shell, at a desk's width and a phone's", async () => {
    for (const viewport of [DESK, PHONE]) {
      const page = await signedIn(viewport);

      await framing(page, `/rooms/${CHAT}?embed=1`);

      const room = page.frameLocator("#room");

      await room.locator("[data-composer-words]").first().waitFor();
      expect(await room.locator("#member, [data-slot='sidebar']").count()).toBe(0);
      await page.close();
    }
  }, TEST_MS);

  test("draws no sidebar toggle, and only when asked a back button that hands its press to the framing window", async () => {
    const page = await signedIn(PHONE);
    const toggle = "[data-title-bar] [data-slot='toggle']";

    try {
      await page.goto(`${origin}/rooms/${CHAT}`);
      await page.locator(toggle).waitFor({ state: "attached" });

      const room = page.frameLocator("#room");

      await framing(page, `/rooms/${CHAT}?embed=1`);
      await room.locator("[data-room-mark]").waitFor();
      expect(await room.locator(toggle).count()).toBe(0);
      expect(await room.locator("[data-room-back]").count()).toBe(0);

      await framing(page, `/rooms/${CHAT}?embed=1&back=1`);
      await page.evaluate(() =>
        window.addEventListener("message", (event) => {
          if (event.source === document.querySelector("iframe")?.contentWindow && event.origin === window.location.origin && event.data?.kind === "bmo-room-back") Reflect.set(window, "handed", event.data);
        })
      );

      const back = room.locator("[data-room-back]");

      await back.waitFor();
      expect(await room.locator(toggle).count()).toBe(0);
      expect((await back.boundingBox())!.x).toBeLessThan((await room.locator("[data-room-mark]").boundingBox())!.x);

      await stood(page.frames().find((one) => one.url().includes("back=1"))!);
      await back.tap();
      await page.waitForFunction(() => Reflect.get(window, "handed") !== undefined);
      expect(await page.evaluate(() => Reflect.get(window, "handed"))).toEqual({ kind: "bmo-room-back" });
    } finally {
      await page.close();
    }
  }, TEST_MS);

  test("opens an item whose link is pressed in it on the console framing it, which is not loaded again", async () => {
    const page = await signedIn(PHONE);

    await page.route(new RegExp(`/api/rooms/${CHAT}/messages(\\?|$)`), (route) =>
      route.fulfill({ json: { messages: [{ ...LINE, text: `Job#${ITEM}` }], judgements: [], hasMore: false } })
    );
    await page.route(new RegExp(`/api/todos/${ITEM}$`), (route) => route.fulfill({ json: LINKED }));

    try {
      await page.goto(`${origin}/rooms/${CHAT}`);
      await stood(page.mainFrame());
      await page.evaluate((src) => {
        const frame = document.body.appendChild(document.createElement("iframe"));
        frame.id = "room";
        frame.style.cssText = "position:fixed;inset:0;width:100%;height:100%;z-index:1;border:0";
        frame.src = src;
      }, `${origin}/rooms/${CHAT}?embed=1`);

      const link = page.frameLocator("#room").locator(`a[data-todo="${ITEM}"]`);

      await link.waitFor();

      const frame = page.frames().find((one) => one.url().includes("embed=1"))!;

      await stood(frame);
      await link.tap();
      await page.waitForURL((url) => url.searchParams.get("todo") === String(ITEM));
      await page.getByRole("dialog").getByText(LINKED.title).first().waitFor();
      // The frame this test put into the page is gone where the console's window was sent to another address.
      expect(await page.locator("iframe#room").count()).toBe(1);
      expect(new URL(frame.url()).searchParams.has("todo")).toBe(false);
    } finally {
      await page.close();
    }
  }, TEST_MS);

  test("hands an item link's item to the framing window, which on a screen lending tabs of its own opens it", async () => {
    const page = await signedIn(DESK);

    await page.route(new RegExp(`/api/rooms/${CHAT}/messages(\\?|$)`), (route) =>
      route.fulfill({ json: { messages: [{ ...LINE, text: `Job#${ITEM}` }], judgements: [], hasMore: false } })
    );
    await page.route(new RegExp(`/api/todos/${ITEM}$`), (route) => route.fulfill({ json: LINKED }));

    try {
      await page.goto(`${origin}/screen-a?tabs=on`);
      await page.getByRole("tab", { name: "own" }).filter({ visible: true }).waitFor({ timeout: 30_000 });
      await page.evaluate((src) => {
        window.addEventListener("message", (event) => {
          if (event.source === document.querySelector<HTMLIFrameElement>("iframe#room")?.contentWindow) Reflect.set(window, "handed", event.data);
        });

        const frame = document.body.appendChild(document.createElement("iframe"));
        frame.id = "room";
        frame.style.cssText = "position:fixed;inset:0;width:100%;height:100%;z-index:1;border:0";
        frame.src = src;
      }, `${origin}/rooms/${CHAT}?embed=1`);

      const link = page.frameLocator("#room").locator(`a[data-todo="${ITEM}"]`);

      await link.waitFor();
      await stood(page.frames().find((one) => one.url().includes("embed=1"))!);
      await link.click();
      await page.getByRole("dialog").getByText(LINKED.title).first().waitFor();
      expect(await page.evaluate(() => Reflect.get(window, "handed"))).toEqual({ kind: "bmo-todo-open", item: ITEM });
      expect(await page.getByRole("dialog").count()).toBe(1);
    } finally {
      await page.close();
    }
  }, TEST_MS);

  test("closes the item a link in it opened on the framing window at one Escape", async () => {
    const page = await signedIn(DESK);

    await page.route(new RegExp(`/api/rooms/${CHAT}/messages(\\?|$)`), (route) =>
      route.fulfill({ json: { messages: [{ ...LINE, text: `Job#${ITEM}` }], judgements: [], hasMore: false } })
    );
    await page.route(new RegExp(`/api/todos/${ITEM}$`), (route) => route.fulfill({ json: LINKED }));

    try {
      await page.goto(`${origin}/screen-a?tabs=on`);
      await page.getByRole("tab", { name: "own" }).filter({ visible: true }).waitFor({ timeout: 30_000 });
      await page.evaluate((src) => {
        const frame = document.body.appendChild(document.createElement("iframe"));
        frame.id = "room";
        frame.style.cssText = "position:fixed;inset:0;width:100%;height:100%;z-index:1;border:0";
        frame.src = src;
      }, `${origin}/rooms/${CHAT}?embed=1`);

      const link = page.frameLocator("#room").locator(`a[data-todo="${ITEM}"]`);

      await link.waitFor();
      await stood(page.frames().find((one) => one.url().includes("embed=1"))!);
      await link.click();
      // The dialog's own arrival on the close is the state one Escape has to answer from.
      await page.waitForFunction(() => document.activeElement?.hasAttribute("data-item-close"));
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({ state: "detached" });
    } finally {
      await page.close();
    }
  }, TEST_MS);

  test("goes to another embedded address in place when the framing window says, and on no other word", async () => {
    const page = await signedIn(PHONE);
    const other = `/rooms/${CHAT + 1}?embed=1`;

    await page.route(new RegExp(`/api/rooms/${CHAT + 1}/head$`), (route) => route.fulfill({ json: { title: "project-b", agent: null, writable: true, listed: false } }));
    await page.route(new RegExp(`/api/rooms/${CHAT + 1}/messages(\\?|$)`), (route) => route.fulfill({ json: { messages: [], judgements: [], hasMore: false } }));

    try {
      await framing(page, `/rooms/${CHAT}?embed=1`);

      const frame = (await (await page.locator("#room").elementHandle())!.contentFrame())!;

      // A message posted before the frame's app has stood is lost.
      await frame.waitForFunction(() => Reflect.get(document.querySelector("#__nuxt") ?? {}, "__vue_app__")?.$nuxt?.isHydrating === false);
      await frame.locator("[data-room-mark]").waitFor();

      // Every address the page is told to go to is kept, so an ignored word is seen without waiting on a clock.
      const steps = await frame.evaluate(() => {
        const router = Reflect.get(document.querySelector("#__nuxt")!, "__vue_app__").config.globalProperties.$router;
        const replace = router.replace.bind(router);
        const told: string[] = [];

        router.replace = (path: string) => {
          told.push(path);
          return replace(path);
        };
        Reflect.set(window, "told", told);

        return history.length;
      });

      await frame.evaluate((path) => window.postMessage({ kind: "bmo-embed-go", path }, window.location.origin), `/rooms/${CHAT + 2}?embed=1`);
      await page.evaluate((path) => {
        const room = document.querySelector("iframe")!.contentWindow!;

        room.postMessage({ kind: "bmo-embed-go", path: path.replace("?embed=1", "") }, window.location.origin);
        room.postMessage({ kind: "bmo-embed-go", path: `/${path}` }, window.location.origin);
        room.postMessage({ kind: "bmo-embed-go", path }, window.location.origin);
      }, other);
      await frame.waitForURL(`${origin}${other}`);
      await frame.getByText("project-b", { exact: true }).first().waitFor();

      // The window's own `told` outlives the move, so no new document was loaded.
      expect(await frame.evaluate(() => Reflect.get(window, "told"))).toEqual([other]);
      expect(await frame.evaluate(() => history.length)).toBe(steps);
    } finally {
      await page.close();
    }
  }, TEST_MS);

  test("says once it takes a move, and a move to another query of the same room is read anew", async () => {
    const page = await signedIn(PHONE);

    try {
      await page.goto(`${origin}/api/health`);
      await page.setContent(`<iframe id="room" style="width:100%;height:100vh;border:0"></iframe>`);
      // The move is posted the moment the page says it listens.
      await page.evaluate(([src, path]) => {
        const frame = document.querySelector("iframe")!;

        window.addEventListener("message", (event) => {
          if (event.source !== frame.contentWindow || event.origin !== window.location.origin || event.data?.kind !== "bmo-embed-ready") return;
          frame.contentWindow!.postMessage({ kind: "bmo-embed-go", path }, window.location.origin);
        });
        frame.src = src!;
      }, [`${origin}/rooms/${CHAT}?embed=1`, `/rooms/${CHAT}?embed=1&back=1&color=teal`]);

      const room = page.frameLocator("#room");

      await room.locator("[data-room-back]").waitFor();

      const drawn = await room.locator('[data-room-mark] [data-slot="fallback"]').locator("..").evaluate((face: HTMLElement) => {
        const probe = document.body.appendChild(document.createElement("i"));
        probe.style.backgroundColor = "var(--color-teal-700)";
        const teal = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return { teal, circle: getComputedStyle(face).backgroundColor };
      });

      expect(drawn.circle).toBe(drawn.teal);
    } finally {
      await page.close();
    }
  }, TEST_MS);

  test("stands its head's letter on the colour the framing screen names", async () => {
    const page = await signedIn(PHONE);

    try {
      await framing(page, `/rooms/${CHAT}?embed=1&color=teal`);

      const circle = page.frameLocator("#room").locator('[data-room-mark] [data-slot="fallback"]').locator("..");

      await circle.waitFor();

      const drawn = await circle.evaluate((face: HTMLElement) => {
        const probe = document.body.appendChild(document.createElement("i"));
        probe.style.backgroundColor = "var(--color-teal-700)";
        const teal = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return { teal, circle: getComputedStyle(face).backgroundColor };
      });

      expect(drawn.teal).not.toBe("rgba(0, 0, 0, 0)");
      expect(drawn.circle).toBe(drawn.teal);
    } finally {
      await page.close();
    }
  }, TEST_MS);

  test("of a room the list never holds stands named, with its box and its messages, while the list is unanswered", async () => {
    const page = await signedIn(PHONE);
    const list = Promise.withResolvers<void>();

    await page.route(/\/api\/rooms(\?|$)/, async (route) => {
      await list.promise;
      await route.abort();
    });
    await page.route(new RegExp(`/api/rooms/${CHAT}/head$`), (route) => route.fulfill({ json: { title: "project-a", agent: null, writable: true, listed: false } }));
    await page.route(new RegExp(`/api/rooms/${CHAT}/messages(\\?|$)`), (route) => route.fulfill({ json: { messages: [LINE], judgements: [], hasMore: false } }));

    try {
      await framing(page, `/rooms/${CHAT}?embed=1`);

      const room = page.frameLocator("#room");

      await room.getByText("project-a", { exact: true }).first().waitFor();
      await room.locator(`[data-message="m${LINE.messageId}"]`).waitFor();
      await room.locator("[data-composer-words]").first().tap();
      expect(await room.getByText(String(CHAT), { exact: true }).count()).toBe(0);
    } finally {
      list.resolve();
      await page.close();
    }
  }, TEST_MS);

  test("asked plainly, the room stands in the shell, and only the embedded page may be framed", async () => {
    const page = await signedIn(DESK);
    const plain = await page.goto(`${origin}/rooms/${CHAT}`);

    expect(plain?.headers()["content-security-policy"]).toBe("frame-ancestors 'none'");
    await page.locator("[data-composer-words]").first().waitFor();

    const embedded = await page.goto(`${origin}/rooms/${CHAT}?embed=1`);

    expect(embedded?.headers()["content-security-policy"]).toBe("frame-ancestors 'self'");
    await page.close();
  }, TEST_MS);
});
