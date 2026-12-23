import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, BrowserContext, Page, Route } from "playwright-core";
import type { SecretField, SecretKind, SecretKindList } from "../../apps/web/shared/secret-kinds";
import type { ArchivedMessage, MessagePage, SecretList, TelegramFormat } from "../../apps/web/shared/types";

// A secret handed to an agent (docs/web.md, 「Settings」, the secret store section): the form asking it in every kind the
// server seeds, and a request link pressed in place, whose save answers the room. No value stands in any request but
// the store's write, nor in the browser's storage. The room is a fixture this test serves through the page's own
// routes; the console around it, with the account service and its secret store on a scratch folder, is the one given in
// BMO_CONSOLE_TEST_URL, which tests/support/browser-console.ts stands up. The suite stands up no console, so there it
// skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "secret-request", password: "fixture-password-2649" };
const CHAT = -100_000_002_649;
const AGENT = 777_002;
// Every value typed here carries this mark, so a value standing anywhere it must not is found by it.
const MARK = "sv-2649-";
// The harness's store stands across runs, so each run's names are its own.
const RUN = Date.now().toString(36);
const TEST_MS = 180_000;

let browser: Browser | null = null;
let cookie = "";
let owner = 0;

async function signIn(account: { name: string; password: string }): Promise<string> {
  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(account) });

  expect(login.ok).toBe(true);

  return login.headers.get("set-cookie")!.split(";")[0]!;
}

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  cookie = await signIn(ACCOUNT);
  owner = ((await (await fetch(`${origin}/api/owner`, { headers: { cookie } })).json()) as { chatId: number | null }).chatId ?? 1;
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

// The room's line, and every word the screen sent into it.
class Room {
  readonly rows: ArchivedMessage[] = [];
  readonly said: string[] = [];
  private next = 9_000;
  private clock = Math.floor(Date.now() / 1000) - 600;

  say(text: string, mine: boolean, formats?: TelegramFormat[]): ArchivedMessage {
    this.clock += 5;

    const row: ArchivedMessage = {
      ...(formats === undefined ? {} : { formats }),
      chatId: CHAT,
      messageId: String(this.next++),
      senderId: mine ? owner : AGENT,
      senderName: mine ? ACCOUNT.name : "agent-a",
      sentAt: this.clock,
      text,
      imagePath: null,
      replyToMessageId: null
    };

    this.rows.push(row);

    return row;
  }

  page(query: URLSearchParams): MessagePage {
    if (query.has("after")) {
      const from = this.rows.findIndex((row) => row.messageId === query.get("after")) + 1;

      return { messages: this.rows.slice(from), judgements: [], hasMore: false };
    }

    return { messages: this.rows, judgements: [], hasMore: false };
  }
}

// What went out of the page: each request's address and body.
interface Sent {
  method: string;
  url: string;
  body: string;
}

// A browser opened on the room, signed in.
async function open(room: Room, sent: Sent[]): Promise<BrowserContext> {
  const context = await browser!.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

  await context.route(/\/api\/control$/, (route) => route.fulfill({ json: { reachable: true, ownerChatId: owner } }));
  // Each connection names the bot's run and ends; the next one is the stream coming back, which the room answers by
  // reading its end, so a row added to the fixture arrives as a new message does.
  await context.route(/\/api\/events(\?|$)/, (route) =>
    route.fulfill({ contentType: "text/event-stream", body: `retry: 500\n\nevent: run\ndata: {"run":"fixture"}\n\n` })
  );
  await context.route(/\/api\/rooms$/, (route) =>
    route.fulfill({ json: [{ chatId: CHAT, title: "secret room", messageCount: room.rows.length, lastMessageAt: room.rows.at(-1)?.sentAt ?? null, unread: 0, firstUnread: null, readTo: null }] })
  );
  await context.route(new RegExp(`/api/rooms/${CHAT}/`), (route) => answerRoom(route, room));
  context.on("request", (request) => sent.push({ method: request.method(), url: request.url(), body: request.postData() ?? "" }));

  return context;
}

