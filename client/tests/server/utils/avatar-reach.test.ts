import { afterAll, beforeEach, describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../../support/globals";

import { standInAccountService } from "../../support/account-service";
import { standInHandler } from "../../support/route-handler";
import { answer, standIn } from "../../support/units";

// Whose profile pictures a reader sees (docs/web.md, 「Profile photos」): the rooms they read and the people they
// share one of those rooms with, their own identities and the chat agents they see, and nothing of another company;
// the administrator judged alike, with the platform's own people besides. Two companies stand: in A the member (60)
// and a colleague (62), with the member's own BMO's private room and a group room both are members of, led by the
// member's BMO; in B another person (61) with their own BMO's private room. The deployment's room, added and
// led by no account, holds a person linked to no account, and another such person stands in no room. The receiver
// keeps a picture of every room and every person; the deployment's BMO speaks in both private rooms, and an agent of
// B's unit, filed under the unit and no account, speaks in the other person's room.

const MEMBER = 60;
const COLLEAGUE = 62;
const STRANGER = 61;
// A head of the unit the other person stands in, who shares no room with them.
const HEAD = 63;
const STRANGERS_UNIT = 7;
const MEMBERS_ROOM = -9_000_000_000_124;
const GROUP = -9_000_000_000_300;
const STRANGERS_ROOM = -9_000_000_000_200;
const DEPLOYMENTS_ROOM = -9_000_000_000_400;
// The person numbers each identity and agent speaks under.
const MEMBERS_SENDER = 600;
const MEMBERS_OTHER_SENDER = 601;
const COLLEAGUES_SENDER = 620;
const STRANGERS_SENDER = 610;
const DEPLOYMENTS_BMO = 900;
const MEMBERS_BMO = 960;
const STRANGERS_BMO = 961;
const STRANGERS_UNITS_AGENT = 962;
// People linked to no account: one who has stood in the deployment's room, one who stands in no room.
const NOBODYS_SENDER = 700;
const NOBODYS_LONE = 701;
// An account the member met through one number only: the photo it set stands under its second number, and a chat
// service's photo under its third, neither of which the reader shares a room by (docs/web.md, 「Profile photos」).
const WIDENER = 64;
const WIDENERS_SENDER = 640;
const WIDENERS_FACE = 641;
const WIDENERS_MESSENGER = 642;
const WIDENERS_ROOM = -9_000_000_000_600;

const service = standInAccountService({
  users: [
    { id: 1, name: "boss", administrator: true },
    { id: MEMBER, name: "member", senders: [MEMBERS_SENDER, MEMBERS_OTHER_SENDER] },
    { id: STRANGER, name: "stranger", senders: [STRANGERS_SENDER] },
    { id: COLLEAGUE, name: "colleague", senders: [COLLEAGUES_SENDER] },
    { id: WIDENER, name: "widener", senders: [WIDENERS_SENDER, WIDENERS_FACE, WIDENERS_MESSENGER] },
    { id: HEAD, name: "head" }
  ],
  units: { [STRANGER]: STRANGERS_UNIT },
  heads: { [HEAD]: [STRANGERS_UNIT] }
});

const rooms = [
  { id: MEMBERS_ROOM, senders: [MEMBERS_SENDER, MEMBERS_BMO, DEPLOYMENTS_BMO], privateOf: MEMBER, added: false, leaders: [MEMBER] },
  // The colleague was let in and has said nothing yet. The room was added, and an account leads it.
  { id: GROUP, senders: [MEMBERS_SENDER], privateOf: null, added: true, leaders: [MEMBER] },
  { id: STRANGERS_ROOM, senders: [STRANGERS_SENDER, STRANGERS_BMO, STRANGERS_UNITS_AGENT, DEPLOYMENTS_BMO], privateOf: STRANGER, added: false, leaders: [STRANGER] },
  { id: DEPLOYMENTS_ROOM, senders: [NOBODYS_SENDER, DEPLOYMENTS_BMO], privateOf: null, added: true, leaders: [] },
  // The widener's number stood in a room the colleague leads, and the colleague was never told of the account.
  { id: WIDENERS_ROOM, senders: [WIDENERS_SENDER, COLLEAGUES_SENDER], privateOf: null, added: true, leaders: [COLLEAGUE] }
];
const accounts = new Map<number, number[]>([
  [MEMBERS_ROOM, [MEMBER]],
  [GROUP, [MEMBER, COLLEAGUE]],
  [STRANGERS_ROOM, [STRANGER]],
  [WIDENERS_ROOM, [COLLEAGUE]]
]);
const numbers: Record<string, number> = { bmo: DEPLOYMENTS_BMO, u60: MEMBERS_BMO, u61: STRANGERS_BMO, "team-b": STRANGERS_UNITS_AGENT };
const pictures = [
  ...rooms.map((room) => ({ kind: "room", id: room.id })),
  ...[MEMBERS_SENDER, MEMBERS_OTHER_SENDER, COLLEAGUES_SENDER, STRANGERS_SENDER, DEPLOYMENTS_BMO, MEMBERS_BMO, STRANGERS_BMO, STRANGERS_UNITS_AGENT, NOBODYS_SENDER, NOBODYS_LONE, WIDENERS_SENDER, WIDENERS_FACE, WIDENERS_MESSENGER].map((id) => ({
    kind: "person",
    id
  }))
].map((picture, at) => ({ ...picture, takenAt: at + 1, set: picture.id === WIDENERS_FACE }));

standIn("RECEIVER", (asked) => {
  const path = asked.path.split("?")[0]!;
  const membership = path.match(/^\/accounts\/(\d+)\/rooms$/);
  const members = path.match(/^\/rooms\/(-?\d+)\/accounts$/);
  const ownNumber = path.match(/^\/rooms\/(-?\d+)\/own-number$/);
  const leaders = path.match(/^\/rooms\/(-?\d+)\/leaders$/);

  if (path === "/avatars") return answer({ items: pictures, more: false });
  if (path === "/rooms") {
    return answer({
      items: rooms.map((room) => ({
        id: room.id,
        title: null,
        messageCount: 1,
        lastMessageAt: 1,
        pinned: false,
        senders: room.senders,
        supervisors: [],
        ownerRoom: false,
        added: room.added,
        listened: false,
        registered: true,
        workRoom: 0,
        privateOf: room.privateOf,
        sealed: false
      })),
      more: false
    });
  }
  if (membership !== null) {
    const account = Number(membership[1]);

    return answer({ rooms: [...accounts].filter(([, held]) => held.includes(account)).map(([room]) => room) });
  }
  if (leaders !== null) return answer({ leaders: rooms.find((room) => room.id === Number(leaders[1]))?.leaders ?? [] });
  if (members !== null) return answer({ accounts: (accounts.get(Number(members[1])) ?? []).map((one) => ({ account: String(one) })) });
  if (ownNumber !== null) {
    const agent = new URL(`http://x${asked.path}`).searchParams.get("agentName") ?? "";

    return answer({ number: numbers[agent] ?? null });
  }

  return answer({ error: "no such route", code: "not-found" }, 404);
});
const agency = standIn("AGENCY", (asked) => {
  if (asked.path.startsWith("/supervisors/")) return answer({ items: [] });

  return answer({
    items: [
      // The platform's own supervisor, which the agency files under the administrator's account.
      { name: "bmo", label: "BMO", ownerAccount: 1 },
      { name: "u60", label: "member's BMO", ownerAccount: MEMBER },
      { name: "u61", label: "stranger's BMO", ownerAccount: STRANGER },
      { name: "team-b", label: "B's team agent", ownerAccount: null, ownerUnit: 5 }
    ]
  });
});

process.env.WEB_SERVER_ADDRESS = service.address;
process.env.WEB_SERVER_TOKEN = service.token;
process.env.RECEIVER_TOKEN = "the receiver's token";

const globals: Record<string, unknown> = globalThis;
let session: Record<string, unknown> = {};

globalsRestoredAfter(["createError", "fail", "getRouterParam", "requireUserSession", "defineEventHandler", "avatarReach", "reaches", "avatarFaces", "readableRooms"]);
globals.requireUserSession = async () => session;
globals.createError = (error: { statusCode: number; statusMessage?: string }) => Object.assign(new Error(error.statusMessage), error);
globals.fail = (statusCode: number, message: string) => Object.assign(new Error(message), { statusCode });
globals.getRouterParam = (event: { context: { params: Record<string, string> } }, name: string) => event.context.params[name];
globals.defineEventHandler = (handler: unknown) => handler;

const reach = await import("../../../apps/web/server/utils/avatar-reach");
const { roomReachChanged, readableRooms } = await import("../../../apps/web/server/utils/room-reach");
const { avatarFaces } = await import("../../../apps/web/server/utils/avatar-faces");

globals.avatarReach = reach.avatarReach;
globals.reaches = reach.reaches;
globals.avatarFaces = avatarFaces;
globals.readableRooms = readableRooms;

const listed = standInHandler((await import("../../../apps/web/server/api/avatars.get")).default);
const one = standInHandler((await import("../../../apps/web/server/api/avatars/[kind]/[id].get")).default);

afterAll(() => {
  service.stop();
  delete process.env.WEB_SERVER_ADDRESS;
});

// A request of its own each time, so nothing one test read is held for another.
const event = (params: Record<string, string> = {}) => ({ context: { params } });
const signedAs = (id: number, name: string, administrator = false) => {
  session = { user: { name, id }, sid: `bmo.sid=${name}`, administrator };
};
const subjects = async () => (await listed(event())).map((ref) => `${ref.kind} ${ref.id}`).sort();
const status = async (kind: string, id: number) =>
  await one(event({ kind, id: String(id) })).then(
    () => 200,
    (error: { statusCode?: number }) => error.statusCode ?? 500
  );

describe("the profile pictures a member sees", () => {
  beforeEach(() => {
    signedAs(MEMBER, "member");
  });

  test("are those of the rooms they read and the people and agents they share them with, and none of another company", async () => {
    expect(await subjects()).toEqual(
      [
        `room ${MEMBERS_ROOM}`,
        `room ${GROUP}`,
        `person ${MEMBERS_SENDER}`,
        `person ${MEMBERS_OTHER_SENDER}`,
        // A member let into a shared room is seen before saying anything.
        `person ${COLLEAGUES_SENDER}`,
        `person ${DEPLOYMENTS_BMO}`,
        `person ${MEMBERS_BMO}`
      ].sort()
    );
  });

  test("leave another company's person, room, BMO and unit's agent answering as if they did not stand", async () => {
    expect(await status("room", STRANGERS_ROOM)).toBe(404);
    expect(await status("person", STRANGERS_SENDER)).toBe(404);
    expect(await status("person", STRANGERS_BMO)).toBe(404);
    expect(await status("person", STRANGERS_UNITS_AGENT)).toBe(404);
  });

});

describe("the profile pictures a head of a unit sees", () => {
  beforeEach(() => {
    signedAs(HEAD, "head");
  });

  test("hold the face of an agent filed under a person of the unit, and nothing else of that person", async () => {
    expect(await subjects()).toEqual([`person ${STRANGERS_BMO}`]);
    expect(await status("person", STRANGERS_SENDER)).toBe(404);
    expect(await status("room", STRANGERS_ROOM)).toBe(404);
  });
});

describe("the profile pictures the administrator sees", () => {
  beforeEach(() => {
    signedAs(1, "boss", true);
  });

  test("are those of the deployment's rooms, its agents and the people linked to no account, and none of an account's", async () => {
    expect(await subjects()).toEqual([`room ${DEPLOYMENTS_ROOM}`, `person ${DEPLOYMENTS_BMO}`, `person ${NOBODYS_SENDER}`, `person ${NOBODYS_LONE}`].sort());
  });

  test("asked one by one, hold a person of no account and no account's room, person or BMO, nor a unit's agent", async () => {
    const sees = async (kind: "room" | "person", id: number) => await reach.seesAvatar(event() as never, kind, id);

    expect([
      await sees("person", NOBODYS_LONE),
      await sees("room", GROUP),
      await sees("person", COLLEAGUES_SENDER),
      await sees("person", MEMBERS_BMO),
      await sees("person", STRANGERS_UNITS_AGENT)
    ]).toEqual([true, false, false, false, false]);
  });

  test("are told of the platform's people once a window for his login, and again once a change of an account's rooms is said", async () => {
    const boss = { name: "boss", id: 1, administrator: true };
    // Moments of the test's own, past any read made on the real clock.
    const start = 10 ** 13;
    const reads = () => agency.asked.filter((one) => one.path === "/supervisors").length;
    const before = reads();

    expect([...(await reach.platformPeopleSeen(boss, [NOBODYS_LONE, MEMBERS_SENDER], start))]).toEqual([NOBODYS_LONE]);
    expect([...(await reach.platformPeopleSeen(boss, [NOBODYS_LONE, MEMBERS_SENDER], start + 29_999))]).toEqual([NOBODYS_LONE]);
    expect(reads() - before).toBe(1);

    await reach.platformPeopleSeen(boss, [NOBODYS_LONE], start + 30_000);
    expect(reads() - before).toBe(2);

    roomReachChanged({ account: MEMBER, room: GROUP, left: false });
    await reach.platformPeopleSeen(boss, [NOBODYS_LONE], start + 30_001);
    expect(reads() - before).toBe(3);
  });
});

describe("the face of an account a reader met through one number", () => {
  beforeEach(() => {
    signedAs(COLLEAGUE, "colleague");
  });

  test("is worn by the number they share, and its address names the number the photo stands under", async () => {
    const refs = await listed(event());
    const worn = refs.find((ref) => ref.kind === "person" && ref.id === WIDENERS_SENDER);

    expect(worn?.url).toContain(`/api/avatars/person/${WIDENERS_FACE}?`);
  });

  test("is answered for the number the photo stands under, and for no other of that account's people", async () => {
    const sees = async (kind: "room" | "person", id: number) => await reach.seesAvatar(event() as never, kind, id);

    expect([
      await sees("person", WIDENERS_SENDER),
      await sees("person", WIDENERS_FACE),
      // A chat service's photo under another number of the account is no face, so it stays out of reach.
      await sees("person", WIDENERS_MESSENGER),
      // Another account's person, unshared, stays out of reach.
      await sees("person", STRANGERS_SENDER)
    ]).toEqual([true, true, false, false]);
  });

  test("leaves the account's other number out of the list, which holds only what the reader shares", async () => {
    expect(await subjects()).toEqual(
      [`room ${GROUP}`, `room ${WIDENERS_ROOM}`, `person ${COLLEAGUES_SENDER}`, `person ${MEMBERS_SENDER}`, `person ${MEMBERS_OTHER_SENDER}`, `person ${WIDENERS_SENDER}`].sort()
    );
  });
});
