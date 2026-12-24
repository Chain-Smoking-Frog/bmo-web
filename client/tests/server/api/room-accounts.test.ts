import { afterAll, describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../../support/globals";
import { wording } from "../../../apps/web/shared/wording";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";
import { scratchWebDatabase } from "../../support/web-database";

import type { RoomAdded, RoomOverlay, SentMessage } from "../../../apps/web/shared/types";

// An account with no chat service's identity in the console (docs/web.md, the room screen's section on opening a room
// and letting people in): it speaks in its own BMO's private room, opens a group room naming its own BMO, lets a
// person of its own company in, the membership their call right, never one of another company, and takes them out
// again. The account service says who may let whom in and is asked nothing more; the receiver keeps the members.

const INVITED = 3;
const COLLEAGUE = 4;
const OUTSIDER = 6;
const PRIVATE = -50;
const GROUP = -51;
// A room a chat service carries, which the receiver answers on that service's road beside its own record.
const CHAT = -52;
// A room the invited account reads only through what it said there, holding no membership of it.
const SPOKEN = -53;
// The invited account's identity on the record road, which said something in that room.
const INVITED_SENDER = 91;

// Whether the messenger carrying the chat room fails a take-out.
let messengerDown = false;

// The receiver's members by account, as the stand-in keeps them.
const members = new Map<number, Set<string>>([[GROUP, new Set([String(INVITED)])]]);

// A room as the receiver says it: the private room is the invited account's, and its identity has spoken in one.
const roomView = (id: number) => ({ id, title: null, privateOf: id === PRIVATE ? INVITED : null, senders: id === SPOKEN ? [INVITED_SENDER] : [] });

const receiver = standIn("RECEIVER", (one) => {
  const path = one.path.split("?")[0] ?? "";
  const account = path.match(/^\/rooms\/(-?\d+)\/accounts\/(\d+)$/);

  // The receiver reads the opener and the one letting in as numbers, and refuses anything else.
  if (path === "/rooms" && one.method === "POST") {
    return typeof one.body?.openedBy === "number" ? answer({ id: GROUP, title: one.body.title ?? null }, 201) : answer({ code: "bad-request", error: "openedBy is a number." }, 400);
  }
  // Several let in at once, the receiver answering the keys it let in.
  if (/^\/rooms\/-?\d+\/accounts$/.test(path) && one.method === "POST") {
    const room = Number(path.split("/")[2]);
    const asked: number[] = Array.isArray(one.body?.accounts) ? one.body.accounts : [];

    for (const key of asked) members.get(room)?.add(String(key));

    return answer({ letIn: asked });
  }
  if (account !== null && one.method === "PUT" && typeof one.body?.by !== "number") return answer({ code: "bad-request", error: "by is a number." }, 400);
  // The room list says whose private room each room is; the invited account's BMO answers both rooms.
  if (path === "/rooms") return answer({ items: [GROUP, CHAT, PRIVATE, SPOKEN].map(roomView), more: false });
  // Which chat roads carry a room: the console's own room stands on the record alone, the other on a messenger's
  // beside it. (The receiver's `docs/api.md`, 「Rooms」.)
  if (/^\/rooms\/(-?\d+)\/providers$/.test(path)) {
    const room = Number(/^-?\d+$/.exec(path.split("/")[2] ?? "")?.[0]);

    return answer({ providers: room === CHAT ? ["record", "telegram"] : ["record"], chosen: false, fileLimit: null });
  }
  if (path === `/supervisors/u${INVITED}/rooms`) return answer({ items: [GROUP, PRIVATE].map((id) => ({ id, title: null, named: true, alone: true })), more: false });
  if (account !== null && one.method === "PUT") {
    members.get(Number(account[1]))?.add(account[2]!);
    return answer({ account: account[2], addedBy: one.body?.by, addedAt: 1 });
  }
  // The messenger behind a room failing, while a test says it does: the membership stands where it stood.
  if (account !== null && one.method === "DELETE" && Number(account[1]) === CHAT && messengerDown) return answer({ code: "upstream-failed", error: "The messenger did not answer." }, 502);
  // A room the account reaches by the messages it left there holds no membership of it to take out.
  if (account !== null && one.method === "DELETE" && Number(account[1]) === SPOKEN) return answer({ code: "not-found", error: "No such member." }, 404);
  if (account !== null && one.method === "DELETE") {
    members.get(Number(account[1]))?.delete(account[2]!);
    return new Response(null, { status: 204 });
  }
  // The account's memberships, its own BMO's private room and the messenger's room among them.
  if (path === `/accounts/${INVITED}/rooms`) return answer({ rooms: [GROUP, CHAT, PRIVATE] });
  if (/^\/rooms\/-?\d+$/.test(path)) return answer(roomView(Number(path.split("/")[2])));
  if (/^\/rooms\/-?\d+\/accounts$/.test(path)) {
    const room = Number(path.split("/")[2]);

    return answer({ accounts: [...(members.get(room) ?? [])].map((key) => ({ account: key })) });
  }
  if (/^\/rooms\/-?\d+\/words$/.test(path)) return answer({ id: 31 }, 201);

  return answer({ code: "failed", error: "Not served here." }, 500);
});

// The invited account owns the BMO `u3`; the account `5` owns none.
const agency = standIn("AGENCY", () => answer({ items: [{ name: `u${INVITED}`, label: "invited's BMO", ownerAccount: INVITED }] }));

// The account the account service says is the platform administrator, none but where a test names one.
let administrator: string | null = null;

// The colleague stands in the invited account's company, the outsider in another.
const accounts = standIn("WEB_SERVER", (one) => {
  const user = one.path.match(/^\/users\/(\d+)$/)?.[1];

  if (user !== undefined) return answer({ user, name: `account-${user}`, fullName: "", administrator: user === administrator, senders: user === String(INVITED) ? [INVITED_SENDER] : [] });
  // The relation check: `admin` on `platform:root` is held by the administrator alone.
  if (one.path === "/relations/check") {
    return answer({ allowed: one.body?.relation === "admin" && one.body?.object === "platform:root" && one.body?.subject === `user:${administrator}` });
  }

  if (one.path === "/checks/entry") {
    const allowed = one.body?.actor === String(INVITED) && [String(INVITED), String(COLLEAGUE)].includes(String(one.body?.user));

    return answer({ allowed, grant: `bmo_room:${String(one.body?.room)}#entry`, user: one.body?.user });
  }

  return answer({ code: "failed", error: "Not served here." }, 500);
});

await scratchWebDatabase();

const globals: Record<string, unknown> = globalThis;
let session: Record<string, unknown> = {};

globalsRestoredAfter(["requireUserSession", "signedInUser"]);
globals.requireUserSession = async () => session;
globals.signedInUser = (await import("../../../apps/web/server/utils/accounts")).signedInUser;

const signedAs = (id: number) => {
  session = { user: { name: `account-${id}`, id }, sid: `bmo.sid=${id}`, administrator: false };
};

const open = await routeOf<RoomAdded>(import("../../../apps/web/server/api/rooms.post"));
const say = await routeOf<SentMessage>(import("../../../apps/web/server/api/rooms/[chatId]/say.post"));
const letIn = await routeOf<void>(import("../../../apps/web/server/api/rooms/[chatId]/accounts/[user].put"));
const takeOut = await routeOf<void>(import("../../../apps/web/server/api/rooms/[chatId]/accounts/[user].delete"));
const overlay = await routeOf<RoomOverlay>(import("../../../apps/web/server/api/rooms/[chatId]/overlay.get"));

const { roomsLeft } = await import("../../../apps/web/server/utils/room-leaves");
const { forgetLinkedRooms, ownRooms } = await import("../../../apps/web/server/utils/room-reach");
const { finishOwedLeaves } = await import("../../../apps/web/server/utils/room-leave-taking");
const { forgetRoomLeft } = await import("../../../apps/web/server/utils/room-leaves");

// The rooms read for these accounts are kept a while; a later file reads its own.
afterAll(() => forgetLinkedRooms());

const writes = () => receiver.asked.filter((one) => one.method !== "GET").map((one) => [one.method, one.path, one.body]);

describe("an account with no chat service's identity", () => {
  test("says its words in its own BMO's private room, as its own account", async () => {
    signedAs(INVITED);
    receiver.asked.length = 0;

    expect((await asked(say, { params: { chatId: String(PRIVATE) }, body: { text: "hello" } })).answer).toEqual({ messageId: "31" });
    expect(writes()).toEqual([["POST", `/rooms/${PRIVATE}/words`, { account: INVITED, name: `account-${INVITED}`, text: "hello" }]]);
  });

  test("opens a group room naming its own BMO, itself its first member", async () => {
    signedAs(INVITED);
    receiver.asked.length = 0;

    expect((await asked(open, { body: { title: "Team" } })).answer).toEqual({ chatId: GROUP, title: "Team" });
    expect(writes()).toEqual([["POST", "/rooms", { title: "Team", supervisors: [`u${INVITED}`], openedBy: INVITED }]]);
  });

  test("opens a group room with its own BMO keeping a session of its own, no name outside the room's taken", async () => {
    signedAs(INVITED);
    receiver.asked.length = 0;

    await asked(open, { body: { title: "Team", ownSessions: [`u${INVITED}`, "agent-b"] } });

    expect(writes()).toEqual([["POST", "/rooms", { title: "Team", supervisors: [`u${INVITED}`], openedBy: INVITED, ownPrograms: [`u${INVITED}`] }]]);
  });

  test("opens a group room with the people chosen, naming each it could not let in and why", async () => {
    signedAs(INVITED);
    receiver.asked.length = 0;
    members.set(GROUP, new Set([String(INVITED)]));

    const read = await asked(open, { body: { title: "Team", accounts: [String(COLLEAGUE), String(OUTSIDER)], supervisors: ["agent-b"] } });

    expect(read.answer).toEqual({ chatId: GROUP, title: "Team", missed: [{ name: `account-${OUTSIDER}`, reason: wording("members.error.entry_forbidden") }] });
    // The supervisors asked by one who may not write a room's names leave the opener's own BMO standing alone.
    expect(writes()).toEqual([
      ["POST", "/rooms", { title: "Team", supervisors: [`u${INVITED}`], openedBy: INVITED }],
      ["POST", `/rooms/${GROUP}/accounts`, { accounts: [COLLEAGUE], by: INVITED }]
    ]);
    expect(members.get(GROUP)).toEqual(new Set([String(INVITED), String(COLLEAGUE)]));
  });

  test("names the supervisors the administrator chose, none among them where he took his own away", async () => {
    // A session of its own, since the console holds a session's standing for a while.
    session = { user: { name: `account-${INVITED}`, id: INVITED }, sid: "bmo.sid=administrator", administrator: false };
    administrator = String(INVITED);

    for (const supervisors of [["agent-b"], []]) {
      receiver.asked.length = 0;

      expect((await asked(open, { body: { title: "Team", supervisors } })).answer).toEqual({ chatId: GROUP, title: "Team" });
      expect(writes()).toEqual([["POST", "/rooms", { title: "Team", supervisors, openedBy: INVITED }]]);
    }

    administrator = null;
  });

  test("refuses a list of people that is not one before anything is made", async () => {
    signedAs(INVITED);
    receiver.asked.length = 0;

    expect((await asked(open, { body: { title: "Team", accounts: [COLLEAGUE] } })).status).toBe(400);
    expect(writes()).toEqual([]);
  });

  test("opens none where it has no BMO of its own", async () => {
    signedAs(5);
    receiver.asked.length = 0;

    expect((await asked(open, { body: { title: "Team" } })).status).toBe(409);
    expect(writes()).toEqual([]);
  });

  test("lets a person of its company in, writing nothing on the account service, and is refused one of another company", async () => {
    signedAs(INVITED);
    receiver.asked.length = 0;
    accounts.asked.length = 0;

    expect((await asked(letIn, { params: { chatId: String(GROUP), user: String(COLLEAGUE) } })).status).toBe(200);
    expect(writes()).toEqual([["PUT", `/rooms/${GROUP}/accounts/${COLLEAGUE}`, { by: INVITED }]]);
    expect(accounts.asked.filter((one) => one.method === "PUT" || one.method === "DELETE")).toEqual([]);
    expect(members.get(GROUP)?.has(String(COLLEAGUE))).toBe(true);

    receiver.asked.length = 0;

    expect((await asked(letIn, { params: { chatId: String(GROUP), user: String(OUTSIDER) } })).status).toBe(403);
    expect(writes()).toEqual([]);
  });

  test("takes the person out, their call right going with the membership, and the person may leave by themselves", async () => {
    signedAs(INVITED);
    receiver.asked.length = 0;
    accounts.asked.length = 0;

    expect((await asked(takeOut, { params: { chatId: String(GROUP), user: String(COLLEAGUE) } })).status).toBe(200);
    expect(writes()).toEqual([["DELETE", `/rooms/${GROUP}/accounts/${COLLEAGUE}?by=${INVITED}`, null]]);
    expect(accounts.asked.filter((one) => one.method === "PUT" || one.method === "DELETE")).toEqual([]);
    expect(members.get(GROUP)?.has(String(COLLEAGUE))).toBe(false);

    // Leaving asks nobody whether it may.
    receiver.asked.length = 0;
    accounts.asked.length = 0;

    expect((await asked(takeOut, { params: { chatId: String(GROUP), user: String(INVITED) } })).status).toBe(200);
    expect(receiver.asked.some((one) => one.path === `/rooms/${GROUP}/accounts/${INVITED}?by=${INVITED}`)).toBe(true);
    expect(accounts.asked.some((one) => one.path === "/checks/entry")).toBe(false);
  });

  test("leaves a room it holds no membership of, written down as left, and the receiver's not-found refuses another's take-out", async () => {
    signedAs(INVITED);

    expect((await asked(takeOut, { params: { chatId: String(GROUP), user: String(INVITED) } })).status).toBe(200);
    expect([...(await roomsLeft(INVITED)).left]).toContain(GROUP);
    expect((await asked(takeOut, { params: { chatId: String(SPOKEN), user: String(INVITED) } })).status).toBe(200);
    expect([...(await roomsLeft(INVITED)).left]).toContain(SPOKEN);

    // Let in again, the room is its own once more.
    expect((await asked(letIn, { params: { chatId: String(GROUP), user: String(INVITED) } })).status).toBe(200);
    expect([...(await roomsLeft(INVITED)).left]).not.toContain(GROUP);

    expect((await asked(takeOut, { params: { chatId: String(SPOKEN), user: String(COLLEAGUE) } })).status).toBe(404);
  });

  test("leaves a room whose messenger fails at once, and has the receiver take the membership out once it answers", async () => {
    signedAs(INVITED);
    messengerDown = true;

    const reader = { name: `account-${INVITED}`, id: INVITED, administrator: false };

    expect((await asked(takeOut, { params: { chatId: String(CHAT), user: String(INVITED) } })).status).toBe(200);
    expect([...(await roomsLeft(INVITED)).pending]).toEqual([CHAT]);
    // The receiver still holds the membership, and the room is read no more all the same.
    expect([...(await ownRooms(reader))]).not.toContain(CHAT);

    // A pass while the messenger still fails leaves the leave owed.
    await finishOwedLeaves();
    expect([...(await roomsLeft(INVITED)).pending]).toEqual([CHAT]);

    messengerDown = false;
    receiver.asked.length = 0;
    await finishOwedLeaves();
    expect(writes()).toEqual([["DELETE", `/rooms/${CHAT}/accounts/${INVITED}?by=${INVITED}`, null]]);
    expect([...(await roomsLeft(INVITED)).pending]).toEqual([]);
    expect([...(await roomsLeft(INVITED)).left]).toContain(CHAT);

    // A pass with nothing owed asks the receiver nothing.
    receiver.asked.length = 0;
    await finishOwedLeaves();
    expect(writes()).toEqual([]);
    await forgetRoomLeft(INVITED, CHAT);
  });

  // A messenger's room takes its people from the messenger, and a person's own room with an agent is left by nobody.
  test("lets nobody into a messenger's room, and lets nobody leave a private room, writing nothing", async () => {
    signedAs(INVITED);
    receiver.asked.length = 0;

    const toChat = await asked(letIn, { params: { chatId: String(CHAT), user: String(COLLEAGUE) } });

    expect({ status: toChat.status, message: toChat.message }).toEqual({ status: 403, message: wording("members.error.messenger_room") });

    const leaving = await asked(takeOut, { params: { chatId: String(PRIVATE), user: String(INVITED) } });

    expect({ status: leaving.status, message: leaving.message }).toEqual({ status: 403, message: wording("members.error.leave_private") });
    expect(writes()).toEqual([]);
  });

  test("has its own BMO beside the group room, over the room the receiver names its private room", async () => {
    signedAs(INVITED);

    // The room the console carries by itself carries the entry, and opens the conversation with its own BMO.
    expect((await asked(overlay, { params: { chatId: String(GROUP) } })).answer).toEqual({ stands: true, supervisor: `u${INVITED}`, label: "invited's BMO", room: PRIVATE });
  });

  test("holds the entry away from a messenger's room and from every private room, answering nothing of either", async () => {
    signedAs(INVITED);
    agency.asked.length = 0;
    const away = { stands: false, supervisor: null, label: null, room: null };

    // A room a chat service carries: the reader's BMO answers none of its people there.
    expect((await asked(overlay, { params: { chatId: String(CHAT) } })).answer).toEqual(away);
    // The reader's own room with their BMO: the conversation would be the room they already stand in.
    expect((await asked(overlay, { params: { chatId: String(PRIVATE) } })).answer).toEqual(away);
    // Neither read asks the agency whose supervisors the account owns, since no room holds the entry to open.
    expect(agency.asked.filter((one) => one.path.split("?")[0] === "/supervisors")).toEqual([]);
  });
});
