import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { openRoomInfo, roomInfo } from "./room-info";
import { goInApp, holdsFocus, standsOnTop } from "./top-layer";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, Page } from "playwright-core";
import type { ArchivedMessage, RoomHolding, RoomHoldingPage, RoomMembersView, RoomPicturePage, RoomOwnerVoice, RoomProvidersView, RoomSupervisorStanding } from "../../apps/web/shared/types";

// The room information the room's name opens (docs/web.md, the room screen's room information), in the room the
// console made on the record road that the harness's receiver stands: its tabs stand on one row at every width, the
// room's menu no longer carries what it holds, each kind of what the messages carried stands newest first across its
// pages with what it says when it holds none, a line's show-in-message closes it onto the message, it carries no
// callers' tab and closes at once since nothing in it waits, while the room's picture asks first with a picture picked
// and not saved, the chat services carrying the room stand as labels in its head for the owner with no tab of their
// own, and the supervisors that answer the room stand in the members tab's list after its people, each marked as a
// supervisor with its switch that answers the room's messages, a named one taken out and another named there. What opens over the view (a picture or a video of the media tab, the room's picture,
// its picture setting and the search the shortcut opens) stands over it, after a return to the room and across the
// narrow width too, and back or Esc closes it alone. What each tab reads is served
// through the page's own routes, since the harness's receiver keeps no such messages. It drives the console
// tests/support/browser-console.ts stands up; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "room-info", password: "fixture-password-3755" };
const RECORD_CHAT = -9_000_000_000_099;

const MEMBERS = { members: [{ person: 9_000_000_000_101, face: 9_000_000_000_101, name: "member-a", status: null, account: null, inConsole: false, muted: null, supervisor: null }], chatMembers: "listed", entry: { letIn: false, takeOut: false, messenger: false, leaves: true }, mayMute: false, supervisors: [] } satisfies RoomMembersView;

// A one-pixel picture, for the media tab's square.
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

// A control pressed the way the width's reader presses it: a finger on a phone, a pointer elsewhere.
async function press(target: import("playwright-core").Locator, phone: boolean): Promise<void> {
  if (phone) await target.tap();
  else await target.click();
}

// What `read` answers once it holds, read again until it does or the time is up.
async function until<T>(read: () => Promise<T>, holds: (value: T) => boolean, ms = 10_000): Promise<T> {
  const end = Date.now() + ms;
  let value = await read();

  while (!holds(value) && Date.now() < end) {
    await new Promise((done) => setTimeout(done, 50));
    value = await read();
  }

  return value;
}

function message(messageId: string, sentAt: number, over: Partial<ArchivedMessage>): ArchivedMessage {
  return { chatId: RECORD_CHAT, messageId, senderId: 11, senderName: "person-a", sentAt, text: "", imagePath: null, replyToMessageId: null, ...over };
}

const file = (id: number, kind: "audio" | "document", name: string) => ({ id, kind, name, bytes: 2048, type: kind === "audio" ? "audio/ogg" : "application/pdf", available: true });

// What each tab is answered, page by page: the files over two pages, a page each for the rest, and no music at all.
// `shown` is the number of a message the room's line holds, so a line's show-in-message has a message to land on.
function pages(shown: string): Record<RoomHolding, RoomHoldingPage[]> {
  return {
    media: [{ messages: [message("901", 1_790_000_100, { imagePath: "/kept/901.png" })], hasMore: false }],
    file: [
      { messages: [message(shown, 1_790_000_300, { attachments: [file(31, "document", "newer.pdf")] })], hasMore: true },
      { messages: [message("902", 1_790_000_200, { attachments: [file(21, "document", "older.pdf")] })], hasMore: false }
    ],
    link: [{ messages: [message("903", 1_790_000_100, { text: "read https://example.com/page now" })], hasMore: false }],
    music: [{ messages: [], hasMore: false }],
    voice: [{ messages: [message("904", 1_790_000_100, { attachments: [file(41, "audio", "voice.ogg")], voiceSeconds: 7, transcript: "words heard" })], hasMore: false }]
  };
}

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

// The media tab holding a video as well as the picture, for what each opens over the view.
const WITH_VIDEO: RoomHoldingPage[] = [
  {
    messages: [
      message("905", 1_790_000_200, { attachments: [{ id: 51, kind: "video", name: "clip.mp4", bytes: 2048, type: "video/mp4", available: true }] }),
      message("901", 1_790_000_100, { imagePath: "/kept/901.png" })
    ],
    hasMore: false
  }
];

// The room's pictures as its viewer walks them: the one picture the media tab holds.
const PICTURES: RoomPicturePage = {
  pictures: [{ messageId: "901", place: 0, album: null, senderName: "person-a", sentAt: 1_790_000_100, text: "", file: { name: "901.png", bytes: 68, type: "image/png" } }],
  hasMore: false,
  before: 0,
  total: 1
};

