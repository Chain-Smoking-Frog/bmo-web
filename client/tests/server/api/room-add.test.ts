import { describe, expect, test } from "bun:test";

import { SQL } from "bun";

import { wording } from "../../../apps/web/shared/wording";
import { connectionOf } from "../../../apps/web/server/utils/db";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";
import { scratchWebDatabase } from "../../support/web-database";

// A room added from a chat service (the receiver's docs/api.md, 「Rooms」): every chat service with what
// each lists and starts, a page of one service's rooms with the ones the receiver holds, a page of its contacts,
// and the add itself, from a room or from a conversation started, each refusal said in the pack's sentence for
// its code. The administrator the routes stand in is the owner, whose account is the deployment's own: the move's
// administrator the database names.

const OWNER_SENDER = 900;

standIn("WEB_SERVER", (call) =>
  call.path === "/senders/users" ? answer({ links: [{ sender: OWNER_SENDER, user: "1", signsIn: true }] }) : answer({ code: "failed", error: "Not served here." }, 500)
);

// The move's administrator the database names: the owner's account, the deployment's own.
const database = await scratchWebDatabase();
const sql = new SQL(connectionOf(database) as SQL.Options);

await sql.unsafe(`CREATE OR REPLACE FUNCTION bmo_administrator() RETURNS bigint LANGUAGE sql STABLE AS 'SELECT 1::bigint'`);
await sql.close();

const receiver = standIn("RECEIVER", (call) => {
  if (call.path === "/owner") return answer({ room: -1, senderId: OWNER_SENDER });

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
        { id: 52, name: "Helper", kind: "bot", roomId: null, held: false, added: false }
      ],
      more: false
    });
  }

  if (call.path.startsWith("/providers/service-a/people")) {
    if (call.path.includes("name=Nobody")) return answer({ items: [], more: false });

    return answer({
      items: [
        { id: 61, name: "Far Person", kind: "person", roomId: null, held: false, added: false },
        { id: 62, name: "Far Person", kind: "person", roomId: null, held: false, added: false }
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

    const id = typeof call.body?.contactId === "number" ? call.body.contactId : 7;

    return answer({ id, title: id === 7 ? "room-a" : "Contact", messageCount: 0, lastMessageAt: null, pinned: false, senders: [], supervisors: [], ownerRoom: false, registered: true, workRoom: null, added: true }, 201);
  }

  return answer({ code: "not-found", error: "no route" }, 404);
});

const services = await routeOf<unknown>("../../apps/web/server/api/room-add/index.get");
const page = await routeOf<unknown>("../../apps/web/server/api/room-add/[key]/index.get");
const contacts = await routeOf<unknown>("../../apps/web/server/api/room-add/[key]/contacts.get");
const people = await routeOf<unknown>("../../apps/web/server/api/room-add/[key]/people.get");
const add = await routeOf<unknown>("../../apps/web/server/api/rooms.post");

describe("adding a room", () => {
  test("offers every chat service, by its name in the pack, with what it lists and starts, the record left out", async () => {
    expect((await asked(services, {})).answer).toEqual([
      { key: "service-a", label: wording("room.label.road_other", { key: "service-a" }), listsRooms: true, listsContacts: true, startsChats: true, startsGroups: false, findsPeople: true },
      { key: "service-b", label: wording("room.label.road_other", { key: "service-b" }), listsRooms: false, listsContacts: false, startsChats: false, startsGroups: false, findsPeople: false }
    ]);
  });

  test("reads a page of a service's rooms past the one given, each marked held or not", async () => {
    const read = await asked(page, { params: { key: "service-a" }, query: { after: "5", limit: "50" } });

    expect(read.answer).toEqual({
      items: [
        { id: 7, title: "room-a", kind: "group", held: false, added: false },
        { id: 8, title: null, kind: "owner", held: true, added: true },
        { id: 9, title: "room-c", kind: "group", held: true, added: false }
      ],
      more: true
    });
    expect(receiver.asked.at(-1)?.path).toBe("/providers/service-a/rooms?after=5&limit=50");
  });

  test("reads a page of the deployment's own account's contacts for the owner, each with its one-to-one held or not", async () => {
    const read = await asked(contacts, { params: { key: "service-a" }, query: { limit: "200", accountId: "5" } });

    expect(read.answer).toEqual({
      items: [
        { id: 51, name: "Contact One", kind: "person", roomId: 9, held: true, added: false },
        { id: 52, name: "Helper", kind: "bot", roomId: null, held: false, added: false }
      ],
      more: false
    });
    // The owner's account is the deployment's own, so the listing names none, whatever the query says.
    expect(receiver.asked.at(-1)?.path).toBe("/providers/service-a/contacts?limit=200");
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
    // The owner's account is the deployment's own, so the search names none, whatever the query says.
    expect(receiver.asked.at(-1)?.path).toBe("/providers/service-a/people?name=Far%20Person");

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

  test("adds a room with an empty title left out, and answers the room's number", async () => {
    const read = await asked(add, { body: { provider: "service-a", roomId: 7, title: "  " } });

    expect(read.answer).toEqual({ chatId: 7, title: "room-a" });
    expect(receiver.asked.at(-1)?.body).toEqual({ provider: "service-a", roomId: 7, title: null });
  });

  test("starts a one-to-one with a contact in the deployment's own account for the owner and answers the room it came to", async () => {
    const read = await asked(add, { body: { provider: "service-a", contactId: 52, title: "" } });

    expect(read.answer).toEqual({ chatId: 52, title: "Contact" });
    expect(receiver.asked.at(-1)?.body).toEqual({ provider: "service-a", contactId: 52 });
  });

  test("hands a group's contacts and name on, and says a kind of start the service does not make", async () => {
    const read = await asked(add, { body: { provider: "service-a", contactIds: [51, 52], title: " Plans " } });

    expect(read.status).toBe(409);
    expect(read.message).toBe(wording("room.error.room_add_unstarted"));
    expect(receiver.asked.at(-1)?.body).toEqual({ provider: "service-a", contactIds: [51, 52], title: "Plans" });
  });

  test("names no account for a person the model gives no user, so the service answers its own", async () => {
    const globals: Record<string, unknown> = globalThis;
    const administrator = globals.requireAdministrator;

    globals.requireAdministrator = async () => ({ id: null, name: "tester", administrator: true });

    try {
      await asked(contacts, { params: { key: "service-a" }, query: { limit: "200" } });
      expect(receiver.asked.at(-1)?.path).toBe("/providers/service-a/contacts?limit=200");

      await asked(add, { body: { provider: "service-a", contactId: 52 } });
      expect(receiver.asked.at(-1)?.body).toEqual({ provider: "service-a", contactId: 52 });
    } finally {
      globals.requireAdministrator = administrator;
    }
  });

  test("names another administrator's own account, never the owner's, for the contacts, a search and a start", async () => {
    const globals: Record<string, unknown> = globalThis;
    const administrator = globals.requireAdministrator;
    const signed = globals.signedInUser;
    const second = async () => ({ id: 6, name: "second", administrator: true });

    globals.requireAdministrator = second;
    globals.signedInUser = second;

    try {
      await asked(contacts, { params: { key: "service-a" }, query: { limit: "200" } });
      expect(receiver.asked.at(-1)?.path).toBe("/providers/service-a/contacts?limit=200&accountId=6");

      await asked(people, { params: { key: "service-a" }, query: { name: "Far Person", accountId: "1" } });
      expect(receiver.asked.at(-1)?.path).toBe("/providers/service-a/people?name=Far%20Person&accountId=6");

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
