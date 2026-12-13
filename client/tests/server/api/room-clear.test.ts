import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { RoomCleared } from "../../../apps/web/shared/types";

// A room's record cleared as the console says it (docs/web.md, 「Clearing a room's record」): asked only of a room the
// reader governs, carried to the receiver as that reader's account, and a refusal said in the pack's sentence for its
// code and never the receiver's English.

const ROOM = -31;
const LEADER = 1;
const OTHER = 2;
const ENGLISH = "a sentence of the receiver's own";

// Who leads the room, as the receiver's leaders read answers.
let leaders: number[] = [LEADER];
// The receiver's answer to the clear, and the calls it was asked.
let cleared: { body: Record<string, unknown>; status: number } = { body: { messages: 3, files: 2 }, status: 200 };
const calls: string[] = [];

standIn("RECEIVER", (one) => {
  const path = one.path.split("?")[0] ?? "";

  if (one.method === "GET" && path === `/rooms/${ROOM}`) return answer({ id: ROOM, title: null, privateOf: null, sealed: false });
  if (one.method === "GET" && /^\/accounts\/\d+\/rooms$/.test(path)) return answer({ rooms: [] });
  if (one.method === "GET" && path === `/rooms/${ROOM}/leaders`) return answer({ room: ROOM, leaders, units: [] });
  if (one.method === "DELETE" && path === `/rooms/${ROOM}/messages`) {
    calls.push(one.path);

    return answer(cleared.body, cleared.status);
  }

  return answer({ code: "failed", error: "Not served here." }, 500);
});

standIn("AGENCY", () => answer({ items: [] }));

standIn("WEB_SERVER", (one) => {
  const user = one.path.match(/^\/users\/(\d+)$/)?.[1];

  if (user !== undefined) return answer({ user, name: `account-${user}`, administrator: false, senders: [] });

  return answer({ code: "failed", error: "Not served here." }, 500);
});

const globals: Record<string, unknown> = globalThis;
let reader = LEADER;

globalsRestoredAfter(["requireUserSession", "signedInUser"]);
globals.requireUserSession = async () => ({ user: { name: `account-${reader}`, id: reader }, sid: `bmo.sid=${reader}`, administrator: false });
globals.signedInUser = (await import("../../../apps/web/server/utils/accounts")).signedInUser;

const clear = await routeOf<RoomCleared>(import("../../../apps/web/server/api/rooms/[chatId]/clear.post"));
const roomOnly = { params: { chatId: String(ROOM) }, context: { readableRooms: new Set([ROOM]) } };

describe("clearing a room's record", () => {
  test("is carried to the receiver as the account that governs the room, and answers what went", async () => {
    reader = LEADER;

    const read = await asked(clear, roomOnly);

    expect(read.answer).toEqual({ messages: 3, files: 2 });
    expect(calls).toEqual([`/rooms/${ROOM}/messages?by=${LEADER}`]);
  });

  test("is refused 403 in the pack's sentence, the receiver never asked, for an account that does not govern the room", async () => {
    reader = OTHER;
    calls.length = 0;

    const read = await asked(clear, roomOnly);

    expect({ status: read.status, message: read.message }).toEqual({ status: 403, message: wording("room.error.not_room_leader") });
    expect(calls).toEqual([]);
  });

  test("says a round running in the room in the pack's sentence, never the receiver's", async () => {
    reader = LEADER;
    cleared = { body: { code: "round-running", error: ENGLISH }, status: 409 };

    const read = await asked(clear, roomOnly);

    expect({ status: read.status, message: read.message }).toEqual({ status: 409, message: wording("room.error.clear_round_running") });
    expect(read.message).not.toContain(ENGLISH);
  });
});
