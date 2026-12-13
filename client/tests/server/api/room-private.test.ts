import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { rawNumber } from "../../support/raw-number";
import { answer, standIn } from "../../support/units";
import { scratchWebDatabase } from "../../support/web-database";

import type { Asked } from "../../support/units";
import type { RouteEvent } from "../../support/nitro";

// Room reach reads the rooms an account left from the console's own tables (docs/web.md, 「Access」).
await scratchWebDatabase();

// A private room in the console (docs/web.md, 「Access」): whose private room a room is, is the receiver's to say, its
// `privateOf` and `sealed` of the room. A sealed private room, whose account is not known yet, is read and changed by
// nobody. Another account's private room answers the administrator as if it did not stand, as it
// answers anyone, before anything is asked, and every change the console makes for a person names the account it is
// made as, so the receiver refuses the same where the console did not. The account whose private room it is changes
// it as any member changes a room. A group room every other member has left is no one's private room.

const OWNER = 9;
const ADMINISTRATOR = 1;
// Account 9's private room with its own BMO; the administrator's own private chat; a group room 9 opened that every
// other member has left, the administrator let into it; a room the console takes for no one's that the receiver
// refuses as private all the same; and a group room the owner allowed, the administrator a member of it.
const PRIVATE = -21;
const OWN_CHAT = -1;
const LEFT = -24;
const REFUSED = -23;
const GROUP = -7;
// A private chat whose sender is linked to no account yet: sealed.
const SEALED = -2;
const HIGH = "3973025898369060353";

const PRIVATE_OF: Record<number, number> = { [PRIVATE]: OWNER, [OWN_CHAT]: ADMINISTRATOR };
const privacy = (room: number) => ({ privateOf: PRIVATE_OF[room] ?? null, sealed: room === SEALED });
const marks = (room: number) => ({ added: false, listened: room === GROUP });
// The administrator's console memberships, his own private chat among them.
const ADMINISTRATORS_ROOMS = [OWN_CHAT, LEFT, GROUP];

// The account a write names, in its body, its form or its query, as the receiver reads it.
function named(one: Asked): number | null {
  const query = new URL(`http://unit${one.path}`).searchParams.get("account");
  const formed = /name="account"\r\n\r\n(\d+)\r\n/.exec(one.raw ?? "")?.[1];
  const said = one.body?.account ?? query ?? formed;

  return said === undefined || said === null ? null : Number(said);
}

// The account a change of a room's members is made by, in its body or its query.
function by(one: Asked): number | null {
  const said = one.body?.by ?? new URL(`http://unit${one.path}`).searchParams.get("by");

  return said === undefined || said === null ? null : Number(said);
}

