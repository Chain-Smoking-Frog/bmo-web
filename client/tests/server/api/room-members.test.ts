import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { globalsRestoredAfter } from "../../support/globals";
import { asked, readingIn, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { RoomMembersView } from "../../../apps/web/shared/types";

// A room's members (docs/web.md, the room screen's members entry), by either road: the receiver's list as the room's
// chat service read it, each member marked with the console account they are only where the account service links
// their person number to a user who may sign in, then the accounts let in in the console that list leaves out; the
// receiver's refusal said by the pack's sentence for its code, and a room no chat service carries, or whose chat
// service lists no members, standing with its accounts alone and saying which.

const ROOM = -7;
const KNOWN = 9_000_000_000_101;
const UNKNOWN = 9_000_000_000_102;
const GRANTED = 9_000_000_000_103;
// A second number the same chat service gives one person.
const SECOND = 9_000_000_000_111;

// The agency registers agent-a under a label and agent-b under none.
let agencyAnswers = true;
standIn("AGENCY", (one) =>
  agencyAnswers && one.path === "/supervisors"
    ? answer({ items: [{ name: "agent-a", label: "Agent A", ownerAccount: 1 }, { name: "agent-b", label: null, ownerAccount: 1 }], more: false })
    : answer({ code: "failed", error: "Not served here." }, 500)
);

const receiver = standIn("RECEIVER", (one) => {
  // The supervisors standing in -12, a room on the record alone: the one it names, and one more it names, turned off.
  if (one.path === "/rooms/-12/answerers") {
    return answer({
      default: "agent-a",
      voice: "agent-a",
      items: [
        { agentName: "agent-a", defaultAnswerer: true, named: true, byAccount: false, on: true, voice: "record" },
        { agentName: "agent-b", defaultAnswerer: false, named: true, byAccount: false, on: false, voice: "record" }
      ],
      more: false,
      ownerVoice: null
    });
  }
  if (one.path === `/rooms/${ROOM}/accounts`) return answer({ accounts: [{ account: "7", addedBy: null, addedAt: 1 }, { account: "12", addedBy: "7", addedAt: 2 }] });
  if (one.path === "/rooms/-16/accounts") return answer({ accounts: [{ account: "7", addedBy: null, addedAt: 1 }] });
  if (one.path === "/rooms/-12/accounts") return answer({ accounts: [{ account: "12", addedBy: null, addedAt: 1 }, { account: "13", addedBy: "12", addedAt: 2 }] });
  if (one.path.endsWith("/accounts")) return answer({ accounts: [] });
  // The chat services each room stands on: -12, -14 and -15 the record alone, as rooms the console made; every other
  // room a messenger carries beside it.
  if (/^\/rooms\/-?\d+\/providers$/.test(one.path)) {
    return answer({ providers: ["/rooms/-12/providers", "/rooms/-14/providers", "/rooms/-15/providers"].includes(one.path) ? ["record"] : ["record", "chat-a"] });
  }
  // Whose private room each room is: -14 is an account's own private room, -15 a sealed one, every other room no one's.
  if (/^\/rooms\/-?\d+$/.test(one.path)) {
    return answer({ id: Number(one.path.split("/")[2]), title: null, privateOf: one.path === "/rooms/-14" ? 12 : null, sealed: one.path === "/rooms/-15" });
  }
  if (["/rooms/-12/members", "/rooms/-14/members", "/rooms/-15/members"].includes(one.path)) return answer({ code: "record-only-room", error: "The room is on the record alone." }, 409);
  if (one.path === `/rooms/${ROOM}/members`) {
    return answer({
      members: [
        { person: KNOWN, name: "member-a", statusMessage: "status-a" },
        { person: UNKNOWN, name: "member-b", statusMessage: null },
        { person: GRANTED, name: "member-c", statusMessage: "" },
        { person: null, name: "member-d", statusMessage: "status-d" },
        { person: KNOWN + 1, name: "", statusMessage: "a row with no name" }
      ]
    });
  }
  if (one.path === "/rooms/-8/members") return answer({ code: "members-unheld", error: "Chat A gave no members of the room." }, 409);
  if (one.path === "/rooms/-9/members") return answer({ code: "members-unlisted", error: "Chat A does not list the members of a room." }, 409);
  if (one.path === "/rooms/-10/members") return answer({ members: [{ person: KNOWN, name: "member-a", statusMessage: null }] });
  // The same person, listed by the chat service under two numbers: the first stands free, the second is held back.
  if (one.path === "/rooms/-16/members") {
    return answer({
      members: [
        { person: KNOWN, name: "member-a", statusMessage: "status-a" },
        { person: SECOND, name: "member-a-elsewhere", statusMessage: null }
      ]
    });
  }
  // The mute of each number the row holds, asked under the reader: the first stands free, the second is held back.
  if (one.path.startsWith("/rooms/-16/members/") && one.path.includes("/mutes")) {
    return answer({ muted: one.path.includes(String(SECOND)), mayWrite: true });
  }

  return answer({ code: "failed", error: "Not served here." }, 500);
});

// The account service links the known member to a user who signs in, and the granted one to a user made by a grant,
// who cannot; user 12 has a person's name and every other user its login alone; a room asked for after that refuses
// the lookup.
let accountsAnswer = true;
const server = standIn("WEB_SERVER", (one) => {
  if (!accountsAnswer) return answer({ code: "database", error: "The database did not answer." }, 500);

  const user = one.path.match(/^\/users\/(\d+)$/)?.[1];

  if (one.path === "/relations/check") return answer({ allowed: (one.body as { subject?: string } | undefined)?.subject === "user:1" });

  // The signed-in login (user 1) is the platform administrator, and may let people in and take them out of every room
  // it asks about, as a room's leader may.
  if (user !== undefined) return answer({ user, name: `account-${user}`, fullName: user === "12" ? "person-12" : "", administrator: user === "1", senders: [] });
  if (one.path === "/checks/entry") return answer({ allowed: true, grant: "bmo_room:0#entry", user: "1" });

  return answer({
    links: [
      { sender: KNOWN, user: "7", signsIn: true },
      { sender: SECOND, user: "7", signsIn: true },
      { sender: GRANTED, user: "8", signsIn: false }
    ].filter((link) => ((one.body?.senders ?? []) as number[]).includes(link.sender))
  });
});

// The signed-in login is read from the session the harness stands, as every route reads it.
const globals: Record<string, unknown> = globalThis;

globalsRestoredAfter(["requireUserSession", "signedInUser"]);
globals.requireUserSession = async () => ({ user: { name: "account-1", id: 1 }, sid: "bmo.sid=1", administrator: true });
globals.signedInUser = (await import("../../../apps/web/server/utils/accounts")).signedInUser;

const read = readingIn([ROOM, -8, -9, -10, -11, -12, -14, -15, -16], await routeOf<RoomMembersView>("../../apps/web/server/api/rooms/[chatId]/members.get"));

describe("a room's members", () => {
  test("stand in the receiver's order with their status lines, a known account marked and everyone else not", async () => {
    server.asked.length = 0;

    expect((await asked(read, { params: { chatId: String(ROOM) } })).answer).toEqual({
      members: [
        { person: KNOWN, name: "member-a", status: "status-a", account: "7", inConsole: true, muted: null },
        { person: UNKNOWN, name: "member-b", status: null, account: null, inConsole: false, muted: null },
        { person: GRANTED, name: "member-c", status: null, account: null, inConsole: false, muted: null },
        { person: null, name: "member-d", status: "status-d", account: null, inConsole: false, muted: null },
        { person: null, name: "person-12", status: null, account: "12", inConsole: true, muted: null }
      ],
      chatMembers: "listed",
      // A messenger carries the room: its people are let in there, never here.
      entry: { letIn: false, takeOut: true, messenger: true, leaves: true },
      mayMute: false,
      supervisors: []
    });
    // One lookup for every member with a number, and none for the member without one or the row with no name; then
    // the name of the one account let in that the chat service does not list. The reader's own standing and entry
    // checks are asked beside them.
    const lookups = server.asked.filter((one) => one.path !== "/users/1" && one.path !== "/relations/check" && one.path !== "/checks/entry");

    expect(lookups.map((one) => [one.method, one.path, one.body])).toEqual([
      ["POST", "/senders/users", { senders: [KNOWN, UNKNOWN, GRANTED] }],
      ["GET", "/users/12", null]
    ]);
  });

  test("of a private room, sealed or not, offer nobody to let in and nobody a leave, the administrator included, since the receiver keeps them as they stand", async () => {
    expect((await asked(read, { params: { chatId: "-14" } })).answer?.entry).toEqual({ letIn: false, takeOut: false, messenger: false, leaves: false });
    expect((await asked(read, { params: { chatId: "-15" } })).answer?.entry).toEqual({ letIn: false, takeOut: false, messenger: false, leaves: false });
  });

  test("of a room no chat service carries are its accounts alone, each by its person's name, its login where none stands, with the supervisors standing in it beside them", async () => {
    expect((await asked(read, { params: { chatId: "-12" } })).answer).toEqual({
      members: [
        { person: null, name: "person-12", status: null, account: "12", inConsole: true, muted: null },
        { person: null, name: "account-13", status: null, account: "13", inConsole: true, muted: null }
      ],
      chatMembers: "no-service",
      entry: { letIn: true, takeOut: true, messenger: false, leaves: true },
      mayMute: false,
      supervisors: [
        { name: "agent-a", label: "Agent A", named: true, byAccount: false, on: true, voice: "record" },
        { name: "agent-b", label: "agent-b", named: true, byAccount: false, on: false, voice: "record" }
      ]
    });
  });

  test("stand the supervisors by their names where the agency does not answer, and none where the receiver does not", async () => {
    agencyAnswers = false;

    try {
      expect((await asked(read, { params: { chatId: "-12" } })).answer?.supervisors.map((one) => one.label)).toEqual(["agent-a", "agent-b"]);
    } finally {
      agencyAnswers = true;
    }
    // The receiver answers no supervisors for this room: the people stand as they are, with none beside them.
    expect((await asked(read, { params: { chatId: "-9" } })).answer?.supervisors).toEqual([]);
  });

  test("of a room whose chat service lists no members are its accounts alone, none here, with no refusal, and a messenger's to let people in", async () => {
    expect((await asked(read, { params: { chatId: "-9" } })).answer).toEqual({ members: [], chatMembers: "unlisted", entry: { letIn: false, takeOut: true, messenger: true, leaves: true }, mayMute: false, supervisors: [] });
  });

  test("say the receiver's refusal by the pack's sentence for its code, and ask the account service nothing", async () => {
    server.asked.length = 0;

    expect(await asked(read, { params: { chatId: "-8" } })).toMatchObject({ status: 409, message: wording("members.error.unheld") });
    expect(await asked(read, { params: { chatId: "-11" } })).toMatchObject({ status: 502, message: wording("room.error.receiver_failed") });
    expect(server.asked).toEqual([]);
  });

  test("stand as no list where the account service cannot say who is a console user", async () => {
    accountsAnswer = false;

    try {
      expect(await asked(read, { params: { chatId: "-10" } })).toMatchObject({ status: 502, message: wording("members.error.accounts_failed") });
    } finally {
      accountsAnswer = true;
    }
    expect(receiver.asked.some((one) => one.path === "/rooms/-10/members")).toBe(true);
  });
});

describe("one account in a room's member list", () => {
  test("stands once, under the first number its chat service listed, with both numbers read for the mute", async () => {
    receiver.asked.length = 0;

    const { answer } = await asked(read, { params: { chatId: "-16" } });

    expect(answer?.members).toEqual([{ person: KNOWN, name: "member-a", status: "status-a", account: "7", inConsole: true, muted: true }]);
    expect(answer?.mayMute).toBe(true);

    // The person is asked under each number the row holds: one of them held back is enough to stand muted.
    const reads = receiver.asked.filter((one) => one.path.includes("/mutes")).map((one) => new URL(`http://x${one.path}`).pathname);

    expect(reads).toEqual([`/rooms/-16/members/${KNOWN}/mutes`, `/rooms/-16/members/${SECOND}/mutes`]);
  });
});