async function answerRoom(route: Route, room: Room): Promise<void> {
  const url = new URL(route.request().url());

  if (url.pathname.endsWith("/messages")) {
    await route.fulfill({ json: room.page(url.searchParams) });
  } else if (url.pathname.endsWith("/read")) {
    await route.fulfill({ json: { unread: 0, firstUnread: null, readTo: null } });
  } else if (url.pathname.endsWith("/say")) {
    const body = route.request().postDataJSON() as { text: string };

    room.said.push(body.text);
    await route.fulfill({ json: { messageId: room.say(body.text, true).messageId } });
  } else {
    await route.fulfill({ status: 404, json: { message: "no such fixture" } });
  }
}

async function visit(page: Page, path: string): Promise<void> {
  await page.goto(`${origin}${path}`, { waitUntil: "load" });
  await hydrated(page);
  await page.locator("[data-composer-words]").first().waitFor({ timeout: 30_000 });
}

// The page has taken over what the server drew, so what is typed into it stays.
async function hydrated(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const root: (Element & { __vue_app__?: { $nuxt?: { isHydrating?: boolean } } }) | null = document.querySelector("#__nuxt");

    return root?.__vue_app__?.$nuxt?.isHydrating === false;
  });
}

// A request link to this room, as an agent writes it.
function requestLink(query: string): string {
  return `${origin}/rooms/${CHAT}?${query}`;
}

// No value stands in any request but the store's write, nor in the browser's storage.
async function expectNoValueOutside(page: Page, sent: readonly Sent[]): Promise<void> {
  const stray = sent.filter((one) => (one.url.includes(MARK) || one.body.includes(MARK)) && !(one.method === "POST" && new URL(one.url).pathname.endsWith("/api/secrets")));

  expect(stray.map((one) => `${one.method} ${one.url}`)).toEqual([]);
  expect(sent.some((one) => one.url.includes(MARK))).toBe(false);

  const stored = await page.evaluate(() => JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage }, href: location.href }));

  expect(stored).not.toContain(MARK);
}

async function kept(): Promise<SecretList["secrets"]> {
  return ((await (await fetch(`${origin}/api/secrets`, { headers: { cookie } })).json()) as SecretList).secrets;
}

// A value for each field: the kind's file is then these, joined as the form writes them.
function valueOf(kind: SecretKind, field: SecretField): string {
  return field.input === "lines" ? `${MARK}${kind.key}\nline two\n` : `${MARK}${kind.key}-${field.key.toLowerCase()}`;
}

const FILE_BYTES = Buffer.from([0, 255, 128, 10, 0x73, 0x76]);

function fileBytes(kind: SecretKind): number {
  if (kind.fields.length === 1) {
    const field = kind.fields[0]!;

    return field.input === "file" ? FILE_BYTES.length : Buffer.byteLength(valueOf(kind, field));
  }

  return Buffer.byteLength(kind.fields.map((field) => `${field.key}=${valueOf(kind, field)}\n`).join(""));
}

async function fillFields(page: Page, kind: SecretKind): Promise<void> {
  for (const field of kind.fields) {
    const box = page.locator(`[data-secret-field="${field.key}"]`);

    if (field.input === "file") {
      await box.locator("[data-secret-file-picker]").setInputFiles({ name: "service.json", mimeType: "application/octet-stream", buffer: FILE_BYTES });
    } else {
      await box.locator(field.input === "lines" ? "textarea" : "input").first().fill(valueOf(kind, field));
    }

    if (field.input === "line") {
      expect(await box.locator("input").first().getAttribute("type")).toBe(field.masked ? "password" : "text");
    }
  }
}

async function chooseKind(page: Page, name: string): Promise<void> {
  await page.locator("[data-secret-kind]").click();
  await page.getByRole("option", { name, exact: true }).click();
  // The list closes on the choice, so what is typed next goes to the form rather than to the list's search.
  await page.getByRole("listbox").waitFor({ state: "detached", timeout: 10_000 });
}

async function openSecretForm(page: Page): Promise<void> {
  await page.locator(`button[aria-label="${wording("room.action.attach_file")}"]`).first().click();
  await page.getByRole("menuitem", { name: wording("room.action.attach_secret") }).click();
  await page.locator("[data-secret-form]").waitFor({ timeout: 10_000 });
}