const receiver = standIn(
  "RECEIVER",
  (one) => {
    const path = one.path.split("?")[0] ?? "";
    const room = Number(/^\/(?:rooms|pinned-rooms|avatars\/room)\/(-?\d+)/.exec(path)?.[1] ?? one.body?.room);

    if (one.method === "GET" && /^\/rooms\/-?\d+$/.test(path)) return answer({ id: room, title: null, ...privacy(room) });
    if (one.method === "GET" && /^\/accounts\/\d+\/rooms$/.test(path)) return answer({ rooms: path === `/accounts/${ADMINISTRATOR}/rooms` ? ADMINISTRATORS_ROOMS : [] });
    // The administrator leads his own private chat, his BMO answering it; no account leads any other room here.
    if (one.method === "GET" && /^\/rooms\/-?\d+\/leaders$/.test(path)) return answer({ leaders: room === OWN_CHAT ? [ADMINISTRATOR] : [] });
    if (one.method === "GET" && path === "/rooms") {
      return answer({ items: [PRIVATE, OWN_CHAT, LEFT, GROUP, SEALED].map((id) => ({ id, title: null, senders: [], supervisors: [], ...marks(id), ...privacy(id) })), more: false });
    }
    if (one.method === "GET" && path === "/providers") return answer({ items: [{ key: "record", label: "Record" }], more: false });
    if (one.method === "GET" && path.endsWith("/providers")) return answer({ providers: ["record"], chosen: true });
    if (one.method === "GET") return answer({ code: "failed", error: "Not served here." }, 500);

    // The receiver's own refusal: a write naming any account but the room's own in a private room — a forward's
    // source and the room it goes into both — and any change of a private room's members; and the room it holds as
    // private where the console does not. The administrator's removal of a room, which the receiver takes in every
    // room, stands before it.
    const removal = one.method === "DELETE" && /^\/rooms\/-?\d+$/.test(path);

    if (removal && named(one) === ADMINISTRATOR) return answer({ goes: [], stays: [], taken: [], cleared: [], pictures: [], folders: [], warned: [] });

    const touched = path.endsWith("/forwards") ? [room, Number(one.body?.to)] : [room];
    const members = /\/accounts\/\d+$/.test(path);
    const refusedIn = touched.find((into) => into === REFUSED || into === SEALED || (PRIVATE_OF[into] !== undefined && (members || named(one) !== PRIVATE_OF[into])));

    if (refusedIn !== undefined) {
      return answer({ code: "private-room", error: "Another account's private room.", room: refusedIn, account: named(one) ?? 0 }, 403);
    }

    const into = touched.at(-1)!;

    if (members) return one.method === "PUT" ? answer({ account: "10", addedBy: one.body?.by, addedAt: 1 }) : new Response(null, { status: 204 });
    if (path.endsWith("/words")) return answer({ id: rawNumber(HIGH) }, 201);
    if (path.endsWith("/word-files")) return answer({ sent: [{ name: "note.txt", id: rawNumber(HIGH) }], checking: [], failed: [] });
    if (path.endsWith("/forwards")) return answer({ room: into, id: rawNumber(HIGH) }, 201);
    if (path.endsWith("/reading")) return answer({ state: "making", briefingId: null }, 202);
    if (path.startsWith("/pinned-rooms")) return answer({ roomIds: [room] });
    if (path.startsWith("/avatars/")) return answer({ items: [{ kind: "room", id: room, takenAt: 1 }] });
    if (path.endsWith("/providers")) return answer({ providers: one.body?.providers, chosen: true });
    if (path.endsWith("/registration")) return answer({ mode: one.body?.mode, providers: ["record"], chosen: true, answerers: [], readOnly: false, readOnlyBy: [] });
    if (one.method === "DELETE" && /^\/rooms\/-?\d+$/.test(path)) return answer({ goes: [], stays: [], taken: [], cleared: [], pictures: [], folders: [], warned: [] });

    return answer({ id: rawNumber(HIGH), kind: "text" });
  }
);

standIn("AGENCY", () => answer({ items: [] }));

const accounts = standIn("WEB_SERVER", (one) => {
  const user = one.path.match(/^\/users\/(\d+)$/)?.[1];

  if (user !== undefined) return answer({ user, name: `account-${user}`, administrator: user === String(ADMINISTRATOR), senders: [] });
  // The relation check: `admin` on `platform:root` is held by the administrator alone.
  if (one.path === "/relations/check") {
    return answer({ allowed: one.body?.relation === "admin" && one.body?.object === "platform:root" && one.body?.subject === `user:${ADMINISTRATOR}` });
  }

  if (one.path === "/checks/entry") return answer({ allowed: true, grant: "bmo_room:0#entry", user: one.body?.user });

  return answer({ code: "failed", error: "Not served here." }, 500);
});

const globals: Record<string, unknown> = globalThis;
let session: Record<string, unknown> = {};

globalsRestoredAfter(["requireUserSession", "signedInUser"]);
globals.requireUserSession = async () => session;
globals.signedInUser = (await import("../../../apps/web/server/utils/accounts")).signedInUser;

const { changeJudge } = await import("../../../apps/web/server/utils/room-reach");
const { roomPrivacies } = await import("../../../apps/web/server/utils/room-privacy");

const AS_ADMINISTRATOR = { user: { name: "boss", id: ADMINISTRATOR }, sid: "bmo.sid=boss", administrator: true };
const AS_OWNER = { user: { name: `account-${OWNER}`, id: OWNER }, sid: "bmo.sid=owner", administrator: false };

const file = { name: "file", filename: "note.txt", type: "text/plain", data: new TextEncoder().encode("words") };

// Every change of a room the console makes for a person, each with the request that makes it in a room.
interface WriteAct {
  name: string;
  handler: (event: RouteEvent) => Promise<unknown>;
  event: (room: number) => RouteEvent;
  // Where the change goes: the receiver, or the account service, which keeps the call grant.
  unit: "receiver" | "accounts";
}

