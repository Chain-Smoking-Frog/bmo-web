import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { asked, readingIn, routeOf, testerAdministers } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { RouteEvent } from "../../support/nitro";
import type { RoomAvatarMode } from "../../../apps/web/shared/types";

// The tester signed in is a platform administrator, as the relation store answers it.
testerAdministers();

// A room's avatar mode (docs/web.md, the room information's avatar mode): read as the receiver keeps it, with whether a
// chat service carries the room beside the record, and set only by whoever governs the room, as their account, the
// receiver judging the same again.

const globals: Record<string, unknown> = globalThis;

// A room a messenger carries beside the record, and one the console made, on the record alone.
const CHAT = -7;
const RECORD_ONLY = -9;
// The account leading the chat room, and a member of it who does not.
const LEADER = 7;
const MEMBER = 8;

// The switch as the receiver keeps it, and whether it refuses the next write as the room's leader would not.
let kept = false;
let refusing = false;

const receiver = standIn("RECEIVER", (one) => {
  const path = one.path.split("?")[0] ?? "";
  const room = Number(/^\/rooms\/(-?\d+)/.exec(path)?.[1]);

  if (one.method === "PUT" && path === `/rooms/${CHAT}/avatar-mode`) {
    if (refusing) return answer({ code: "not-room-leader", error: "a room's avatar switch is set by whoever governs it" }, 403);

    kept = one.body?.avatarMode === true;

    return answer({ avatarMode: kept });
  }
  if (path === `/rooms/${room}`) return answer({ id: room, privateOf: null, sealed: false, supervisors: [], avatarMode: room === CHAT && kept });
  if (path === `/rooms/${room}/leaders`) return answer({ room, leaders: [LEADER], units: [] });
  if (path === `/rooms/${room}/providers`) return answer({ providers: room === CHAT ? ["record", "talk"] : ["record"], chosen: true });

  return answer({ code: "not-found", error: "no route" }, 404);
});

const READ = [CHAT, RECORD_ONLY];
const read = readingIn(READ, await routeOf<RoomAvatarMode>(import("../../../apps/web/server/api/rooms/[chatId]/avatar-mode.get")));
const set = readingIn(READ, await routeOf<Pick<RoomAvatarMode, "on">>(import("../../../apps/web/server/api/rooms/[chatId]/avatar-mode.put")));

// A route asked by a signed-in member who is no platform administrator.
async function asMember<T>(account: number, handler: (event: RouteEvent) => Promise<T>, event: RouteEvent): ReturnType<typeof asked<T>> {
  const session = globals.requireUserSession;

  globals.requireUserSession = async () => ({ sid: `session-${account}`, user: { id: account, name: `member-${account}` } });

  try {
    return await asked(handler, event);
  } finally {
    globals.requireUserSession = session;
  }
}

const writes = () => receiver.asked.filter((one) => one.method === "PUT");

describe("a room's avatar mode", () => {
  test("reads off in a messenger's room until it is turned on, and stands nowhere in a room on the record alone", async () => {
    kept = false;

    expect((await asMember(MEMBER, read, { params: { chatId: String(CHAT) } })).answer).toEqual({ on: false, chatService: true });
    expect((await asMember(MEMBER, read, { params: { chatId: String(RECORD_ONLY) } })).answer).toEqual({ on: false, chatService: false });
  });

  test("is turned on and off by the room's leader, as his account, and read back as the receiver keeps it", async () => {
    kept = false;
    refusing = false;
    receiver.asked.length = 0;

    expect((await asMember(LEADER, set, { params: { chatId: String(CHAT) }, body: { on: true } })).answer).toEqual({ on: true });
    expect(writes().map((one) => [one.path, one.body])).toEqual([[`/rooms/${CHAT}/avatar-mode?by=${LEADER}&account=${LEADER}`, { avatarMode: true }]]);
    expect((await asMember(MEMBER, read, { params: { chatId: String(CHAT) } })).answer).toEqual({ on: true, chatService: true });

    expect((await asMember(LEADER, set, { params: { chatId: String(CHAT) }, body: { on: false } })).answer).toEqual({ on: false });
    expect(kept).toBe(false);
  });

  test("is refused to a member who does not govern the room, and to a body that is no switch, before the receiver is asked", async () => {
    refusing = false;
    receiver.asked.length = 0;

    const member = await asMember(MEMBER, set, { params: { chatId: String(CHAT) }, body: { on: true } });

    expect([member.status, member.message]).toEqual([403, wording("room.error.not_room_leader")]);

    const shapeless = await asMember(LEADER, set, { params: { chatId: String(CHAT) }, body: { on: "yes" } });

    expect([shapeless.status, shapeless.message]).toEqual([400, wording("room_info.error.avatar_mode_failed")]);
    expect(writes()).toEqual([]);
  });

  test("passes on the receiver's own refusal as it said it", async () => {
    refusing = true;

    const refused = await asMember(LEADER, set, { params: { chatId: String(CHAT) }, body: { on: true } });

    expect(refused.status).toBe(403);
    refusing = false;
  });
});