describe.skipIf(!origin || !touchReady())("a secret handed to an agent", () => {
  test("every seeded kind writes its file, the chips go in as names alone, and no value goes anywhere else", async () => {
    const kinds = ((await (await fetch(`${origin}/api/secret-kinds`, { headers: { cookie } })).json()) as SecretKindList).kinds;
    const room = new Room();
    const sent: Sent[] = [];

    expect(kinds.length).toBeGreaterThan(0);
    room.say("hello", false);

    const context = await open(room, sent);

    try {
      const page = await context.newPage();

      await visit(page, `/rooms/${CHAT}`);

      for (const kind of kinds) {
        await openSecretForm(page);
        await chooseKind(page, kind.name);
        await page.locator("[data-secret-name]").fill(`kind-${RUN}-${kind.key}`);
        await fillFields(page, kind);
        await page.locator("[data-secret-save]").click();
        await page.locator("[data-secret-form]").waitFor({ state: "detached", timeout: 10_000 });
      }

      expect(await page.locator("[data-handed-secret]").count()).toBe(kinds.length);

      const store = await kept();

      for (const kind of kinds) {
        expect(store.find((one) => one.name === `kind-${RUN}-${kind.key}`)?.bytes).toBe(fileBytes(kind));
      }

      await page.locator("form [type='submit']").first().click();
      await page.locator("[data-handed-secret]").first().waitFor({ state: "detached", timeout: 10_000 });

      const lines = kinds.map((kind) => wording("secrets.message.handed", { name: `kind-${RUN}-${kind.key}`, kind: kind.name })).join("\n");

      expect(await until(() => room.said.length > 0)).toBe(true);
      expect(room.said).toEqual([lines]);
      await expectNoValueOutside(page, sent);
    } finally {
      await context.close();
    }
  }, TEST_MS);

  test("a request link opens the form in place, and a save answers the room and reads as saved", async () => {
    const room = new Room();
    const sent: Sent[] = [];

    room.say(`Please hand me the deploy key: ${requestLink(`secret=req-${RUN}.token&kind=api-key&for=the%20deploy`)}`, false);

    const context = await open(room, sent);

    try {
      const page = await context.newPage();

      await visit(page, `/rooms/${CHAT}`);

      const line = page.locator(`[data-secret-request="req-${RUN}.token"]`);

      await line.waitFor({ timeout: 20_000 });
      expect(await line.getAttribute("data-saved")).toBeNull();

      const before = page.url();

      await page.locator(`[data-words] a[href*="secret=req-${RUN}.token"]`).first().click();
      await page.locator("[data-secret-form]").waitFor({ timeout: 10_000 });
      expect(page.url()).toBe(before);
      expect(await page.locator("[data-secret-name]").inputValue()).toBe(`req-${RUN}.token`);

      await page.locator('[data-secret-field="API_KEY"] input').fill(`${MARK}link`);
      await page.locator("[data-secret-save]").click();
      await page.locator("[data-secret-form]").waitFor({ state: "detached", timeout: 10_000 });

      expect(await until(() => room.said.length > 0)).toBe(true);
      expect(room.said).toEqual([wording("secrets.message.request_saved", { name: `req-${RUN}.token`, kind: await kindName("api-key") })]);
      await page.locator(`[data-secret-request="req-${RUN}.token"][data-saved]`).waitFor({ timeout: 10_000 });
      await expectNoValueOutside(page, sent);
    } finally {
      await context.close();
    }
  }, TEST_MS);
});

// Whether a condition comes to hold within the time given.
async function until(holds: () => boolean, ms = 15_000): Promise<boolean> {
  const end = Date.now() + ms;

  while (Date.now() < end) {
    if (holds()) return true;

    await Bun.sleep(150);
  }

  return false;
}

async function kindName(key: string): Promise<string> {
  const kinds = ((await (await fetch(`${origin}/api/secret-kinds`, { headers: { cookie } })).json()) as SecretKindList).kinds;

  return kinds.find((kind) => kind.key === key)!.name;
}