const message = (room: number, extra: Omit<RouteEvent, "params"> = {}): RouteEvent => ({ params: { chatId: String(room), messageId: "21" }, ...extra });
const person = (room: number, extra: Omit<RouteEvent, "params"> = {}): RouteEvent => ({ params: { chatId: String(room), user: "10" }, ...extra });

const PERSON_ACTS: WriteAct[] = [
  { name: "say", handler: await routeOf<unknown>(import("../../../apps/web/server/api/rooms/[chatId]/say.post")), event: (room) => ({ params: { chatId: String(room) }, body: { text: "hello" } }), unit: "receiver" },
  { name: "attach", handler: await routeOf<unknown>(import("../../../apps/web/server/api/rooms/[chatId]/attach.post")), event: (room) => ({ params: { chatId: String(room) }, parts: [file] }), unit: "receiver" },
  { name: "voice", handler: await routeOf<unknown>(import("../../../apps/web/server/api/rooms/[chatId]/voice.post")), event: (room) => ({ params: { chatId: String(room) }, parts: [file] }), unit: "receiver" },
  { name: "sticker", handler: await routeOf<unknown>(import("../../../apps/web/server/api/rooms/[chatId]/stickers.post")), event: (room) => ({ params: { chatId: String(room) }, body: { emoji: "x" } }), unit: "receiver" },
  { name: "react", handler: await routeOf<unknown>(import("../../../apps/web/server/api/rooms/[chatId]/messages/[messageId]/reaction.put")), event: (room) => message(room, { body: { emoji: "x" } }), unit: "receiver" },
  { name: "unreact", handler: await routeOf<unknown>(import("../../../apps/web/server/api/rooms/[chatId]/messages/[messageId]/reaction.delete")), event: (room) => message(room), unit: "receiver" },
  { name: "edit", handler: await routeOf<unknown>(import("../../../apps/web/server/api/rooms/[chatId]/messages/[messageId]/edit.patch")), event: (room) => message(room, { body: { text: "changed" } }), unit: "receiver" },
  { name: "pin a message", handler: await routeOf<unknown>(import("../../../apps/web/server/api/rooms/[chatId]/messages/[messageId]/pin.put")), event: (room) => message(room, { body: { on: true } }), unit: "receiver" },
  { name: "delete", handler: await routeOf<unknown>(import("../../../apps/web/server/api/rooms/[chatId]/messages/[messageId]/remove.delete")), event: (room) => message(room), unit: "receiver" },
  { name: "read aloud", handler: await routeOf<unknown>(import("../../../apps/web/server/api/rooms/[chatId]/messages/[messageId]/reading.post")), event: (room) => message(room), unit: "receiver" },
  { name: "let in", handler: await routeOf<unknown>(import("../../../apps/web/server/api/rooms/[chatId]/accounts/[user].put")), event: (room) => person(room), unit: "receiver" },
  { name: "take out", handler: await routeOf<unknown>(import("../../../apps/web/server/api/rooms/[chatId]/accounts/[user].delete")), event: (room) => person(room), unit: "receiver" }
];

const forward = await routeOf<unknown>(import("../../../apps/web/server/api/rooms/[chatId]/messages/[messageId]/forward.post"));
const picture = { name: "picture", filename: "face.png", type: "image/png", data: new Uint8Array([137, 80, 78, 71]) };
const roomOnly = (room: number, extra: Omit<RouteEvent, "params"> = {}): RouteEvent => ({ params: { chatId: String(room) }, ...extra });
const roomPicture = (room: number, extra: Omit<RouteEvent, "params"> = {}): RouteEvent => ({ params: { kind: "room", id: String(room) }, ...extra });

