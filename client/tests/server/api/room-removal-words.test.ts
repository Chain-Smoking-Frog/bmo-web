import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { RoomRemovalAnswer, RoomRemovalPreview } from "../../../apps/web/shared/types";

// A room's removal as the dialog says it (docs/web.md, the room menu's removal of its registration): the receiver's
// preview names its warnings under `warned` and its removal what it could not take under `couldNot` (the receiver's
// `docs/api.md`, 「Rooms」), each a code or kind with its fields (its `docs/codes.md`, `RoomRemovalWarning` and
// `RemovalLeft`). The console says each in the pack's sentence for it, a code it holds none for by the pack's sentence
// for its sort, and never the receiver's English.

const ROOM = -31;
const ADMINISTRATOR = 1;
const ENGLISH = "a sentence of the receiver's own";

// The receiver's answers as its removal route gives them.
let preview: Record<string, unknown> = {};
let removal: Record<string, unknown> = {};
let removalStatus = 200;

standIn("RECEIVER", (one) => {
  const path = one.path.split("?")[0] ?? "";
  const dry = new URL(`http://unit${one.path}`).searchParams.get("dryRun") === "true";

  if (one.method === "GET" && path === `/rooms/${ROOM}`) return answer({ id: ROOM, title: null, privateOf: null, sealed: false });
  if (one.method === "GET" && /^\/accounts\/\d+\/rooms$/.test(path)) return answer({ rooms: [] });
  // The administrator leads the room, so he governs it.
  if (one.method === "GET" && path === `/rooms/${ROOM}/leaders`) return answer({ room: ROOM, leaders: [ADMINISTRATOR], units: [] });
  if (one.method === "DELETE" && path === `/rooms/${ROOM}`) return answer(dry ? preview : removal, dry ? 200 : removalStatus);

  return answer({ code: "failed", error: "Not served here." }, 500);
});

standIn("AGENCY", () => answer({ items: [] }));

standIn("WEB_SERVER", (one) => {
  const user = one.path.match(/^\/users\/(\d+)$/)?.[1];

  if (user !== undefined) return answer({ user, name: `account-${user}`, administrator: user === String(ADMINISTRATOR), senders: [] });

  return answer({ code: "failed", error: "Not served here." }, 500);
});

const globals: Record<string, unknown> = globalThis;

globalsRestoredAfter(["requireUserSession", "signedInUser"]);
globals.requireUserSession = async () => ({ user: { name: "boss", id: ADMINISTRATOR }, sid: "bmo.sid=boss", administrator: true });
globals.signedInUser = (await import("../../../apps/web/server/utils/accounts")).signedInUser;

const shown = await routeOf<RoomRemovalPreview>(import("../../../apps/web/server/api/rooms/[chatId]/remove.get"));
const taken = await routeOf<RoomRemovalAnswer>(import("../../../apps/web/server/api/rooms/[chatId]/remove.post"));

const roomOnly = { params: { chatId: String(ROOM) }, context: { readableRooms: new Set([ROOM]) } };

describe("the preview's warnings", () => {
  test("are read from `warned`, each said in the pack's sentence for its code, the answerers and road codes said by none", async () => {
    preview = {
      goes: [],
      stays: [],
      pictures: [],
      folders: [],
      warned: [
        { code: "answerers", names: ["agent-a", "agent-b"] },
        { code: "road", road: "telegram" },
        { code: "private", user: "7" },
        { code: "code-z", sentence: ENGLISH }
      ],
      warns: []
    };

    const read = await asked(shown, roomOnly);

    expect(read.answer?.warnings).toEqual([
      wording("room.label.removal_warning_private", { user: "7" }),
      wording("room.label.removal_warning_other")
    ]);
    expect(JSON.stringify(read.answer)).not.toContain(ENGLISH);
  });
});

describe("what the removal could not take", () => {
  test("is said by its path in the pack's sentence for its kind, never the receiver's reason", async () => {
    removal = {
      taken: [],
      cleared: [],
      pictures: [],
      folders: [],
      holders: [],
      couldNot: [
        { kind: "outside-data-root", path: "/elsewhere/room.jpg" },
        { kind: "not-removed", path: "images/-31", reason: ENGLISH },
        { kind: "kind-z", path: "x", reason: ENGLISH }
      ]
    };

    const read = await asked(taken, roomOnly);

    expect(read.answer?.left).toEqual([
      wording("room.label.removal_left_outside", { path: "/elsewhere/room.jpg" }),
      wording("room.label.removal_left_not_removed", { path: "images/-31" }),
      wording("room.label.removal_left_other")
    ]);
    expect(JSON.stringify(read.answer)).not.toContain(ENGLISH);
  });
});

describe("a supervisor's default room", () => {
  test("is refused in the preview and the removal, each in the pack's sentence and never the receiver's English", async () => {
    preview = { refused: "own-room", goes: [], stays: [], pictures: [], folders: [], warned: [], warns: [] };

    const read = await asked(shown, roomOnly);

    expect(read.answer?.refused).toBe(wording("room.error.removal_own_room"));
    expect(read.answer?.refused).not.toBe(wording("room.error.receiver_conflict"));

    removal = { code: "own-room", error: ENGLISH };
    removalStatus = 409;

    const refused = await asked(taken, roomOnly);

    expect({ status: refused.status, message: refused.message }).toEqual({ status: 409, message: wording("room.error.removal_own_room") });
    expect(refused.message).not.toContain(ENGLISH);
    removalStatus = 200;
  });

  test("leaves a room the receiver refuses nothing as no refusal", async () => {
    preview = { refused: null, goes: [], stays: [], pictures: [], folders: [], warned: [], warns: [] };

    expect((await asked(shown, roomOnly)).answer?.refused).toBeNull();
  });
});

describe("a room a unit holds", () => {
  test("is refused in the preview and the removal, each in the pack's sentence and never the receiver's English", async () => {
    preview = { refused: "held-room", goes: [], stays: [], pictures: [], folders: [], warned: [], warns: [] };

    const read = await asked(shown, roomOnly);

    expect(read.answer?.refused).toBe(wording("room.error.removal_held_room"));
    expect(read.answer?.refused).not.toBe(wording("room.error.receiver_conflict"));

    removal = { code: "held-room", error: ENGLISH };
    removalStatus = 409;

    const refused = await asked(taken, roomOnly);

    expect({ status: refused.status, message: refused.message }).toEqual({ status: 409, message: wording("room.error.removal_held_room") });
    expect(refused.message).not.toContain(ENGLISH);
    removalStatus = 200;
  });
});
