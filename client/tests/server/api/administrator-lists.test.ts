import { afterAll, describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";
import { scratchWebDatabase } from "../../support/web-database";
import { forgetLinkedRooms } from "../../../apps/web/server/utils/room-reach";

import type { ListedRoom } from "../../../apps/web/shared/types";

// Room reach reads the rooms an account left from the console's own tables (docs/web.md, 「Access」).
await scratchWebDatabase();

// The reach this file kept is let go with it, so a later file reads its own.
afterAll(() => forgetLinkedRooms());

// The administrator reads his own rooms and no other (docs/web.md, 「Access」): his room list holds his own rooms and
// never a room added or allowed by the owner that no account leads, which is nobody's, another account's private room,
// a room only another account reads, a room an account leads however it was added in, or a sealed one, each of which
// answers him by its address as if it did not stand. A member's list is the rooms they read, as before. A room message rings only the devices of an account whose list
// holds the room.

const ADMIN = 1;
const MEMBER = 2;

// The administrator's own console room; a room added and one the owner allowed, led by no account and nobody's; the
// member's private room with their BMO and a room they opened; a sealed room added; a group room added that the member's BMO leads, and one added whose leaders the receiver cannot answer.
const OWN = -11;
const ADDED_ROOM = -12;
const ALLOWED = -13;
const MEMBER_PRIVATE = -21;
const MEMBER_ROOM = -22;
const SEALED = -23;
const LED = -24;
const LEADERS_UNREAD = -25;

const ROOMS = [
  { id: OWN, added: false, listened: false, supervisors: ["agent-a"], privateOf: null, sealed: false },
  { id: ADDED_ROOM, added: true, listened: false, supervisors: [], privateOf: null, sealed: false },
  { id: ALLOWED, added: false, listened: true, supervisors: [], privateOf: null, sealed: false },
  { id: MEMBER_PRIVATE, added: true, listened: false, supervisors: ["u2"], privateOf: MEMBER, sealed: false },
  { id: MEMBER_ROOM, added: false, listened: false, supervisors: ["u2"], privateOf: null, sealed: false },
  { id: SEALED, added: true, listened: false, supervisors: [], privateOf: null, sealed: true },
  { id: LED, added: true, listened: true, supervisors: ["u2"], privateOf: null, sealed: false },
  { id: LEADERS_UNREAD, added: true, listened: false, supervisors: [], privateOf: null, sealed: false }
].map((room) => ({ ...room, title: `room ${room.id}`, ownerRoom: false, pinned: false, senders: [], messageCount: 1, lastMessageAt: 1_700_000_000_000 }));

const MEMBERSHIPS: Record<number, number[]> = { [ADMIN]: [OWN], [MEMBER]: [MEMBER_PRIVATE, MEMBER_ROOM] };
// The accounts that lead each room, owning a supervisor it names; a room left out is led by none.
const LEADERS: Record<number, number[]> = { [OWN]: [ADMIN], [MEMBER_PRIVATE]: [MEMBER], [MEMBER_ROOM]: [MEMBER], [LED]: [MEMBER] };

standIn("WEB_SERVER", (one) => {
  const user = Number(/^\/users\/(\d+)$/.exec(one.path.split("?")[0] ?? "")?.[1]);

  if (Number.isSafeInteger(user)) return answer({ user: String(user), name: `account-${user}`, administrator: user === ADMIN, senders: [] });
  if (one.path.startsWith("/users")) {
    return answer({ users: [ADMIN, MEMBER].map((id) => ({ user: String(id), name: `account-${id}`, fullName: "", administrator: id === ADMIN })) });
  }

  return answer({ code: "failed", error: "Not served here." }, 500);
});

standIn("RECEIVER", (one) => {
  const path = one.path.split("?")[0] ?? "";
  const account = Number(/^\/accounts\/(\d+)\/rooms$/.exec(path)?.[1]);
  const led = Number(/^\/rooms\/(-?\d+)\/leaders$/.exec(path)?.[1]);

  const read = ROOMS.find((room) => path === `/rooms/${room.id}`);

  if (path === "/rooms") return answer({ items: ROOMS, more: false });
  if (read !== undefined) return answer(read);
  if (Number.isSafeInteger(account)) return answer({ rooms: MEMBERSHIPS[account] ?? [] });
  if (Number.isSafeInteger(led) && led !== LEADERS_UNREAD) return answer({ leaders: LEADERS[led] ?? [] });

  return answer({ code: "failed", error: "Not served here." }, 500);
});

const globals: Record<string, unknown> = globalThis;
let session: Record<string, unknown> = {};

const signedIn = await import("../../../apps/web/server/utils/accounts");
const reach = await import("../../../apps/web/server/utils/room-reach");
const consoleRooms = await import("../../../apps/web/server/utils/console-rooms");
const roomPrivacy = await import("../../../apps/web/server/utils/room-privacy");
const { RoomHearers, listedRoomsOf } = await import("../../../apps/web/server/utils/room-hearers");

globalsRestoredAfter(["requireUserSession", "getUserSession", "signedInUser", "unreadCounts", "ownSenders", "changeJudge", ...Object.keys(reach), ...Object.keys(consoleRooms), ...Object.keys(roomPrivacy)]);

// The room list route reads its reach and the rooms' privacies as the server's own imports.
Object.assign(globals, reach, consoleRooms, roomPrivacy);
globals.requireUserSession = async () => session;
globals.getUserSession = async () => session;
globals.signedInUser = signedIn.signedInUser;
// The counts and whether a room may be changed are their own modules' to test; here every room counts none.
globals.unreadCounts = async () => new Map();
globals.ownSenders = async () => [];
globals.changeJudge = () => async () => true;

const AS_ADMIN = { user: { name: `account-${ADMIN}`, id: ADMIN }, sid: "bmo.sid=admin", administrator: true };
const AS_MEMBER = { user: { name: `account-${MEMBER}`, id: MEMBER }, sid: "bmo.sid=member", administrator: false };

const rooms = await routeOf<ListedRoom[]>(import("../../../apps/web/server/api/rooms.get"));
const listed = async (): Promise<number[]> => {
  const said = await asked(rooms, {});

  if (said.answer === null) throw new Error(`${said.status} ${said.message}`);

  return said.answer.map((room) => room.chatId);
};

describe("the administrator's room list", () => {
  test("holds his own rooms alone, no room nobody leads, no room of another account's nor a sealed one", async () => {
    session = AS_ADMIN;

    expect(await listed()).toEqual([OWN]);
  });

  test("is all he reads: every room left out of it answers him by its address as if it did not stand", async () => {
    session = AS_ADMIN;

    for (const room of [ADDED_ROOM, ALLOWED, MEMBER_PRIVATE, MEMBER_ROOM, SEALED, LED, LEADERS_UNREAD]) {
      const status = await reach.requireReadableRoom({ context: {} } as never, room).then(() => 200, (error: { statusCode: number }) => error.statusCode);

      expect({ room, status }).toEqual({ room, status: 404 });
    }
  });

  test("is a member's own rooms alone, as before", async () => {
    session = AS_MEMBER;

    expect(await listed()).toEqual([MEMBER_PRIVATE, MEMBER_ROOM]);
  });
});

describe("a room message rings", () => {
  const hearers = new RoomHearers({
    users: async () => [ADMIN, MEMBER].map((id) => ({ user: String(id), name: `account-${id}` })),
    administers: async (user) => user === ADMIN,
    listed: listedRoomsOf,
    now: () => 0,
    holdMs: 60_000
  });

  test("the devices of the accounts whose room list holds the room alone", async () => {
    const heard = async (room: number) => [await hearers.hears(`account-${ADMIN}`, room), await hearers.hears(`account-${MEMBER}`, room)];

    expect(await heard(OWN)).toEqual([true, false]);
    expect(await heard(ADDED_ROOM)).toEqual([false, false]);
    expect(await heard(MEMBER_PRIVATE)).toEqual([false, true]);
    expect(await heard(MEMBER_ROOM)).toEqual([false, true]);
  });

  test("no device of a login the account service does not name, which holds no room", async () => {
    expect(await hearers.hears("console-login", ADDED_ROOM)).toBe(false);
    expect(await hearers.hears("console-login", MEMBER_ROOM)).toBe(false);
  });
});