// The administrator's own acts on a room, which stand beside a person's.
const ADMINISTRATOR_ACTS: WriteAct[] = [
  { name: "forward into", handler: forward, event: (room) => message(GROUP, { body: { to: room } }), unit: "receiver" },
  { name: "forward out of", handler: forward, event: (room) => message(room, { body: { to: GROUP } }), unit: "receiver" },
  { name: "pin the room", handler: await routeOf<unknown>(import("../../../apps/web/server/api/rooms/[chatId]/pin.post")), event: (room) => roomOnly(room, { body: { pinned: true } }), unit: "receiver" },
  { name: "set its picture", handler: await routeOf<unknown>(import("../../../apps/web/server/api/avatars/[kind]/[id].put")), event: (room) => roomPicture(room, { parts: [picture] }), unit: "receiver" },
  { name: "drop its picture", handler: await routeOf<unknown>(import("../../../apps/web/server/api/avatars/[kind]/[id].delete")), event: (room) => roomPicture(room), unit: "receiver" }
];

// A room's removal, which the administrator makes in every room he reads (docs/web.md, the room menu's removal of its registration).
const REMOVE: WriteAct = { name: "remove it", handler: await routeOf<unknown>(import("../../../apps/web/server/api/rooms/[chatId]/remove.post")), event: (room) => roomOnly(room), unit: "receiver" };

// The changes asked of a unit; the account service's read of whose senders are linked goes by POST and changes nothing.
// What a call wrote; the reads that go by POST, the senders' links and the relation check, write nothing.
const writes = (stood: { asked: Asked[] }) => stood.asked.filter((one) => one.method !== "GET" && one.path !== "/senders/users" && one.path !== "/relations/check");

async function act(one: WriteAct, room: number, as: Record<string, unknown>, rooms?: number[]) {
  session = as;
  receiver.asked.length = 0;
  accounts.asked.length = 0;

  const event = one.event(room);

  return await asked(one.handler, { ...event, context: rooms === undefined ? {} : { readableRooms: new Set(rooms) } });
}

describe("in another account's private room, the administrator", () => {
  for (const one of [...PERSON_ACTS, ...ADMINISTRATOR_ACTS]) {
    test(`is answered as if it did not stand to ${one.name}, and nothing reaches a unit`, async () => {
      expect((await act(one, PRIVATE, AS_ADMINISTRATOR)).status).toBe(404);
      expect(writes(receiver)).toEqual([]);
      expect(writes(accounts)).toEqual([]);
    });
  }
});

