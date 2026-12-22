import { describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";
import { scratchWebDatabase } from "../../support/web-database";

import type { RoomHead } from "../../../apps/web/shared/types";

// Room reach reads the rooms an account left from the console's own tables (docs/web.md, 「Access」).
await scratchWebDatabase();

// One room's head, which its screen draws before the room list answers (docs/web.md, 「Room screen」): the name the room
// is called by, the agent it stands as, whether the reader may change it, whether the list holds it and whether it is one
// person's and one supervisor's, read of that room alone.

const READER = 9;
// A project's room, kept off the room list; the reader's own private room; a room with no title; another account's
// private room.
const PROJECT = -41;
const OWN = -42;
const UNTITLED = 43;
const OTHERS = -44;

const view = (id: number, extra: Record<string, unknown> = {}) => ({ id, title: null, senders: [], supervisors: [], privateOf: null, sealed: false, listed: true, ...extra });
const ROOMS = [
  view(PROJECT, { title: "Project A", listed: false, personAndSupervisor: false, holder: "unit-a" }),
  view(OWN, { title: "Person A", privateOf: READER, supervisors: ["agent-a"], personAndSupervisor: true }),
  view(UNTITLED),
  view(OTHERS, { title: "Person B", privateOf: 8 })
];
let listReads = 0;

standIn("RECEIVER", (one) => {
  const path = one.path.split("?")[0] ?? "";
  const room = ROOMS.find((held) => path === `/rooms/${String(held.id)}`);

  if (room !== undefined) return answer(room);
  if (path === `/accounts/${READER}/rooms`) return answer({ rooms: [PROJECT, OWN, UNTITLED] });
  if (path === "/people") return answer({ items: [{ id: UNTITLED, name: "Person C" }], more: false });
  if (path === "/rooms") listReads += 1;

  return answer({ code: "failed", error: "Not served here." }, 500);
});

standIn("AGENCY", () => answer({ items: [{ name: "agent-a", label: "Agent A" }] }));

standIn("WEB_SERVER", (one) => {
  if (one.path === `/users/${READER}`) return answer({ user: String(READER), name: "tester", administrator: false, senders: [] });

  return answer({ code: "failed", error: "Not served here." }, 500);
});

const globals: Record<string, unknown> = globalThis;

globalsRestoredAfter(["requireUserSession", "signedInUser"]);
globals.requireUserSession = async () => ({ user: { name: "tester", id: READER }, sid: "bmo.sid=tester", administrator: false });
globals.signedInUser = (await import("../../../apps/web/server/utils/accounts")).signedInUser;

const head = await routeOf<RoomHead>(import("../../../apps/web/server/api/rooms/[chatId]/head.get"));
const read = (room: number) => asked(head, { params: { chatId: String(room) } });

describe("a room's head", () => {
  test("names a room the list never holds by its title, to be written in, with no read of the list", async () => {
    expect((await read(PROJECT)).answer).toEqual({ title: "Project A", agent: null, writable: true, listed: false, oneToOne: false, heldByUnit: true });
    expect(listReads).toBe(0);
  });

  test("names a private room by its agent and a room with no title by the person it is with", async () => {
    // A room no unit holds says nothing of it.
    expect((await read(OWN)).answer).toEqual({ title: "Agent A", agent: "agent-a", writable: true, listed: true, oneToOne: true });
    expect((await read(UNTITLED)).answer).toMatchObject({ title: "Person C", agent: null });
  });

  // A receiver that does not say counts the room as one person's and one supervisor's.
  test("takes a room the receiver says nothing of as one-to-one", async () => {
    expect((await read(UNTITLED)).answer).toMatchObject({ oneToOne: true });
  });

  test("answers another account's private room as a room that does not stand", async () => {
    expect((await read(OTHERS)).status).toBe(404);
  });
});
