import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { asked, readingIn, routeOf, testerAdministers } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { RouteEvent } from "../../support/nitro";
import type { RoomAvatarMode } from "../../../apps/web/shared/types";

// A room's avatar mode (docs/web.md, the room information's avatar mode): offered to and set by whoever the relation
// store answers `admin` on the room, as their account, in a room a chat service carries where the owner's account can
// answer once it is on.

const globals: Record<string, unknown> = globalThis;

// A room a messenger carries, which no account leads, and one the console made, on the record alone.
const CHAT = -7;
const RECORD_ONLY = -9;
// Rooms the owner's account cannot answer for another reason than the switch.
const INACTIVE = -11;
const READ_ONLY = -13;
// The account the store answers `admin` for on every room here, and a member it does not.
const ADMIN = 7;
const MEMBER = 8;

// The switch as the receiver keeps it, who stands in the room, and whether the store can be read.
let kept = false;
let standing: { on: boolean; voice: string }[] = [];
let storeDown = false;
let inactiveOn = false;

standIn("WEB_SERVER", async (one) => {
  if (one.path !== "/relations/check") return answer({ code: "not-found", error: "no route" }, 404);
  if (storeDown) return answer({ code: "failed", error: "down" }, 500);

  return answer({
    allowed: one.body?.subject === `user:${ADMIN}` && one.body.relation === "admin" && String(one.body.object).startsWith("receiver/room:")
  });
});

const receiver = standIn("RECEIVER", (one) => {
  const path = one.path.split("?")[0] ?? "";
  const room = Number(/^\/rooms\/(-?\d+)/.exec(path)?.[1]);
  const blocked = { [CHAT]: "avatar-off", [INACTIVE]: "owner-voice-inactive", [READ_ONLY]: "room-read-only" }[room];

  if (one.method === "PUT" && path === `/rooms/${CHAT}/avatar-mode`) {
    kept = one.body?.avatarMode === true;

    return answer({ avatarMode: kept });
  }
  if (path === `/rooms/${room}`) return answer({ id: room, privateOf: null, sealed: false, supervisors: [], avatarMode: (room === CHAT && kept) || (room === INACTIVE && inactiveOn) });
  if (path === `/rooms/${room}/providers`) return answer({ providers: room === RECORD_ONLY ? ["record"] : ["record", "talk"], chosen: true });
  if (path === `/rooms/${room}/answerers`) {
    const ownerVoice = blocked === undefined || (room === CHAT && kept) ? null : { code: blocked, provider: "talk" };

    return answer({ default: "agent-a", voice: "", items: standing, ownerVoice });
  }

  return answer({ code: "not-found", error: "no route" }, 404);
});

const READ = [CHAT, RECORD_ONLY, INACTIVE, READ_ONLY];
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
const readAs = async (account: number, room: number) => (await asMember(account, read, { params: { chatId: String(room) } })).answer;
const turn = (account: number, on: unknown) => asMember(account, set, { params: { chatId: String(CHAT) }, body: { on } });

describe("a room's avatar mode", () => {
  test("is offered to an admin of a room nobody leads, turned on and off as his account, and says whether anyone answers", async () => {
    kept = false;
    standing = [];
    receiver.asked.length = 0;

    expect(await readAs(ADMIN, CHAT)).toEqual({ on: false, offered: true, answered: false });
    expect((await turn(ADMIN, true)).answer).toEqual({ on: true });
    expect(writes().map((one) => [one.path, one.body])).toEqual([[`/rooms/${CHAT}/avatar-mode?by=${ADMIN}&account=${ADMIN}`, { avatarMode: true }]]);
    expect(await readAs(ADMIN, CHAT)).toEqual({ on: true, offered: true, answered: false });

    standing = [{ on: true, voice: "owner-account" }];
    expect(await readAs(ADMIN, CHAT)).toEqual({ on: true, offered: true, answered: true });

    expect((await turn(ADMIN, false)).answer).toEqual({ on: false });
    expect(kept).toBe(false);
  });

  test("is neither offered to nor set by one without admin on the room, or where the store cannot be read", async () => {
    kept = false;
    receiver.asked.length = 0;

    const member = await turn(MEMBER, true);

    expect([member.status, member.message]).toEqual([403, wording("room.error.not_room_leader")]);
    expect(await readAs(MEMBER, CHAT)).toMatchObject({ offered: false });

    storeDown = true;
    expect((await turn(ADMIN, true)).status).toBe(403);
    expect(await readAs(ADMIN, CHAT)).toMatchObject({ offered: false });
    storeDown = false;

    const shapeless = await turn(ADMIN, "yes");

    expect([shapeless.status, shapeless.message]).toEqual([400, wording("room_info.error.avatar_mode_failed")]);
    expect(writes()).toEqual([]);
  });

  test("stays offered where it is already on, so it can be turned off", async () => {
    inactiveOn = true;
    expect(await readAs(ADMIN, INACTIVE)).toMatchObject({ on: true, offered: true });
    inactiveOn = false;
  });

  test("is not offered where turning it on would not let the owner's account answer", async () => {
    for (const room of [INACTIVE, READ_ONLY, RECORD_ONLY]) expect(await readAs(ADMIN, room)).toMatchObject({ offered: false });
  });
});