describe("in their own private room, the account whose room it is", () => {
  for (const one of PERSON_ACTS) {
    test(`may ${one.name}, the change named as their account`, async () => {
      const done = await act(one, PRIVATE, AS_OWNER, [PRIVATE]);

      if (one.unit === "accounts") {
        expect(done.status).toBe(200);
        expect(writes(accounts)).toHaveLength(1);

        return;
      }

      // The receiver takes no change of a private room's members from anyone; the console leaves that refusal to it.
      expect(done.status).toBe(/\/accounts\//.test(writes(receiver)[0]?.path ?? "") ? 403 : 200);
      expect(writes(receiver).map((asking) => named(asking) ?? by(asking))).toEqual([OWNER]);
    });
  }

  for (const one of ADMINISTRATOR_ACTS) {
    test(`may ${one.name} where it is the administrator's own private chat`, async () => {
      expect((await act(one, OWN_CHAT, AS_ADMINISTRATOR)).status).toBe(200);
      expect(writes(receiver).map(named)).toEqual([ADMINISTRATOR]);
    });
  }
});

describe("removing a room, the administrator", () => {
  test("removes his own private chat, the removal named as his account", async () => {
    expect((await act(REMOVE, OWN_CHAT, AS_ADMINISTRATOR)).status).toBe(200);
    expect(writes(receiver).map(named)).toEqual([ADMINISTRATOR]);
  });

  test("is refused a room he reads that no account and no unit leads, which nobody governs, before the receiver is asked", async () => {
    expect((await act(REMOVE, GROUP, AS_ADMINISTRATOR)).status).toBe(403);
    expect((await asked(await routeOf<unknown>(import("../../../apps/web/server/api/rooms/[chatId]/remove.get")), roomOnly(GROUP))).message).toBe(wording("room.error.not_room_leader"));
    expect(receiver.asked.filter((one) => one.path.startsWith(`/rooms/${GROUP}?`))).toEqual([]);
  });

  for (const [what, room] of [["another account's private room", PRIVATE], ["a sealed room", SEALED]] as const) {
    test(`is answered as if it did not stand, previewing or removing ${what}, and nothing is asked of the receiver for it`, async () => {
      expect((await act(REMOVE, room, AS_ADMINISTRATOR)).status).toBe(404);
      expect((await asked(await routeOf<unknown>(import("../../../apps/web/server/api/rooms/[chatId]/remove.get")), roomOnly(room))).status).toBe(404);
      expect(receiver.asked.filter((one) => one.path.startsWith(`/rooms/${room}?`))).toEqual([]);
    });
  }
});

describe("the private rooms the room list names", () => {
  test("are each room's privateOf and sealed as the receiver says it, a group room every other member has left among none", async () => {
    expect(await roomPrivacies()).toEqual(
      new Map([
        [PRIVATE, { privateOf: OWNER, sealed: false }],
        [OWN_CHAT, { privateOf: ADMINISTRATOR, sealed: false }],
        [SEALED, { privateOf: null, sealed: true }]
      ])
    );
  });
});

describe("a sealed private room", () => {
  for (const one of [...PERSON_ACTS, ...ADMINISTRATOR_ACTS]) {
    test(`is no room of the administrator's: he is answered as if it did not stand to ${one.name}, and nothing reaches a unit`, async () => {
      expect((await act(one, SEALED, AS_ADMINISTRATOR)).status).toBe(404);
      expect(writes(receiver)).toEqual([]);
      expect(writes(accounts)).toEqual([]);
    });
  }

  test("is changed by no account, the administrator and a console login before the model among them", async () => {
    const sealed = { privateOf: null, sealed: true };

    for (const signed of [
      { name: "boss", id: ADMINISTRATOR, administrator: true },
      { name: "boss", id: null, administrator: true },
      { name: "member", id: OWNER, administrator: false }
    ]) {
      expect(await changeJudge(signed)(SEALED, sealed)).toBe(false);
    }
  });
});

describe("a group room every other member has left", () => {
  for (const one of [...PERSON_ACTS, ...ADMINISTRATOR_ACTS]) {
    test(`is no one's private room: the administrator let into it may ${one.name}`, async () => {
      expect((await act(one, LEFT, AS_ADMINISTRATOR)).status).toBe(200);
    });
  }
});

describe("a change the receiver refuses in a room it holds as private", () => {
  for (const one of PERSON_ACTS.filter((each) => ["say", "sticker", "react", "edit", "delete", "read aloud"].includes(each.name))) {
    test(`is said by the pack's sentence for it: ${one.name}`, async () => {
      expect(await act(one, REFUSED, AS_OWNER, [REFUSED])).toMatchObject({ status: 403, message: wording("room.error.private_room") });
    });
  }

  test("is said by the pack's sentence for each file of an attachment", async () => {
    const done = await act(PERSON_ACTS.find((each) => each.name === "attach")!, REFUSED, AS_OWNER, [REFUSED]);

    expect(done.answer).toMatchObject({ sent: [], failed: [{ name: "note.txt", reason: `note.txt: ${wording("room.error.private_room")}` }] });
  });
});

describe("the account a change is made as", () => {
  test("changes its own private room as any account does, and another's or one with no account at all never", async () => {
    const own = { privateOf: ADMINISTRATOR, sealed: false };

    expect(await changeJudge({ name: "boss", id: ADMINISTRATOR, administrator: true })(-50, own)).toBe(true);
    expect(await changeJudge({ name: "member", id: OWNER, administrator: false })(-50, own)).toBe(false);
    expect(await changeJudge({ name: "boss", id: null, administrator: true })(-50, own)).toBe(false);
  });
});

describe("a room's picture", () => {
  test("is served to whoever reads the room, and to nobody else, nothing asked of the room they do not read", async () => {
    session = AS_OWNER;
    receiver.asked.length = 0;

    const picture = await routeOf<unknown>(import("../../../apps/web/server/api/avatars/[kind]/[id].get"));
    const room = (chat: number) => ({ params: { kind: "room", id: String(chat) }, context: { readableRooms: new Set([PRIVATE]) } });

    expect((await asked(picture, room(GROUP))).status).toBe(404);
    expect(receiver.asked.some((one) => one.path.includes(String(GROUP)))).toBe(false);

    await asked(picture, room(PRIVATE));
    expect(receiver.asked.some((one) => one.path === `/rooms/${PRIVATE}/avatar`)).toBe(true);
  });
});