interface RoomSetUp {
  // Whether the room wears a picture of its own, which the room information's head opens whole.
  pictured?: boolean;
  // What the media tab is answered in place of its usual page.
  media?: RoomHoldingPage[];
  // What the room's chat services and supervisors are answered: the providers, the room's names as they now stand, the
  // supervisors standing by their own accounts, the ones it may still name, the whole lists each write of the names
  // was asked with and each switch turned.
  services?: {
    providers: RoomProvidersView;
    supervisors?: string[];
    byAccount?: RoomSupervisorStanding[];
    labels?: Record<string, string>;
    candidates?: { name: string; label: string }[];
    writes?: string[][];
    turned?: { name: string; on: boolean }[];
    off?: string[];
    // Why the owner's account cannot answer the room, where it cannot.
    ownerVoice?: RoomOwnerVoice | null;
    // The member number each supervisor's bot stands under among the room's people, where its bot is one of them.
    bots?: Record<string, number>;
    // Whether the named supervisors and the owner's voice follow the avatar switch: where it is off they have no voice,
    // the receiver's `avatar-off`, and where it is on they answer in the owner's account.
    followsAvatar?: boolean;
  };
  // Whether the reader governs the room, and its avatar mode as the server answers it: whether a chat service carries
  // the room, the switch as it stands, each write it was asked with, and whether the next write is refused.
  avatar?: { governs: boolean; chatService: boolean; on: boolean; writes: boolean[]; refusing?: boolean };
}

// The room open at a width, every tab's read answered here, and the number of the room's newest message.
async function roomOpen(width: number, height: number, phone: boolean, setUp: RoomSetUp = {}): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, serviceWorkers: "block", reducedMotion: "reduce", locale: "ko-KR" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

  const page = await context.newPage();
  let answered: Record<RoomHolding, RoomHoldingPage[]> | null = null;

  // The supervisors the members read carries, as the receiver holds the room at the moment of the read.
  let standingNow = (): RoomSupervisorStanding[] => [];

  // The members read as the server answers it: a supervisor whose bot is among the people is that bot's row, where
  // the reader may set the people's do-not-wake, and every other supervisor stands after them.
  const membersNow = (): RoomMembersView => {
    if (!setUp.services) return MEMBERS;

    const bots = setUp.services.bots ?? {};
    const standing = standingNow();
    const botRows = standing.flatMap((one) => (bots[one.name] === undefined ? [] : [{ person: bots[one.name]!, face: bots[one.name]!, name: one.label, status: null, account: null, inConsole: false, muted: false, supervisor: one }]));
    const people = Object.keys(bots).length === 0 ? MEMBERS.members : MEMBERS.members.map((member) => ({ ...member, muted: false }));

    return {
      ...MEMBERS,
      members: [...people, ...botRows],
      entry: { letIn: false, takeOut: false, messenger: true, leaves: true },
      mayMute: Object.keys(bots).length > 0,
      supervisors: standing.filter((one) => bots[one.name] === undefined)
    };
  };

  await page.route(`**/api/rooms/${RECORD_CHAT}/members`, (route) => route.fulfill({ json: membersNow() }));
  if (setUp.services) {
    const services = setUp.services;

    services.supervisors ??= [];
    services.byAccount ??= [];
    services.labels ??= {};
    services.candidates ??= SUPERVISOR_CANDIDATES;
    services.writes ??= [];
    services.turned ??= [];
    services.off ??= [];

    // The supervisors standing in the room as the receiver would answer them: the named ones in the owner's account,
    // then the ones by their own accounts, each on unless turned off.
    const avatarOff = (): boolean => services.followsAvatar === true && setUp.avatar?.on === false;
    const standing = (): RoomSupervisorStanding[] => [
      ...services.supervisors!.map((name) => ({
        name,
        label: services.labels![name] ?? name,
        named: true,
        byAccount: false,
        on: !services.off!.includes(name),
        ...(avatarOff() ? { voice: "none" as const, voiceless: "avatar-off" } : { voice: "owner-account" as const, voiceless: null })
      })),
      ...services.byAccount!.map((one) => ({ ...one, on: !services.off!.includes(one.name) }))
    ];

    standingNow = standing;

    await page.route(`**/api/rooms/${RECORD_CHAT}/providers`, (route) => route.fulfill({ json: services.providers }));
    await page.route(`**/api/rooms/${RECORD_CHAT}/supervisors`, async (route) => {
      if (route.request().method() === "PUT") {
        const names = (route.request().postDataJSON() as { supervisors: string[] }).supervisors;

        services.writes!.push(names);
        services.supervisors = [...names].sort();
      }

      const held = standing();
      const candidates = services.candidates!.filter((one) => !held.some((stood) => stood.name === one.name));

      await route.fulfill({ json: { supervisors: services.supervisors, candidates, standing: held, ownerVoice: avatarOff() ? { why: "avatar-off", service: PROVIDER_A.label } : (services.ownerVoice ?? null) } });
    });
    await page.route(`**/api/rooms/${RECORD_CHAT}/supervisors/*/answering`, async (route) => {
      const name = decodeURIComponent(new URL(route.request().url()).pathname.split("/").at(-2) ?? "");
      const on = (route.request().postDataJSON() as { on: boolean }).on;

      services.turned!.push({ name, on });
      services.off = on ? services.off!.filter((one) => one !== name) : [...services.off!, name];
      await route.fulfill({ json: { name, on } });
    });
  }
  if (setUp.avatar) {
    const avatar = setUp.avatar;

    await page.route(`**/api/rooms/${RECORD_CHAT}/governance`, (route) => route.fulfill({ json: { governs: avatar.governs } }));
    await page.route(`**/api/rooms/${RECORD_CHAT}/avatar-mode`, async (route) => {
      if (route.request().method() !== "PUT") return await route.fulfill({ json: { on: avatar.on, chatService: avatar.chatService } });

      const on = (route.request().postDataJSON() as { on: boolean }).on;

      avatar.writes.push(on);
      if (avatar.refusing) {
        const refusal = wording("room.error.not_room_leader");

        return await route.fulfill({ status: 403, json: { statusCode: 403, statusMessage: refusal, message: refusal } });
      }
      avatar.on = on;
      await route.fulfill({ json: { on } });
    });
  }
  await page.route("**/api/images/**", (route) => route.fulfill({ contentType: "image/png", body: PIXEL }));
  await page.route(`**/api/rooms/${RECORD_CHAT}/pictures?*`, (route) => route.fulfill({ json: PICTURES }));
  if (setUp.pictured) {
    await page.route("**/api/avatars", (route) => route.fulfill({ json: [{ kind: "room", id: RECORD_CHAT, url: "/api/images/room-face.png" }] }));
  }
  await page.route(`**/api/rooms/${RECORD_CHAT}/holding?*`, async (route) => {
    const query = new URL(route.request().url()).searchParams;
    const kind = query.get("kind") as RoomHolding;
    const served = answered![kind];

    await route.fulfill({ json: query.has("before") ? served[1] : served[0] });
  });
  await page.goto(`${origin}/rooms/${RECORD_CHAT}`, { waitUntil: "load" });

  const newest = page.locator("[data-message-id]").last();

  await newest.waitFor({ timeout: 30_000 });
  answered = pages((await newest.getAttribute("data-message-id"))!);
  if (setUp.media) answered.media = setUp.media;

  return { page, close: () => context.close() };
}

