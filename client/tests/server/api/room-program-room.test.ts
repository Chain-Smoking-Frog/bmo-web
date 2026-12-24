import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { asked, readingIn, routeOf, testerAdministers } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { RouteEvent } from "../../support/nitro";
import type { RoomProgramRoom } from "../../../apps/web/shared/types";

testerAdministers();

// A room linked to another room's session (docs/web.md, the room information's linked session): the other room's
// title is told only to its readers, and only whoever holds `admin` on the linked room unlinks it.

const globals: Record<string, unknown> = globalThis;

// A linked room, the room it is linked to, the same link from a room whose reader is outside that room, and a room
// others are linked to, which is linked to none itself.
const LINKED = -7;
const HOME = -8;
const OUTSIDE = -9;
const SHARED_HOME = -10;
const ADMIN = 7;
const MEMBER = 8;

standIn("WEB_SERVER", async (one) => {
  if (one.path !== "/relations/check") return answer({ code: "not-found", error: "no route" }, 404);

  return answer({
    allowed: one.body?.subject === `user:${ADMIN}` && one.body.relation === "admin" && String(one.body.object).startsWith("receiver/room:")
  });
});

const receiver = standIn("RECEIVER", (one) => {
  const path = one.path.split("?")[0] ?? "";
  const room = Number(/^\/rooms\/(-?\d+)/.exec(path)?.[1]);

  if (one.method === "DELETE" && path === `/rooms/${room}/program-room`) return answer({ programRoom: null, shared: false });
  if (path === `/rooms/${room}/program-room`) return answer({ programRoom: room === SHARED_HOME ? null : room === OUTSIDE ? -11 : HOME, shared: true });
  if (path === `/rooms/${room}/title`) return answer({ title: "tester room" });
  if (path === `/rooms/${room}`) return answer({ id: room, privateOf: null, sealed: false, supervisors: [] });

  return answer({ code: "not-found", error: "no route" }, 404);
});

const READ = [LINKED, HOME, OUTSIDE, SHARED_HOME];
const read = readingIn(READ, await routeOf<RoomProgramRoom>(import("../../../apps/web/server/api/rooms/[chatId]/program-room.get")));
const unlink = readingIn(READ, await routeOf<null>(import("../../../apps/web/server/api/rooms/[chatId]/program-room.delete")));

// A route asked by a signed-in member who is no platform administrator.
async function asMember<T>(account: number, handler: (event: RouteEvent) => Promise<T>, room: number): ReturnType<typeof asked<T>> {
  const session = globals.requireUserSession;

  globals.requireUserSession = async () => ({ sid: `session-${account}`, user: { id: account, name: `member-${account}` } });

  try {
    return await asked(handler, { params: { chatId: String(room) } });
  } finally {
    globals.requireUserSession = session;
  }
}

describe("a linked room", () => {
  test("names the room it is linked to for a reader of both", async () => {
    expect((await asMember(MEMBER, read, LINKED)).answer).toEqual({ linked: true, title: "tester room", unlinks: false });
    expect((await asMember(ADMIN, read, LINKED)).answer).toEqual({ linked: true, title: "tester room", unlinks: true });
  });

  test("withholds the other room's title and number from a reader outside it, and never asks the title", async () => {
    receiver.asked.length = 0;

    expect((await asMember(MEMBER, read, OUTSIDE)).answer).toEqual({ linked: true, title: null, unlinks: false });
    expect(receiver.asked.filter((one) => one.path.endsWith("/title"))).toEqual([]);
  });

  test("reads as unlinked in a room others are linked to", async () => {
    expect((await asMember(MEMBER, read, SHARED_HOME)).answer).toEqual({ linked: false, title: null, unlinks: false });
  });

  test("is unlinked by whoever holds `admin` on it, as their account, and by no one else", async () => {
    receiver.asked.length = 0;

    const member = await asMember(MEMBER, unlink, LINKED);

    expect([member.status, member.message]).toEqual([403, wording("room.error.not_room_leader")]);
    expect(receiver.asked.filter((one) => one.method === "DELETE")).toEqual([]);

    await asMember(ADMIN, unlink, LINKED);

    expect(receiver.asked.filter((one) => one.method === "DELETE").map((one) => one.path)).toEqual([`/rooms/${LINKED}/program-room?by=${ADMIN}`]);
  });
});
