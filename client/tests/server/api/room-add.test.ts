import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { asked, readingIn, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";
import { scratchWebDatabase } from "../../support/web-database";
import { accountRooms } from "../../../apps/web/server/utils/console-rooms";
import { ownRooms } from "../../../apps/web/server/utils/room-reach";
import { markRoomLeft, roomsLeft } from "../../../apps/web/server/utils/room-leaves";

// A room added from a chat service (the receiver's docs/api.md, 「Rooms」): every chat service with what
// each lists and starts, a page of one service's rooms with the ones the receiver holds, a page of its contacts,
// and the add itself, from a room or from a conversation started, each refusal said in the pack's sentence for
// its code. Each call to the service is for the signed-in person's own account, the administrator's as anyone's.

const OWNER_SENDER = 900;

standIn("WEB_SERVER", (call) =>
  call.path === "/senders/users"
    ? answer({ links: [{ sender: OWNER_SENDER, user: "1", signsIn: true }] })
    : call.path === "/users/1"
      ? answer({ user: "1", name: "account-1", fullName: "", administrator: true, senders: [] })
      : answer({ code: "failed", error: "Not served here." }, 500)
);

await scratchWebDatabase();

// The rooms the receiver holds the owner's account a member of; a room added is joined by it.
const members: number[] = [];

// Entries a test adds to what the service lists of its contacts and of the people it finds.
const listed: Record<string, unknown>[] = [];

const receiver = standIn("RECEIVER", (call) => {
  if (call.path === "/accounts/1/rooms") return answer({ rooms: members });
  if (call.method === "GET" && call.path === "/rooms") return answer({ items: [], more: false });

  if (call.path === "/providers") {
    return answer({
      items: [
        { key: "service-a", label: "Service A", listsRooms: true, listsContacts: true, startsChats: true, startsGroups: false, findsPeople: true },
        { key: "service-b", label: "Service B", listsRooms: false, listsContacts: false, startsChats: false, startsGroups: false },
        { key: "record", label: "Record", listsRooms: false, listsContacts: false, startsChats: false, startsGroups: false }
      ],
      more: false
    });
  }

  if (call.path.startsWith("/providers/service-a/rooms")) {
    return answer({
      items: [
        { id: 7, title: "room-a", kind: "group", privateTo: null, held: false, added: false },
        { id: 8, title: null, kind: "owner", privateTo: 3, held: true, added: true },
        { id: 9, title: "room-c", kind: "group", privateTo: null, held: true, added: false }
      ],
      more: true
    });
  }

  if (call.path.startsWith("/providers/service-a/contacts")) {
    return answer({
      items: [
        { id: 51, name: "Contact One", kind: "person", roomId: 9, held: true, added: false },
        { id: 52, name: "Helper", kind: "bot", roomId: null, held: false, added: false },
        ...listed
      ],
      more: false
    });
  }

  if (call.path.startsWith("/providers/service-a/people")) {
    if (call.path.includes("name=Nobody")) return answer({ items: [], more: false });

    return answer({
      items: [
        { id: 61, name: "Far Person", kind: "person", roomId: null, held: false, added: false },
        { id: 62, name: "Far Person", kind: "person", roomId: null, held: false, added: false },
        ...listed
      ],
      more: false
    });
  }

  if (call.path.startsWith("/providers/service-b/people")) {
    return answer({ code: "people-unsearched", error: "Service B does not find people by name" }, 409);
  }

  if (call.path.startsWith("/providers/service-b/contacts")) {
    return answer({ code: "contacts-unlisted", error: "Service B does not list the contacts of its account" }, 409);
  }

  if (call.method === "POST" && call.path === "/rooms") {
    if (call.body?.roomId === 8) return answer({ code: "room-added", error: "the room is already added" }, 409);
    if (call.body?.contactId === 99) return answer({ code: "contact-unknown", error: "Service A does not know a contact the start names" }, 409);
    if (call.body?.contactIds !== undefined) return answer({ code: "chats-unstarted", error: "Service A does not start a conversation of that kind" }, 409);

    const id = typeof call.body?.contactId === "number" ? call.body.contactId : typeof call.body?.roomId === "number" ? call.body.roomId : 7;

    members.push(id);

    return answer({ id, title: id === 7 ? "room-a" : "Contact", messageCount: 0, lastMessageAt: null, pinned: false, senders: [], supervisors: [], ownerRoom: false, registered: true, workRoom: null, added: true }, 201);
  }

  return answer({ code: "not-found", error: "no route" }, 404);
}, { headers: true });

const services = await routeOf<unknown>(import("../../../apps/web/server/api/room-add/index.get"));
const pageRoute = await routeOf<unknown>(import("../../../apps/web/server/api/room-add/[key]/index.get"));
const contactsRoute = await routeOf<unknown>(import("../../../apps/web/server/api/room-add/[key]/contacts.get"));
const peopleRoute = await routeOf<unknown>(import("../../../apps/web/server/api/room-add/[key]/people.get"));
const page = readingIn([8, 9], pageRoute);
const contacts = readingIn([8, 9], contactsRoute);
const people = readingIn([8, 9], peopleRoute);
const add = await routeOf<unknown>(import("../../../apps/web/server/api/rooms.post"));

describe("adding a room", () => {
  test("offers every chat service, by its name in the pack, with what it lists and starts, the record left out", async () => {
    expect((await asked(services, {})).answer).toEqual([
      { key: "service-a", label: wording("room.label.road_other", { key: "service-a" }), listsRooms: true, listsContacts: true, startsChats: true, startsGroups: false, findsPeople: true },
      { key: "service-b", label: wording("room.label.road_other", { key: "service-b" }), listsRooms: false, listsContacts: false, startsChats: false, startsGroups: false, findsPeople: false }
    ]);
  });

  test("reads a page of a service's rooms past the one given, in the owner's own account, each marked held or not", async () => {
    const read = await asked(page, { params: { key: "service-a" }, query: { after: "5", limit: "50" } });

    expect(read.answer).toEqual({
      items: [
        { id: 7, title: "room-a", kind: "group", held: false, added: false },
        { id: 8, title: null, kind: "owner", held: true, added: true },
        { id: 9, title: "room-c", kind: "group", held: true, added: false }
      ],
      more: true
    });
    // The listing names the owner's own account, whatever the query says.
    expect(receiver.asked.at(-1)?.path).toBe("/providers/service-a/rooms?after=5&limit=50&accountId=1");
  });

  test("reads a page of the owner's own account's contacts, each with its one-to-one held or not", async () => {
    const read = await asked(contacts, { params: { key: "service-a" }, query: { limit: "200", accountId: "5" } });

    expect(read.answer).toEqual({
      items: [
        { id: 51, name: "Contact One", kind: "person", roomId: 9, held: true, added: false },
        { id: 52, name: "Helper", kind: "bot", roomId: null, held: false, added: false }
      ],
      more: false
    });
    // The listing names the owner's own account, whatever the query says.
    expect(receiver.asked.at(-1)?.path).toBe("/providers/service-a/contacts?limit=200&accountId=1");
  });

  test("says a service that lists no contacts in the pack's sentence", async () => {
    const read = await asked(contacts, { params: { key: "service-b" }, query: {} });

    expect(read.status).toBe(409);
    expect(read.message).toBe(wording("room.error.room_add_contacts_unlisted"));
  });

  test("finds every person a service holds by a name, trimmed, in the owner's account, and an empty page for nobody", async () => {
    const read = await asked(people, { params: { key: "service-a" }, query: { name: "  Far Person ", accountId: "5" } });

    expect(read.answer).toEqual({
      items: [
        { id: 61, name: "Far Person", kind: "person", roomId: null, held: false, added: false },
        { id: 62, name: "Far Person", kind: "person", roomId: null, held: false, added: false }
      ],
      more: false
    });
    // The search names the owner's own account, whatever the query says.
    expect(receiver.asked.at(-1)?.path).toBe("/providers/service-a/people?name=Far%20Person&accountId=1");

    expect((await asked(people, { params: { key: "service-a" }, query: { name: "Nobody" } })).answer).toEqual({ items: [], more: false });
  });

  test("refuses a blank name asking the receiver nothing, and says a service that finds nobody by name in the pack's sentence", async () => {
    const before = receiver.asked.length;
    const blank = await asked(people, { params: { key: "service-a" }, query: { name: "  " } });

    expect(blank.status).toBe(400);
    expect(receiver.asked.length).toBe(before);

    const unsearched = await asked(people, { params: { key: "service-b" }, query: { name: "Far Person" } });

    expect(unsearched.status).toBe(409);
    expect(unsearched.message).toBe(wording("room.error.room_add_people_unsearched"));
  });

  test("adds a room with an empty title left out, naming the person who adds it, and answers the room's number", async () => {
    const read = await asked(add, { body: { provider: "service-a", roomId: 7, title: "  " } });

    expect(read.answer).toEqual({ chatId: 7, title: "room-a" });
    // The adder goes in `Owner-Key`, so the receiver writes them its owner; the body names the owner's own account,
    // the one the room was listed in.
    expect(receiver.asked.at(-1)?.body).toEqual({ provider: "service-a", roomId: 7, title: null, accountId: 1 });
    expect(receiver.asked.at(-1)?.headers?.["owner-key"]).toBe("1");
  });

  test("starts a one-to-one with a contact in the owner's own account and answers the room it came to", async () => {
    const read = await asked(add, { body: { provider: "service-a", contactId: 52, title: "" } });

    expect(read.answer).toEqual({ chatId: 52, title: "Contact" });
    expect(receiver.asked.at(-1)?.body).toEqual({ provider: "service-a", contactId: 52, accountId: 1 });
  });

  test("hands a group's contacts and name on, and says a kind of start the service does not make", async () => {
    const read = await asked(add, { body: { provider: "service-a", contactIds: [51, 52], title: " Plans " } });

    expect(read.status).toBe(409);
    expect(read.message).toBe(wording("room.error.room_add_unstarted"));
    expect(receiver.asked.at(-1)?.body).toEqual({ provider: "service-a", contactIds: [51, 52], title: "Plans", accountId: 1 });
  });

  test("names no account for a person the model gives no user, so the service answers its own", async () => {
    const globals: Record<string, unknown> = globalThis;
    const administrator = globals.requireAdministrator;

    globals.requireAdministrator = async () => ({ id: null, name: "tester", administrator: true });

    try {
      await asked(page, { params: { key: "service-a" }, query: { limit: "50" } });
      expect(receiver.asked.at(-1)?.path).toBe("/providers/service-a/rooms?limit=50");

      await asked(contacts, { params: { key: "service-a" }, query: { limit: "200" } });
      expect(receiver.asked.at(-1)?.path).toBe("/providers/service-a/contacts?limit=200");

      await asked(add, { body: { provider: "service-a", roomId: 7 } });
      expect(receiver.asked.at(-1)?.body).toEqual({ provider: "service-a", roomId: 7, title: null });

      await asked(add, { body: { provider: "service-a", contactId: 52 } });
      expect(receiver.asked.at(-1)?.body).toEqual({ provider: "service-a", contactId: 52 });
    } finally {
      globals.requireAdministrator = administrator;
    }
  });

  test("names another administrator's own account, never the owner's, for the rooms, the contacts, a search and a start", async () => {
    const globals: Record<string, unknown> = globalThis;
    const administrator = globals.requireAdministrator;
    const signed = globals.signedInUser;
    const second = async () => ({ id: 6, name: "second", administrator: true });

    globals.requireAdministrator = second;
    globals.signedInUser = second;

    try {
      await asked(page, { params: { key: "service-a" }, query: { limit: "50" } });
      expect(receiver.asked.at(-1)?.path).toBe("/providers/service-a/rooms?limit=50&accountId=6");

      await asked(contacts, { params: { key: "service-a" }, query: { limit: "200" } });
      expect(receiver.asked.at(-1)?.path).toBe("/providers/service-a/contacts?limit=200&accountId=6");

      await asked(people, { params: { key: "service-a" }, query: { name: "Far Person", accountId: "1" } });
      expect(receiver.asked.at(-1)?.path).toBe("/providers/service-a/people?name=Far%20Person&accountId=6");

      await asked(add, { body: { provider: "service-a", roomId: 7 } });
      expect(receiver.asked.at(-1)?.body).toEqual({ provider: "service-a", roomId: 7, title: null, accountId: 6 });

      await asked(add, { body: { provider: "service-a", contactId: 52 } });
      expect(receiver.asked.at(-1)?.body).toEqual({ provider: "service-a", contactId: 52, accountId: 6 });
    } finally {
      globals.requireAdministrator = administrator;
      globals.signedInUser = signed;
    }
  });

  test("says a room already added and a contact the service does not know in the pack's sentences", async () => {
    const added = await asked(add, { body: { provider: "service-a", roomId: 8 } });
    const unknown = await asked(add, { body: { provider: "service-a", contactId: 99 } });

    expect([added.status, added.message]).toEqual([409, wording("room.error.room_add_added")]);
    expect([unknown.status, unknown.message]).toEqual([409, wording("room.error.room_add_contact_unknown")]);
  });

  test("marks a room held or added only where the reader reads it, so a room they left is offered again", async () => {
    const unread = readingIn([], pageRoute);
    const unreadContacts = readingIn([], contactsRoute);

    expect((await asked(unread, { params: { key: "service-a" }, query: {} })).answer).toEqual({
      items: [
        { id: 7, title: "room-a", kind: "group", held: false, added: false },
        { id: 8, title: null, kind: "owner", held: false, added: false },
        { id: 9, title: "room-c", kind: "group", held: false, added: false }
      ],
      more: true
    });
    expect((await asked(unreadContacts, { params: { key: "service-a" }, query: {} })).answer).toEqual({
      items: [
        { id: 51, name: "Contact One", kind: "person", roomId: 9, held: false, added: false },
        { id: 52, name: "Helper", kind: "bot", roomId: null, held: false, added: false }
      ],
      more: false
    });
  });

  test("takes the record of leaving a room away when it is added again, the account reading it as a member", async () => {
    await markRoomLeft(1, 70);
    expect((await roomsLeft(1)).left.has(70)).toBe(true);

    const read = await asked(add, { body: { provider: "service-a", roomId: 70 } });

    expect(read.answer).toEqual({ chatId: 70, title: "Contact" });
    expect((await roomsLeft(1)).left.has(70)).toBe(false);
    expect(await accountRooms(1)).toContain(70);
    expect((await ownRooms({ name: "account-1", id: 1, administrator: true })).has(70)).toBe(true);
  });

  test("marks a contact and a found person by a room the reader left as neither held nor added, though the receiver says both", async () => {
    listed.push({ id: 80, name: "Left One", kind: "person", roomId: 71, held: true, added: true });

    try {
      const mark = (items: unknown) => (items as { items: { id: number }[] }).items.find((item) => item.id === 80);
      const kept = { id: 80, name: "Left One", kind: "person", roomId: 71, held: true, added: true };
      const dropped = { ...kept, held: false, added: false };

      for (const [route, query] of [[contactsRoute, {}], [peopleRoute, { name: "Left" }]] as const) {
        expect(mark((await asked(readingIn([71], route), { params: { key: "service-a" }, query })).answer)).toEqual(kept);
        expect(mark((await asked(readingIn([], route), { params: { key: "service-a" }, query })).answer)).toEqual(dropped);
      }
    } finally {
      listed.length = 0;
    }
  });

  test("refuses a body of no shape it knows, asking the receiver nothing", async () => {
    const before = receiver.asked.length;

    for (const body of [
      { provider: 7, roomId: 7 },
      { provider: "service-a" },
      { provider: "service-a", roomId: 7, contactId: 52 },
      { provider: "service-a", contactIds: [51], title: "  " },
      { provider: "service-a", contactIds: [], title: "Plans" },
      { provider: "service-a", contactIds: ["51"], title: "Plans" }
    ]) {
      expect((await asked(add, { body })).status).toBe(400);
    }

    expect(receiver.asked.length).toBe(before);
  });
});