const TABS = ["members", "media", "files", "links", "music", "voice", "situation", "session"] as const;

// A provider the pack holds no name for, called by the pack's word for a messenger with its key.
const PROVIDER_A = { key: "provider-a", label: wording("room.label.road_other", { key: "provider-a" }) };
const RECORD = { key: "record", label: wording("room.label.road_record") };

// The supervisors the room may be told to call: every one the deployment registers less the agents already standing
// in it. A name the room carries outside them, `person-b`, stands among the choices by its own name alone.
const SUPERVISOR_CANDIDATES = [
  { name: "agent-a", label: "Agent A" },
  { name: "agent-b", label: "Agent B" }
];

describe.skipIf(!origin || !touchReady())("the room information", () => {
  for (const [width, height, phone] of [[1280, 900, false], [360, 780, true]] as const) {
    test(`opens from the room's name with its tabs on one row, and the room's menu holds none of them, ${width}px wide`, async () => {
      const { page, close } = await roomOpen(width, height, phone);

      try {
        await page.locator("[data-room-menu]").click();
        await page.getByRole("menu").waitFor({ timeout: 10_000 });

        const entries = await page.getByRole("menuitem").allInnerTexts();

        for (const name of ["members", "situation", "session"] as const) {
          expect(entries.map((entry) => entry.trim())).not.toContain(wording(`room_info.label.${name}`));
        }
        await page.keyboard.press("Escape");
        await page.getByRole("menu").waitFor({ state: "detached", timeout: 10_000 });

        const sheet = await openRoomInfo(page);
        const tabs = sheet.getByRole("tab");

        expect(await tabs.allInnerTexts()).toEqual(TABS.map((name) => wording(`room_info.label.${name}`)));

        // One row no taller than a tab row, every tab on it, scrolling sideways where it is narrower than they are.
        const row = await sheet.locator("[data-room-info-tabs] [role=tablist]").evaluate((list) => ({
          height: list.getBoundingClientRect().height,
          tops: [...list.querySelectorAll("[role=tab]")].map((tab) => Math.round(tab.getBoundingClientRect().top)),
          scrolls: list.scrollWidth > list.clientWidth
        }));

        expect(row.height).toBeLessThanOrEqual(40);
        expect(new Set(row.tops).size).toBe(1);
        expect(row.scrolls).toBe(width < 600);
      } finally {
        await close();
      }
    }, 90_000);

    test(`stands each kind newest first across its pages, says when it holds none, and lands a line on its message, ${width}px wide`, async () => {
      const { page, close } = await roomOpen(width, height, phone);

      try {
        const sheet = await openRoomInfo(page, wording("room_info.label.media"));

        await sheet.locator("[data-room-holding=media] [data-held=picture]").waitFor({ timeout: 10_000 });
        expect(await sheet.locator("[data-room-holding=media] [data-held]").count()).toBe(1);
        // The tab first shown stands hidden once another stands.
        expect(await sheet.locator("[data-room-members]").isVisible()).toBe(false);

        await sheet.getByRole("tab", { name: wording("room_info.label.files"), exact: true }).click();

        const files = sheet.locator("[data-room-holding=file] [data-held=file]");

        await files.nth(1).waitFor({ timeout: 10_000 });
        expect((await files.allInnerTexts()).map((line) => line.split("\n")[0])).toEqual(["newer.pdf", "older.pdf"]);

        await sheet.getByRole("tab", { name: wording("room_info.label.links"), exact: true }).click();

        const link = sheet.locator("[data-room-holding=link] [data-held=link] a");

        await link.waitFor({ timeout: 10_000 });
        expect(await link.getAttribute("href")).toBe("https://example.com/page");
        expect(await link.getAttribute("target")).toBe("_blank");

        await sheet.getByRole("tab", { name: wording("room_info.label.music"), exact: true }).click();
        await sheet.getByText(wording("room_info.label.music_none"), { exact: true }).waitFor({ timeout: 10_000 });

        await sheet.getByRole("tab", { name: wording("room_info.label.voice"), exact: true }).click();
        await sheet.getByText("words heard", { exact: true }).waitFor({ timeout: 10_000 });

        // The newer file came in a message the room's line holds: its show-in-message closes the view onto it.
        await sheet.getByRole("tab", { name: wording("room_info.label.files"), exact: true }).click();
        await files.first().locator("[data-held-show]").click();
        await roomInfo(page).waitFor({ state: "detached", timeout: 10_000 });
        expect(new URL(page.url()).pathname).toEndWith(`/rooms/${RECORD_CHAT}`);
      } finally {
        await close();
      }
    }, 90_000);

    test(`closes at once, and asks before closing only while a picked room picture waits, ${width}px wide`, async () => {
      const { page, close } = await roomOpen(width, height, phone);

      try {
        await openRoomInfo(page, wording("room_info.label.media"));
        await page.keyboard.press("Escape");
        await roomInfo(page).waitFor({ state: "detached", timeout: 10_000 });

        const question = page.getByRole("alertdialog").or(page.getByRole("dialog", { name: wording("common.title.discard_changes") }));

        // The room's picture, opened from the head, asks before it closes while a picked picture waits unsaved.
        await (await openRoomInfo(page)).locator("[data-room-info-set-picture]").click();

        const setting = page.locator("[data-picture-setting='room']");

        await setting.locator("input[type=file]").setInputFiles({ name: "room.png", mimeType: "image/png", buffer: PIXEL });
        await page.keyboard.press("Escape");
        await question.waitFor({ timeout: 10_000 });
        await page.goBack();
        await question.waitFor({ state: "detached", timeout: 10_000 });
        expect(await setting.isVisible()).toBe(true);
      } finally {
        await close();
      }
    }, 90_000);

    test(`stands the room's chat services as labels in its head and keeps no tab of them, ${width}px wide`, async () => {
      const { page, close } = await roomOpen(width, height, phone, { services: { providers: { on: [PROVIDER_A, RECORD] } } });

      try {
        const sheet = await openRoomInfo(page, wording("room_info.label.members"));
        const labels = sheet.locator("[data-room-road-label]");

        await until(async () => await labels.count(), (count) => count === 2);
        expect(await labels.allInnerTexts()).toEqual([PROVIDER_A.label, RECORD.label]);
        expect(await sheet.getByRole("tab", { name: PROVIDER_A.label }).count()).toBe(0);
        expect(await sheet.locator("[data-room-providers], [data-room-mode]").count()).toBe(0);
      } finally {
        await close();
      }
    }, 90_000);

    test(`lists each of a messenger room's supervisors once marked as a supervisor, its bot's own row where its bot is a member, turns one off, takes a named one out and names another through the add-dialog, ${width}px wide`, async () => {
      const services: NonNullable<RoomSetUp["services"]> = {
        providers: { on: [PROVIDER_A] },
        supervisors: ["agent-a"],
        labels: { "agent-a": "Agent A", "agent-b": "Agent B" },
        byAccount: [{ name: "agent-c", label: "Agent C", named: false, byAccount: true, on: true, voice: "own-account", voiceless: null }],
        bots: { "agent-c": 9_000_000_000_131 }
      };
      const { page, close } = await roomOpen(width, height, phone, { services });

      try {
        const sheet = await openRoomInfo(page, wording("room_info.label.members"));
        const list = sheet.locator("[data-room-members]");
        const named = list.locator('[data-room-supervisor="agent-a"]');
        const byAccount = list.locator('[data-room-member="9000000000131"]');
        const person = list.locator('[data-room-member="9000000000101"]');

        await named.waitFor({ timeout: 10_000 });

        // Each supervisor stands once, by its label and marked as a supervisor: the one whose bot is a member as that
        // bot's row among the people, the named one after them; the tab carries no section of its own and no line on
        // how the room's supervisors answer or where people are added.
        expect((await list.locator("[data-room-member], [data-room-supervisor]").evaluateAll((rows) => rows.map((row) => row.getAttribute("data-room-supervisor") ?? `member:${row.getAttribute("data-room-member")}`)))).toEqual(["member:9000000000101", "member:9000000000131", "agent-a"]);
        expect(await list.getByText("Agent C", { exact: true }).count()).toBe(1);
        expect(await named.innerText()).toContain("Agent A");
        expect(await named.locator("[data-member-supervisor]").innerText()).toBe(wording("members.label.supervisor"));
        expect(await byAccount.locator("[data-member-supervisor]").innerText()).toBe(wording("members.label.supervisor"));
        expect(await person.locator("[data-member-supervisor]").count()).toBe(0);
        expect(await sheet.locator("[data-room-supervisors], [data-room-supervisor-voice], [data-room-owner-voice], [data-room-messenger-members]").count()).toBe(0);
        // A person carries the do-not-wake switch; a supervisor, its bot's row among them, the answering one alone.
        expect(await person.locator("[data-member-no-wake]").count()).toBe(1);
        expect(await person.locator("[data-member-answers]").count()).toBe(0);
        expect(await byAccount.locator("[data-member-no-wake]").count()).toBe(0);
        expect(await sheet.locator("[data-room-supervisor] [data-member-no-wake]").count()).toBe(0);
        // The one whose bot is in the room leaves only as the bot leaves the messenger's room.
        expect(await byAccount.locator("[data-room-supervisor-remove]").count()).toBe(0);

        // Its switch answers the room's messages, and turning it off writes as the receiver answers.
        const answers = byAccount.locator("[data-member-answers]");

        expect(await answers.innerText()).toBe(wording("members.label.answers"));

        const switching = byAccount.getByRole("switch", { name: wording("members.aria.answers", { name: "Agent C" }) });

        expect(await switching.getAttribute("aria-checked")).toBe("true");
        expect(await standsOnTop(switching)).toBe(true);
        await press(switching, phone);
        await until(async () => await switching.getAttribute("aria-checked"), (checked) => checked === "false");
        expect(services.turned).toEqual([{ name: "agent-c", on: false }]);

        // The take-out writes the names without it; the add writes them with the one chosen.
        await press(named.locator("[data-room-supervisor-remove]"), phone);
        await named.waitFor({ state: "detached", timeout: 10_000 });
        expect(services.writes).toEqual([[]]);

        // One more is called in on the tab's add-dialog, which a messenger's room opens for the administrator with
        // supervisors alone to choose, with no line about the people or the bots; the one whose bot is in the room
        // stands in the list and is no choice.
        await press(sheet.locator("[data-room-let-in]"), phone);
        const dialog = page.getByRole("dialog", { name: wording("members.title.let_in") });

        await dialog.waitFor({ timeout: 10_000 });
        expect(await dialog.locator("form p").count()).toBe(0);
        await press(dialog.getByLabel(wording("members.label.choice"), { exact: true }).first(), phone);
        if (phone) await press(page.locator("[data-reka-popper-content-wrapper] input").first(), phone);

        const other = page.getByRole("option").filter({ hasText: "Agent B" }).first();

        await other.waitFor({ timeout: 10_000 });
        expect(await page.getByRole("option").filter({ hasText: "Agent C" }).count()).toBe(0);
        await press(other, phone);
        await page.keyboard.press("Escape");
        await dialog.locator("[data-room-chosen]").filter({ hasText: "Agent B" }).waitFor({ timeout: 10_000 });
        await press(dialog.getByRole("button", { name: wording("common.action.add"), exact: true }), phone);
        await dialog.waitFor({ state: "hidden", timeout: 30_000 });
        await list.locator('[data-room-supervisor="agent-b"]').waitFor({ timeout: 10_000 });
        expect(services.writes!.at(-1)).toEqual(["agent-b"]);
      } finally {
        await close();
      }
    }, 90_000);

    test(`stands the avatar mode at the head of the members tab for whoever governs a messenger's room, sets it as pressed and springs back a refusal, ${width}px wide`, async () => {
      const avatar: NonNullable<RoomSetUp["avatar"]> = { governs: true, chatService: true, on: false, writes: [] };
      const { page, close } = await roomOpen(width, height, phone, { services: { providers: { on: [PROVIDER_A, RECORD] } }, avatar });

      try {
        const sheet = await openRoomInfo(page, wording("room_info.label.members"));
        const row = sheet.locator("[data-room-avatar-mode]");
        const switching = row.getByRole("switch", { name: wording("room_info.label.avatar_mode") });

        await switching.waitFor({ timeout: 10_000 });
        expect(await row.innerText()).toContain(wording("room_info.label.avatar_mode"));
        // Its line under it breaks after each sentence, and it stands above the members' list.
        expect((await row.innerText()).split("\n")).toEqual(expect.arrayContaining(wording("room_info.label.avatar_mode_hint").split("\n")));
        expect(await row.evaluate((node) => node.compareDocumentPosition(document.querySelector("[data-room-members]")!) & Node.DOCUMENT_POSITION_FOLLOWING)).toBeTruthy();
        expect(await switching.getAttribute("aria-checked")).toBe("false");
        expect(await standsOnTop(switching)).toBe(true);

        // The whole row stands inside the width the view gives it.
        const [box, view] = await Promise.all([row.boundingBox(), sheet.locator("[data-room-info-body]").boundingBox()]);

        expect(box!.x).toBeGreaterThanOrEqual(view!.x);
        expect(box!.x + box!.width).toBeLessThanOrEqual(view!.x + view!.width + 0.5);

        await press(switching, phone);
        await until(async () => await switching.getAttribute("aria-checked"), (checked) => checked === "true");
        expect(avatar.writes).toEqual([true]);

        // A refused write springs back and says the refusal under it.
        avatar.refusing = true;
        await press(switching, phone);
        await row.getByRole("alert").waitFor({ timeout: 10_000 });
        expect(await row.getByRole("alert").innerText()).toBe(wording("room.error.not_room_leader"));
        expect(await switching.getAttribute("aria-checked")).toBe("true");
        expect(avatar.writes).toEqual([true, false]);
      } finally {
        await close();
      }
    }, 90_000);

    test(`stands no avatar mode for a reader who does not govern the room, nor in a room on the record alone, ${width}px wide`, async () => {
      for (const avatar of [
        { governs: false, chatService: true, on: true, writes: [] },
        { governs: true, chatService: false, on: false, writes: [] }
      ]) {
        const { page, close } = await roomOpen(width, height, phone, { avatar });

        try {
          const sheet = await openRoomInfo(page, wording("room_info.label.members"));

          await sheet.locator("[data-room-members]").waitFor({ timeout: 10_000 });
          expect(await sheet.locator("[data-room-avatar-mode]").count()).toBe(0);
        } finally {
          await close();
        }
      }
    }, 90_000);

    test(`says under a supervisor's row why it cannot answer while the avatar mode is off, and says nothing once it is on, ${width}px wide`, async () => {
      const avatar: NonNullable<RoomSetUp["avatar"]> = { governs: true, chatService: true, on: false, writes: [] };
      const services: NonNullable<RoomSetUp["services"]> = {
        providers: { on: [PROVIDER_A, RECORD] },
        supervisors: ["agent-a"],
        labels: { "agent-a": "Agent A" },
        followsAvatar: true
      };
      const { page, close } = await roomOpen(width, height, phone, { services, avatar });

      try {
        const sheet = await openRoomInfo(page, wording("room_info.label.members"));
        const reason = sheet.locator('[data-room-members] [data-room-supervisor="agent-a"] [data-room-supervisor-voiceless]');
        const switching = sheet.locator("[data-room-avatar-mode]").getByRole("switch", { name: wording("room_info.label.avatar_mode") });

        // Off: the row says why, in the pack's sentence, to a reader who governs the room.
        await reason.waitFor({ timeout: 10_000 });
        expect(await reason.innerText()).toBe(wording("members.label.avatar_off"));
        expect(await standsOnTop(reason)).toBe(true);

        // On: the list is read again and the reason is gone.
        await press(switching, phone);
        await until(async () => await reason.count(), (count) => count === 0);
        expect(avatar.writes).toEqual([true]);

        // Off again: it returns.
        await press(switching, phone);
        await reason.waitFor({ timeout: 10_000 });
        expect(avatar.writes).toEqual([true, false]);
      } finally {
        await close();
      }
    }, 90_000);

    test(`says the reason to a reader who does not govern the room, and none where the avatar mode is on, ${width}px wide`, async () => {
      for (const on of [false, true]) {
        const avatar: NonNullable<RoomSetUp["avatar"]> = { governs: false, chatService: true, on, writes: [] };
        const services: NonNullable<RoomSetUp["services"]> = {
          providers: { on: [PROVIDER_A, RECORD] },
          supervisors: ["agent-a"],
          labels: { "agent-a": "Agent A" },
          followsAvatar: true
        };
        const { page, close } = await roomOpen(width, height, phone, { services, avatar });

        try {
          const sheet = await openRoomInfo(page, wording("room_info.label.members"));

          await sheet.locator('[data-room-members] [data-room-supervisor="agent-a"]').waitFor({ timeout: 10_000 });
          expect(await sheet.locator("[data-room-supervisor-voiceless]").count()).toBe(on ? 0 : 1);
          expect(await sheet.locator("[data-room-avatar-mode]").count()).toBe(0);
        } finally {
          await close();
        }
      }
    }, 90_000);

    test(`says on the add-dialog that the avatar mode is off while it is, and offers none to name, ${width}px wide`, async () => {
      const avatar: NonNullable<RoomSetUp["avatar"]> = { governs: true, chatService: true, on: false, writes: [] };
      const services: NonNullable<RoomSetUp["services"]> = {
        providers: { on: [PROVIDER_A, RECORD] },
        supervisors: ["agent-a"],
        labels: { "agent-a": "Agent A" },
        followsAvatar: true
      };
      const { page, close } = await roomOpen(width, height, phone, { services, avatar });

      try {
        const sheet = await openRoomInfo(page, wording("room_info.label.members"));

        await sheet.locator('[data-room-members] [data-room-supervisor="agent-a"]').waitFor({ timeout: 10_000 });
        await press(sheet.locator("[data-room-let-in]"), phone);

        const dialog = page.getByRole("dialog", { name: wording("members.title.let_in") });

        await dialog.waitFor({ timeout: 10_000 });
        expect(await dialog.locator("[data-let-in-owner-voice]").innerText()).toBe(wording("room.message.owner_voice_avatar_off", { service: PROVIDER_A.label }));
        await press(dialog.getByLabel(wording("members.label.choice"), { exact: true }).first(), phone);

        const options = page.getByRole("option");

        await options.first().waitFor({ timeout: 10_000 });
        expect(await options.evaluateAll((all) => all.every((one) => one.getAttribute("aria-disabled") === "true" || one.hasAttribute("data-disabled")))).toBe(true);
        expect(services.writes).toEqual([]);
      } finally {
        await close();
      }
    }, 90_000);

    test(`says on the add-dialog why a supervisor without its own bot in the room cannot answer, and offers none to name, ${width}px wide`, async () => {
      const services: NonNullable<RoomSetUp["services"]> = {
        providers: { on: [PROVIDER_A] },
        supervisors: ["agent-a"],
        labels: { "agent-a": "Agent A" },
        byAccount: [{ name: "agent-c", label: "Agent C", named: false, byAccount: true, on: true, voice: "own-account", voiceless: null }],
        ownerVoice: { why: "service-down", service: PROVIDER_A.label }
      };
      const { page, close } = await roomOpen(width, height, phone, { services });

      try {
        const sheet = await openRoomInfo(page, wording("room_info.label.members"));

        await sheet.locator('[data-room-members] [data-room-supervisor="agent-a"]').waitFor({ timeout: 10_000 });
        // The tab itself says nothing of the account each answers in.
        expect(await sheet.locator("[data-room-owner-voice], [data-room-supervisor-voice]").count()).toBe(0);

        // The candidates stand on the tab's add-dialog, every one of them disabled while the owner's account cannot
        // answer, with the reason under the field, and nothing is written.
        await press(sheet.locator("[data-room-let-in]"), phone);
        const dialog = page.getByRole("dialog", { name: wording("members.title.let_in") });

        await dialog.waitFor({ timeout: 10_000 });
        expect(await dialog.locator("[data-let-in-owner-voice]").innerText()).toBe(wording("room.message.owner_voice_down", { service: PROVIDER_A.label }));
        await press(dialog.getByLabel(wording("members.label.choice"), { exact: true }).first(), phone);

        const options = page.getByRole("option");

        await options.first().waitFor({ timeout: 10_000 });
        expect(await options.evaluateAll((all) => all.every((one) => one.getAttribute("aria-disabled") === "true" || one.hasAttribute("data-disabled")))).toBe(true);
        await page.keyboard.press("Escape");
        await press(dialog.getByRole("button", { name: wording("common.action.cancel"), exact: true }), phone);
        await dialog.waitFor({ state: "hidden", timeout: 10_000 });
        expect(services.writes).toEqual([]);
      } finally {
        await close();
      }
    }, 90_000);

    // What opens over the view stands over it, and back or Esc closes it alone (docs/web.md, 「Floating things」).
    test(`stands a picture and a video opened from the media tab over the view, back and Esc closing them alone, ${width}px wide`, async () => {
      const { page, close } = await roomOpen(width, height, phone, { media: WITH_VIDEO });

      try {
        const sheet = await openRoomInfo(page, wording("room_info.label.media"));
        const picture = sheet.locator("[data-room-holding=media] [data-held=picture] button");
        const viewer = page.getByRole("dialog").filter({ has: page.locator("[data-image-stage]") });

        await picture.waitFor({ timeout: 10_000 });

        for (const leave of ["back", "Escape"] as const) {
          await picture.click();
          await viewer.waitFor({ timeout: 10_000 });
          expect({ leave, top: await standsOnTop(viewer) }).toEqual({ leave, top: true });

          if (leave === "back") await page.goBack();
          else await page.keyboard.press("Escape");
          await viewer.waitFor({ state: "detached", timeout: 10_000 });
          expect({ leave, sheet: await standsOnTop(sheet), focus: await holdsFocus(picture) }).toEqual({ leave, sheet: true, focus: true });
        }

        const player = page.getByRole("dialog", { name: "clip.mp4" });
        const address = page.url();

        await sheet.locator("[data-room-holding=media] [data-held=video] [data-video-still]").click();
        await player.waitFor({ timeout: 10_000 });
        expect(await standsOnTop(player)).toBe(true);
        await page.goBack();
        await player.waitFor({ state: "detached", timeout: 10_000 });
        expect(await standsOnTop(sheet)).toBe(true);

        // What opened and closed left the history as it was: the next back closes the view, and the room stays.
        await page.goBack();
        await roomInfo(page).waitFor({ state: "detached", timeout: 10_000 });
        expect(page.url()).toBe(address);
      } finally {
        await close();
      }
    }, 90_000);

    test(`stands the room's picture and its setting over the view, after a return to the room and across the narrow width, ${width}px wide`, async () => {
      const { page, close } = await roomOpen(width, height, phone, { pictured: true });

      try {
        // Back in the room from another screen, the room's screen is set up again after the console's own.
        await page.locator("[data-room-name]").waitFor({ timeout: 10_000 });
        await goInApp(page, "/");
        await page.locator("[data-room-name]").waitFor({ state: "detached", timeout: 10_000 });
        await goInApp(page, `/rooms/${RECORD_CHAT}`);
        await page.locator("[data-message-id]").last().waitFor({ timeout: 30_000 });

        const sheet = await openRoomInfo(page);
        const face = page.getByRole("dialog").filter({ has: page.locator("[data-image-stage]") });

        await sheet.locator("[data-room-info-picture]").click();
        await face.waitFor({ timeout: 10_000 });
        expect(await standsOnTop(face)).toBe(true);
        await page.goBack();
        await face.waitFor({ state: "detached", timeout: 10_000 });
        expect(await standsOnTop(sheet)).toBe(true);

        // Across the narrow width the view is set up again, as the other of a side sheet and a drawer.
        await page.setViewportSize(width < 600 ? { width: 1280, height: 900 } : { width: 360, height: 780 });
        await sheet.locator("[data-room-info-set-picture]").click();

        const setting = page.getByRole("dialog").filter({ has: page.locator("[data-picture-setting='room']") });

        await setting.waitFor({ timeout: 10_000 });
        expect(await standsOnTop(setting)).toBe(true);
        await page.keyboard.press("Escape");
        await setting.waitFor({ state: "detached", timeout: 10_000 });
        expect(await standsOnTop(sheet)).toBe(true);
        expect(await holdsFocus(page.locator("[data-room-info-set-picture]"))).toBe(true);
      } finally {
        await close();
      }
    }, 90_000);

    test(`stands the search its shortcut opens over the view, opened before and after a return to the room, ${width}px wide`, async () => {
      const { page, close } = await roomOpen(width, height, phone);

      try {
        const search = page.getByRole("dialog", { name: wording("screens.label.search") });

        // The search draws its dialog once it is first opened, and keeps it set up from then on.
        await page.locator("[data-room-name]").waitFor({ timeout: 10_000 });
        await page.keyboard.press("ControlOrMeta+k");
        await search.waitFor({ timeout: 10_000 });
        await page.keyboard.press("Escape");
        await search.waitFor({ state: "detached", timeout: 10_000 });
        await goInApp(page, "/");
        await page.locator("[data-room-name]").waitFor({ state: "detached", timeout: 10_000 });
        await goInApp(page, `/rooms/${RECORD_CHAT}`);
        await page.locator("[data-message-id]").last().waitFor({ timeout: 30_000 });

        const sheet = await openRoomInfo(page);

        // The focus goes back to what held it before the shortcut.
        await page.evaluate(() => document.activeElement?.setAttribute("data-held-focus", ""));
        await page.keyboard.press("ControlOrMeta+k");
        await search.waitFor({ timeout: 10_000 });
        expect(await standsOnTop(search)).toBe(true);
        await page.goBack();
        await search.waitFor({ state: "detached", timeout: 10_000 });
        expect(await standsOnTop(sheet)).toBe(true);
        expect(await holdsFocus(page.locator("[data-held-focus]"))).toBe(true);
      } finally {
        await close();
      }
    }, 90_000);
  }
});
