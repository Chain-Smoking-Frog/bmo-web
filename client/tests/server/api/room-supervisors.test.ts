import { describe, expect, test } from "bun:test";

import { createError } from "h3";

import { wording } from "../../../apps/web/shared/wording";
import { asked, readingIn, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { RoomNamedSupervisors, RoomSupervisorAnswering, RoomSupervisorOwnSession, RoomSupervisorsView } from "../../../apps/web/shared/types";

// A room's supervisors: read off the room as the receiver holds it, with the ones it may still be told to call —
// every supervisor the agency registers less the agents already standing in the room — with why one whose own account
// is not in the room cannot answer it in the owner's account, where it cannot, and written whole as the
// administrator's account, the receiver's own name order answered back; an empty list is the setting left unset, and
// a name the agency does not register is said by the pack's sentence for the receiver's code.

const globals: Record<string, unknown> = globalThis;

let named = ["agent-a"];
// The room's own setting, and agent-d's choice of a session of its own there.
let roomOwnProgram = false;
let agentDOwnProgram = false;
// The voice the receiver names for the room's named supervisors: the owner's account, or the record's in a room on the
// record alone.
let namedVoice = "owner-account";
// Why the named supervisors have no voice, where the receiver says they have none.
let namedVoiceless: string | undefined;
let ownerVoice: { code: string; provider: string; label: string; reason: string | null } | null = null;

const agency = standIn("AGENCY", (one) =>
  one.path === "/supervisors?bound=all"
    ? answer({
        items: [
          { name: "agent-a", label: "Agent A", ownerAccount: 1 },
          { name: "agent-b", label: null, ownerAccount: 2 },
          { name: "agent-c", label: "Agent C", ownerAccount: null },
          { name: "agent-d", label: "Agent D", ownerAccount: null },
          { name: "agent-e", label: "Agent E", ownerAccount: 1, boundRoom: -7 }
        ],
        more: false
      })
    : answer({ code: "not-found", error: "no such route" }, 404)
);

const receiver = standIn("RECEIVER", (one) => {
  const path = one.path.split("?")[0] ?? "";

  // No room here is anyone's private room; a private room's refusal stands in room-private.test.ts.
  if (/^\/rooms\/-?\d+$/.test(path)) return answer({ id: Number(path.split("/")[2]), title: null, privateOf: null, supervisors: named, ownProgram: roomOwnProgram });

  // The supervisors standing in the room: the one it names, in the owner's account, and one by its own account, off.
  if (path === "/rooms/-7/answerers") {
    return answer({
      default: "agent-a",
      voice: "agent-a",
      items: [
        ...named.map((name) => ({ agentName: name, defaultAnswerer: name === "agent-a", named: true, byAccount: false, on: true, voice: namedVoice, voiceless: namedVoiceless })),
        { agentName: "agent-d", defaultAnswerer: false, named: false, byAccount: true, on: false, voice: "own-account", ownProgram: agentDOwnProgram }
      ],
      more: false,
      ownerVoice
    });
  }

  const own = path.match(/^\/rooms\/-7\/supervisors\/([^/]+)\/own-program$/)?.[1];

  if (own !== undefined && one.method === "PUT") return answer({ agentName: own, ownProgram: one.body?.ownProgram === true });

  if (path === "/rooms/-7/supervisors/agent-d/answering" && one.method === "PUT") {
    return answer({ agentName: "agent-d", on: one.body?.on === true });
  }

  if (path === "/rooms/-7/supervisors" && one.method === "PUT") {
    const names = (one.body?.supervisors as string[]) ?? [];

    if (names.includes("agent-x")) return answer({ code: "unknown-supervisor", error: "no such supervisor", supervisor: "agent-x" }, 404);

    named = [...names].sort();

    return answer({ supervisors: named });
  }

  return answer({ code: "no-route", error: "Not served here." }, 404);
});

const read = readingIn([-7], await routeOf<RoomSupervisorsView>(import("../../../apps/web/server/api/rooms/[chatId]/supervisors.get")));
const ownSession = readingIn([-7], await routeOf<RoomSupervisorOwnSession>(import("../../../apps/web/server/api/rooms/[chatId]/supervisors/[name]/own-session.put")));
const write = readingIn([-7], await routeOf<RoomNamedSupervisors>(import("../../../apps/web/server/api/rooms/[chatId]/supervisors.put")));
const answering = readingIn([-7], await routeOf<RoomSupervisorAnswering>(import("../../../apps/web/server/api/rooms/[chatId]/supervisors/[name]/answering.put")));

describe("a room's supervisors", () => {
  test("reads the list the room names off the room itself", async () => {
    receiver.asked.length = 0;

    expect((await asked(read, { params: { chatId: "-7" } })).answer?.supervisors).toEqual(["agent-a"]);
  });

  test("offers every registered supervisor less the agents standing in the room, each by its label", async () => {
    named = ["agent-a"];
    agency.asked.length = 0;

    // agent-a is named and agent-d stands by its own account, so neither is offered; agent-b carries no label and is
    // offered by its name.
    expect((await asked(read, { params: { chatId: "-7" } })).answer?.candidates).toEqual([
      { name: "agent-b", label: "agent-b" },
      { name: "agent-c", label: "Agent C" }
    ]);
    expect(agency.asked.map((one) => one.path)).toEqual(["/supervisors?bound=all"]);
  });

  test("says why the owner's account cannot answer the room, by the chat service's name, and nothing where it can", async () => {
    ownerVoice = null;
    expect((await asked(read, { params: { chatId: "-7" } })).answer?.ownerVoice).toBeNull();

    ownerVoice = { code: "owner-voice-inactive", provider: "service-a", label: "Service A", reason: "not signed in" };
    expect((await asked(read, { params: { chatId: "-7" } })).answer?.ownerVoice).toEqual({
      why: "service-down",
      service: wording("room.label.road_other", { key: "service-a" })
    });

    ownerVoice = { code: "room-read-only", provider: "service-a", label: "Service A", reason: null };
    expect((await asked(read, { params: { chatId: "-7" } })).answer?.ownerVoice?.why).toBe("read-only");

    ownerVoice = { code: "avatar-off", provider: "service-a", label: "Service A", reason: null };
    expect((await asked(read, { params: { chatId: "-7" } })).answer?.ownerVoice).toEqual({
      why: "avatar-off",
      service: wording("room.label.road_other", { key: "service-a" })
    });
    ownerVoice = null;
  });

  test("says a supervisor with no voice because the avatar mode is off, and none where it has one", async () => {
    namedVoice = "none";
    namedVoiceless = "avatar-off";
    expect((await asked(read, { params: { chatId: "-7" } })).answer?.standing[0]).toMatchObject({ voice: "none", voiceless: "avatar-off" });

    namedVoice = "owner-account";
    namedVoiceless = undefined;
    expect((await asked(read, { params: { chatId: "-7" } })).answer?.standing[0]).toMatchObject({ voice: "owner-account", voiceless: null });
  });

  test("says a supervisor of a room on the record alone answers as itself", async () => {
    namedVoice = "record";
    expect((await asked(read, { params: { chatId: "-7" } })).answer?.standing[0]?.voice).toBe("record");
    namedVoice = "owner-account";
  });

  test("stands every supervisor in the room with how it stands and the account it answers in, each by its label", async () => {
    named = ["agent-a"];

    expect((await asked(read, { params: { chatId: "-7" } })).answer?.standing).toEqual([
      { name: "agent-a", label: "Agent A", named: true, byAccount: false, on: true, voice: "owner-account", voiceless: null, ownSession: false, mayOwnSession: true },
      { name: "agent-d", label: "Agent D", named: false, byAccount: true, on: false, voice: "own-account", voiceless: null, ownSession: false, mayOwnSession: true }
    ]);
  });

  test("says which supervisors keep their own session, and what one let in starts with by the room's own setting", async () => {
    agentDOwnProgram = true;
    roomOwnProgram = true;

    const view = (await asked(read, { params: { chatId: "-7" } })).answer;

    expect(view?.standing.map((one) => one.ownSession)).toEqual([false, true]);
    expect(view?.ownSession).toBe(true);
    agentDOwnProgram = false;
    roomOwnProgram = false;
  });

  test("keeps a supervisor's own session for the administrator and its own account, and for nobody else", async () => {
    const signedInUser = globals.signedInUser;
    const turn = async (id: number, administrator: boolean, name: string) => {
      globals.signedInUser = async () => ({ id, name: "tester", administrator });
      receiver.asked.length = 0;

      return await asked(ownSession, { params: { chatId: "-7", name }, body: { on: true } });
    };
    const written = () => receiver.asked.filter((one) => one.method === "PUT").map((one) => [one.path, one.body]);

    try {
      expect((await turn(2, false, "agent-b")).answer).toEqual({ name: "agent-b", on: true });
      expect(written()).toEqual([["/rooms/-7/supervisors/agent-b/own-program?account=2", { ownProgram: true }]]);

      expect((await turn(1, true, "agent-b")).answer).toEqual({ name: "agent-b", on: true });
      expect(written()).toEqual([["/rooms/-7/supervisors/agent-b/own-program?account=1", { ownProgram: true }]]);

      for (const name of ["agent-a", "agent-c"]) {
        expect((await turn(2, false, name)).status).toBe(403);
        expect(written()).toEqual([]);
      }
    } finally {
      globals.signedInUser = signedInUser;
    }
  });

  test("writes the own session of a supervisor being let in before the names, and refuses a choice that is no switch", async () => {
    receiver.asked.length = 0;

    await asked(write, { params: { chatId: "-7" }, body: { supervisors: ["agent-a", "agent-b"], ownSessions: { "agent-b": true } } });
    expect(receiver.asked.filter((one) => one.method === "PUT").map((one) => [one.path, one.body])).toEqual([
      ["/rooms/-7/supervisors/agent-b/own-program?account=1", { ownProgram: true }],
      ["/rooms/-7/supervisors", { supervisors: ["agent-a", "agent-b"], account: 1 }]
    ]);

    receiver.asked.length = 0;
    expect((await asked(write, { params: { chatId: "-7" }, body: { supervisors: ["agent-a"], ownSessions: { "agent-a": "yes" } } })).status).toBe(400);
    expect(receiver.asked).toEqual([]);
  });

  test("names a supervisor of one room where it stands and offers it nowhere", async () => {
    named = ["agent-e"];

    const view = (await asked(read, { params: { chatId: "-7" } })).answer;

    expect(view?.standing[0]).toMatchObject({ name: "agent-e", label: "Agent E" });
    expect(view?.candidates.map((one) => one.name)).not.toContain("agent-e");

    named = [];
    expect((await asked(read, { params: { chatId: "-7" } })).answer?.candidates.map((one) => one.name)).not.toContain("agent-e");
    named = ["agent-a"];
  });

  test("turns a supervisor on in the room as the administrator's account, answering as the receiver holds it", async () => {
    receiver.asked.length = 0;

    const turned = await asked(answering, { params: { chatId: "-7", name: "agent-d" }, body: { on: true } });

    expect(turned.answer).toEqual({ name: "agent-d", on: true });
    expect(receiver.asked.at(-1)?.path).toBe("/rooms/-7/supervisors/agent-d/answering?account=1");
    expect(receiver.asked.at(-1)?.body).toEqual({ on: true });
  });

  test("refuses a switch that names no state and never reaches the receiver", async () => {
    receiver.asked.length = 0;

    expect((await asked(answering, { params: { chatId: "-7", name: "agent-d" }, body: {} })).status).toBe(400);
    expect(receiver.asked).toEqual([]);
  });

  test("writes the whole list as the administrator's account, with no name asked on the road", async () => {
    receiver.asked.length = 0;

    expect((await asked(write, { params: { chatId: "-7" }, body: { supervisors: ["agent-b", "agent-a"] } })).answer).toEqual({ supervisors: ["agent-a", "agent-b"] });
    expect(receiver.asked.filter((one) => one.method === "PUT").map((one) => [one.path, one.body])).toEqual([["/rooms/-7/supervisors", { supervisors: ["agent-b", "agent-a"], account: 1 }]]);
  });

  test("answers the list the receiver now holds, and an empty one leaves the setting unset", async () => {
    expect((await asked(write, { params: { chatId: "-7" }, body: { supervisors: [] } })).answer).toEqual({ supervisors: [] });

    named = ["agent-a"];
  });

  test("refuses a body that names no list of names and never reaches the receiver", async () => {
    receiver.asked.length = 0;

    for (const body of [{ supervisors: "agent-a" }, { supervisors: ["agent-a", 7] }, {}, null]) {
      expect(await asked(write, { params: { chatId: "-7" }, body })).toMatchObject({ status: 400, message: wording("room.error.supervisors_save_failed") });
    }

    expect(receiver.asked).toEqual([]);
  });

  test("says the receiver's refusal of an unregistered name by the pack's sentence for its code", async () => {
    expect(await asked(write, { params: { chatId: "-7" }, body: { supervisors: ["agent-x"] } })).toMatchObject({
      status: 404,
      message: wording("agents.error.supervisor_unknown", { supervisor: "agent-x" })
    });
  });

  test("is the administrator's alone, both ways", async () => {
    const administrator = globals.requireAdministrator;

    globals.requireAdministrator = async () => {
      throw createError({ statusCode: 403, statusMessage: "Forbidden" });
    };

    try {
      receiver.asked.length = 0;
      agency.asked.length = 0;

      expect((await asked(read, { params: { chatId: "-7" } })).status).toBe(403);
      expect((await asked(write, { params: { chatId: "-7" }, body: { supervisors: [] } })).status).toBe(403);
      expect(receiver.asked).toEqual([]);
      expect(agency.asked).toEqual([]);
    } finally {
      globals.requireAdministrator = administrator;
    }
  });
});
