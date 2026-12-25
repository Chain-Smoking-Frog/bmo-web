import { describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn, standInSlot } from "../../support/units";

import type { RoomSessionActs } from "../../../apps/web/shared/types";

// What a room's menu offers of a supervisor's session (docs/web.md, 「A supervisor's session handed over or reset」): the
// two acts stand in a supervisor's default one-to-one room alone, which the receiver names, with the supervisors
// answering it whose session the reader may act on; any other room, and a room the receiver cannot say it of, offers
// none, so the menu offers the clearing of its record or nothing.

const ROOM = -31;
const ADMINISTRATOR = 1;

// The supervisor the receiver names as the room's, as its read answers; a status other than 200 is a read that failed.
let own: { supervisor: string | null } = { supervisor: null };
let ownStatus = 200;
// What the supervisor's row names of its live talk.
let talk: Record<string, string | boolean | number> = {};
// What the receiver says of the room, and the rooms the reader is a member of.
let view: Record<string, unknown> = {};
let joined: number[] = [];

standIn("RECEIVER", (one) => {
  const path = one.path.split("?")[0] ?? "";

  if (one.method === "GET" && path === `/rooms/${ROOM}`) return answer({ id: ROOM, title: null, privateOf: null, sealed: false, ...view });
  if (one.method === "GET" && path === `/accounts/${ADMINISTRATOR}/rooms`) return answer({ rooms: joined });
  if (one.method === "GET" && path === `/rooms/${ROOM}/own-room`) return answer(ownStatus === 200 ? own : { code: "upstream-failed", error: "no" }, ownStatus);
  if (one.method === "GET" && path === `/rooms/${ROOM}/answerers`) {
    return answer({ default: "agent-a", items: [{ agentName: "agent-a", defaultAnswerer: true }], more: false, voice: "agent-a" });
  }

  return answer({ code: "failed", error: "Not served here." }, 500);
});

standInSlot("receiver/speech", () => answer({}));

standIn("AGENCY", (one) => {
  if (one.method === "GET" && one.path.split("?")[0] === "/supervisors") {
    return answer({ items: [{ name: "agent-a", label: "Agent A", ownerAccount: ADMINISTRATOR, sessionScope: "agent", ...talk }], more: false });
  }

  return answer({ code: "failed", error: "Not served here." }, 500);
});

const globals: Record<string, unknown> = globalThis;

globalsRestoredAfter(["requireReadableRoom", "requireUserSession", "signedInUser"]);
globals.requireReadableRoom = async () => undefined;
globals.requireUserSession = async () => ({ user: { name: "boss", id: ADMINISTRATOR }, sid: "bmo.sid=boss", administrator: true });
globals.signedInUser = (await import("../../../apps/web/server/utils/accounts")).signedInUser;

const route = await routeOf<RoomSessionActs>(import("../../../apps/web/server/api/rooms/[chatId]/session-agents.get"));
const roomOnly = { params: { chatId: String(ROOM) }, context: { readableRooms: new Set([ROOM]) } };

describe("a room's session acts", () => {
  test("stand in a default room, with the supervisors answering it whose session the reader may act on", async () => {
    own = { supervisor: "agent-a" };
    ownStatus = 200;

    expect((await asked(route, roomOnly)).answer).toEqual({ ownRoom: true, agents: ["agent-a"], live: false });
  });

  test("offer a live talk once the reader's own supervisor has it on and a voice for it", async () => {
    own = { supervisor: "agent-a" };
    ownStatus = 200;
    talk = { liveOn: true, voice: "voice-a" };

    expect((await asked(route, roomOnly)).answer).toEqual({ ownRoom: true, agents: ["agent-a"], live: true });

    talk = { liveOn: true, liveVoice: 4, liveSilenceMs: 500, livePatienceMs: 3000 };

    expect((await asked(route, roomOnly)).answer).toEqual({ ownRoom: true, agents: ["agent-a"], live: true, liveWaits: { silenceMs: 500, patienceMs: 3000 } });
    talk = {};
  });

  test("stand in no other room", async () => {
    own = { supervisor: null };

    expect((await asked(route, roomOnly)).answer).toEqual({ ownRoom: false, agents: [], live: false });
  });

  test("offer a live talk in a shared room of the reader and one supervisor, to its one person alone", async () => {
    own = { supervisor: null };
    talk = { liveOn: true, voice: "voice-a" };
    view = { personAndSupervisor: true };
    joined = [ROOM];

    expect((await asked(route, roomOnly)).answer).toEqual({ ownRoom: false, agents: [], live: true });

    joined = [];
    expect((await asked(route, roomOnly)).answer).toMatchObject({ live: false });

    joined = [ROOM];
    view = { personAndSupervisor: false };
    expect((await asked(route, roomOnly)).answer).toMatchObject({ live: false });

    view = {};
    expect((await asked(route, roomOnly)).answer).toMatchObject({ live: false });
    talk = {};
  });

  test("stand nowhere the receiver cannot say whether the room is a default room", async () => {
    ownStatus = 502;

    expect((await asked(route, roomOnly)).answer).toEqual({ ownRoom: false, agents: [], live: false });
    ownStatus = 200;
  });
});
