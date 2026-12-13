import { afterAll, beforeEach, describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../../support/globals";

import { standInAccountService } from "../../support/account-service";
import { standInHandler } from "../../support/route-handler";
import { answer, standIn } from "../../support/units";
import { scratchWebDatabase } from "../../support/web-database";

// Room reach reads the rooms an account left from the console's own tables (docs/web.md, 「Access」).
await scratchWebDatabase();

// Whose profile pictures a reader sees (docs/web.md, 「Profile photos」): the rooms they read and the people they
// share one of those rooms with and their own identities, and nothing of another company, the administrator judged
// alike; and the faces of the chat agents they see, answered by name, a number an agent speaks under wearing none. Two companies stand: in A the member (60) and a colleague (62), with the member's
// own BMO's private room and a group room both are members of, led by the member's BMO; in B another person (61) with
// their own BMO's private room. A room added and led by no account, nobody's, holds a person linked to no account, and
// another such person stands in no room. The receiver keeps a picture of every room and every person; the
// administrator's BMO speaks in both private rooms, and an agent of B's unit, filed under the unit and no account,
// speaks in the other person's room.

const MEMBER = 60;
const COLLEAGUE = 62;
const STRANGER = 61;
// A head of the unit the other person stands in, who shares no room with them.
const HEAD = 63;
const STRANGERS_UNIT = 7;
const MEMBERS_ROOM = -9_000_000_000_124;
const GROUP = -9_000_000_000_300;
const STRANGERS_ROOM = -9_000_000_000_200;
const UNLED_ROOM = -9_000_000_000_400;
// The person numbers each identity and agent speaks under.
const MEMBERS_SENDER = 600;
const MEMBERS_OTHER_SENDER = 601;
const COLLEAGUES_SENDER = 620;
const STRANGERS_SENDER = 610;
const BOSS_BMO = 900;
const MEMBERS_BMO = 960;
const STRANGERS_BMO = 961;
// People linked to no account: one who has stood in the unled room, one who stands in no room.
const NOBODYS_SENDER = 700;
const NOBODYS_LONE = 701;
// An account the colleague met through one number only: the photo it registered is worn under every number it holds,
// and chat services handed in pictures under its second and third, neither of which the reader shares a room by
// (docs/web.md, 「Profile photos」).
const WIDENER = 64;
const WIDENERS_SENDER = 640;
// The widener's lowest number, which the one address of their photo names.
const WIDENERS_FACE = 639;
const WIDENERS_MESSENGER = 642;
const WIDENERS_ROOM = -9_000_000_000_600;
// A one-to-one of the colleague with a person who has said nothing in it, which the receiver says is between the two.
const SILENT = 750;
const PAIR_ROOM = -9_000_000_000_700;

// A photo registered with the account service: every console user's here.
const photo = (setAt: number) => ({ setAt, type: "image/png", bytes: new Uint8Array([1]) });

const service = standInAccountService({
  users: [
    { id: 1, name: "boss", administrator: true },
    { id: MEMBER, name: "member", senders: [MEMBERS_SENDER, MEMBERS_OTHER_SENDER], picture: photo(1) },
    { id: STRANGER, name: "stranger", senders: [STRANGERS_SENDER], picture: photo(2) },
    { id: COLLEAGUE, name: "colleague", senders: [COLLEAGUES_SENDER], picture: photo(3) },
    { id: WIDENER, name: "widener", senders: [WIDENERS_SENDER, WIDENERS_FACE, WIDENERS_MESSENGER], picture: photo(4) },
    { id: HEAD, name: "head" }
  ],
  units: { [STRANGER]: STRANGERS_UNIT },
  heads: { [HEAD]: [STRANGERS_UNIT] }
});

const rooms = [
  { id: MEMBERS_ROOM, senders: [MEMBERS_SENDER, MEMBERS_BMO, BOSS_BMO], privateOf: MEMBER, added: false, leaders: [MEMBER] },
  // The colleague was let in and has said nothing yet. The room was added, and an account leads it.
  { id: GROUP, senders: [MEMBERS_SENDER], privateOf: null, added: true, leaders: [MEMBER] },
  { id: STRANGERS_ROOM, senders: [STRANGERS_SENDER, STRANGERS_BMO, BOSS_BMO], privateOf: STRANGER, added: false, leaders: [STRANGER] },
  { id: UNLED_ROOM, senders: [NOBODYS_SENDER, BOSS_BMO], privateOf: null, added: true, leaders: [] },
  // The widener's number stood in a room the colleague leads, and the colleague was never told of the account.
  { id: WIDENERS_ROOM, senders: [WIDENERS_SENDER, COLLEAGUES_SENDER], privateOf: null, added: true, leaders: [COLLEAGUE], pair: null },
  { id: PAIR_ROOM, senders: [COLLEAGUES_SENDER], privateOf: null, added: true, leaders: [COLLEAGUE], pair: [COLLEAGUES_SENDER, SILENT] }
];
const accounts = new Map<number, number[]>([
  [MEMBERS_ROOM, [MEMBER]],
  [GROUP, [MEMBER, COLLEAGUE]],
  [STRANGERS_ROOM, [STRANGER]],
  [WIDENERS_ROOM, [COLLEAGUE]],
  [PAIR_ROOM, [COLLEAGUE]]
]);
const numbers: Record<string, number> = { bmo: BOSS_BMO, u60: MEMBERS_BMO, u61: STRANGERS_BMO };
// The pictures set in the console on the receiver: every agent's, since an agent wears no other (docs/web.md, 「Profile
// photos」). A console user's is the account service's, and what the receiver keeps under their numbers is a chat
// service's.
const SET = new Set([BOSS_BMO, MEMBERS_BMO, STRANGERS_BMO]);
const pictures = [
  ...rooms.map((room) => ({ kind: "room", id: room.id })),
  ...[MEMBERS_SENDER, MEMBERS_OTHER_SENDER, COLLEAGUES_SENDER, STRANGERS_SENDER, BOSS_BMO, MEMBERS_BMO, STRANGERS_BMO, NOBODYS_SENDER, NOBODYS_LONE, SILENT, WIDENERS_SENDER, WIDENERS_FACE, WIDENERS_MESSENGER].map((id) => ({
    kind: "person",
    id
  }))
].map((picture, at) => ({ ...picture, takenAt: at + 1, set: SET.has(picture.id) }));

const receiver = standIn("RECEIVER", (asked) => {
  const path = asked.path.split("?")[0]!;
  const membership = path.match(/^\/accounts\/(\d+)\/rooms$/);
  const members = path.match(/^\/rooms\/(-?\d+)\/accounts$/);
  const ownNumber = path.match(/^\/rooms\/(-?\d+)\/own-number$/);
  const leaders = path.match(/^\/rooms\/(-?\d+)\/leaders$/);

  if (path === "/avatars") return answer({ items: pictures, more: false });
  if (/^\/people\/\d+\/avatar$/.test(path)) return new Response(new Uint8Array([7]), { headers: { "content-type": "image/png" } });
  const view = (room: (typeof rooms)[number]) => ({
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
    sealed: false,
    pair: room.pair ?? null
  });
  const read = rooms.find((room) => path === `/rooms/${room.id}`);

  if (path === "/rooms") return answer({ items: rooms.map(view), more: false });
  if (read !== undefined) return answer(view(read));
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
      // The administrator's own BMO, which the agency files under his account.
      { name: "bmo", label: "BMO", ownerAccount: 1 },
      { name: "u60", label: "member's BMO", ownerAccount: MEMBER },
      { name: "u61", label: "stranger's BMO", ownerAccount: STRANGER }
    ]
  });
});

process.env.WEB_SERVER_ADDRESS = service.address;
process.env.WEB_SERVER_TOKEN = service.token;
process.env.RECEIVER_TOKEN = "the receiver's token";

const globals: Record<string, unknown> = globalThis;
let session: Record<string, unknown> = {};

globalsRestoredAfter([
  "createError",
  "fail",
  "getRouterParam",
  "getQuery",
  "setResponseHeaders",
  "requireUserSession",
  "signedInUser",
  "defineEventHandler",
  "avatarReach",
  "reaches",
  "avatarFaces",
  "readableRooms"
]);
globals.requireUserSession = async () => session;
globals.createError = (error: { statusCode: number; statusMessage?: string }) => Object.assign(new Error(error.statusMessage), error);
globals.fail = (statusCode: number, message: string) => Object.assign(new Error(message), { statusCode });
globals.getRouterParam = (event: { context: { params: Record<string, string> } }, name: string) => event.context.params[name];
globals.defineEventHandler = (handler: unknown) => handler;
globals.getQuery = () => ({});
globals.setResponseHeaders = () => {};
globals.signedInUser = (await import("../../../apps/web/server/utils/accounts")).signedInUser;

const reach = await import("../../../apps/web/server/utils/avatar-reach");
const { agentsSeenBy } = await import("../../../apps/web/server/utils/agent-faces");
const { agentNumbers } = await import("../../../apps/web/server/utils/agent-numbers");
const { readableRooms, roomsReadBy } = await import("../../../apps/web/server/utils/room-reach");
const { avatarFaces } = await import("../../../apps/web/server/utils/avatar-faces");

globals.avatarReach = reach.avatarReach;
globals.reaches = reach.reaches;
globals.avatarFaces = avatarFaces;
globals.readableRooms = readableRooms;

const listed = standInHandler((await import("../../../apps/web/server/api/avatars.get")).default);
const one = standInHandler((await import("../../../apps/web/server/api/avatars/[kind]/[id].get")).default);
const agentFace = standInHandler((await import("../../../apps/web/server/api/agent-faces/[name].get")).default);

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

  test("are those of the rooms they read and the people they share them with, and none of another company", async () => {
    expect(await subjects()).toEqual(
      [
        // The member's private room, which the console set no picture for, stands as its agent: no picture of it.
        `room ${GROUP}`,
        `person ${MEMBERS_SENDER}`,
        `person ${MEMBERS_OTHER_SENDER}`,
        // A member let into a shared room is seen before saying anything.
        `person ${COLLEAGUES_SENDER}`
      ].sort()
    );
  });

  test("leave another company's person, room and BMO answering as if they did not stand", async () => {
    expect(await status("room", STRANGERS_ROOM)).toBe(404);
    expect(await status("person", STRANGERS_SENDER)).toBe(404);
    expect(await status("person", STRANGERS_BMO)).toBe(404);
  });

});

describe("the profile pictures a head of a unit sees", () => {
  beforeEach(() => {
    signedAs(HEAD, "head");
  });

  test("hold nothing of a person of the unit", async () => {
    expect(await subjects()).toEqual([]);
    expect(await status("person", STRANGERS_SENDER)).toBe(404);
    expect(await status("room", STRANGERS_ROOM)).toBe(404);
  });
});

describe("the profile pictures the administrator sees", () => {
  beforeEach(() => {
    signedAs(1, "boss", true);
  });

  test("are judged as anyone's: nothing of an unled room or a person of no account", async () => {
    expect(await subjects()).toEqual([]);
  });

  test("asked one by one, hold no person of no account and no account's room, person or BMO", async () => {
    const sees = async (kind: "room" | "person", id: number) => await reach.seesAvatar(event() as never, kind, id);

    expect([
      await sees("person", NOBODYS_LONE),
      await sees("person", NOBODYS_SENDER),
      await sees("room", UNLED_ROOM),
      await sees("room", GROUP),
      await sees("person", COLLEAGUES_SENDER),
      await sees("person", MEMBERS_BMO)
    ]).toEqual([false, false, false, false, false, false]);
  });
});

describe("the face of an account a reader met through one number", () => {
  beforeEach(() => {
    signedAs(COLLEAGUE, "colleague");
  });

  test("is worn by the number they share, its one address naming the account's lowest number", async () => {
    const refs = await listed(event());
    const worn = refs.find((ref) => ref.kind === "person" && ref.id === WIDENERS_SENDER);

    expect(worn?.url).toBe(`/api/avatars/person/${WIDENERS_FACE}?v=4`);
  });

  test("is answered under every number of that account, each serving the one photo, and nothing of another account", async () => {
    const sees = async (kind: "room" | "person", id: number) => await reach.seesAvatar(event() as never, kind, id);

    expect([
      await sees("person", WIDENERS_SENDER),
      await sees("person", WIDENERS_FACE),
      await sees("person", WIDENERS_MESSENGER),
      // Another account's person, unshared, stays out of reach.
      await sees("person", STRANGERS_SENDER)
    ]).toEqual([true, true, true, false]);
  });

  test("leaves the account's other number out of the list, which holds only what the reader shares", async () => {
    expect(await subjects()).toEqual(
      [`room ${GROUP}`, `room ${WIDENERS_ROOM}`, `room ${PAIR_ROOM}`, `person ${SILENT}`, `person ${COLLEAGUES_SENDER}`, `person ${MEMBERS_SENDER}`, `person ${MEMBERS_OTHER_SENDER}`, `person ${WIDENERS_SENDER}`].sort()
    );
  });
});

describe("the person a one-to-one is with", () => {
  test("is seen by the reader the receiver says it is between, though they never spoke in it", async () => {
    signedAs(COLLEAGUE, "colleague");

    expect(await status("person", SILENT)).toBe(200);
  });

  test("is not seen by a reader who holds neither of the two", async () => {
    signedAs(MEMBER, "member");

    expect(await status("person", SILENT)).toBe(404);
  });
});

describe("the chat agents whose faces a reader sees", () => {
  const seen = async (id: number, name: string, administrator = false) => {
    const signed = { id, name, administrator };
    const rooms = await roomsReadBy(signed);

    return [...(await agentsSeenBy(signed, rooms, await agentNumbers()))].sort();
  };

  test("are a member's own and any other account's that spoke in a room they read, and none of another company", async () => {
    expect(await seen(MEMBER, "member")).toEqual(["bmo", "u60"]);
  });

  test("hold an agent filed under a person of a unit the reader heads", async () => {
    expect(await seen(HEAD, "head")).toEqual(["u61"]);
  });

  test("are every agent filed under an account for the administrator", async () => {
    expect(await seen(1, "boss", true)).toEqual(["bmo", "u60", "u61"]);
  });
});

describe("an agent's picture asked by its name", () => {
  beforeEach(() => {
    signedAs(MEMBER, "member");
    receiver.asked.length = 0;
  });

  const pictureAsks = () => receiver.asked.map((asked) => asked.path.split("?")[0]).filter((path) => path?.startsWith("/people/"));

  test("is the picture set for the agent, served to a reader who sees it", async () => {
    const served = (await agentFace(event({ name: "u60" }))) as Uint8Array;

    expect([...served]).toEqual([7]);
    expect(pictureAsks()).toEqual([`/people/${MEMBERS_BMO}/avatar`]);
  });

  test("answers another company's agent as if it did not stand, asking the receiver for nothing of it", async () => {
    const status = await agentFace(event({ name: "u61" })).then(
      () => 200,
      (error: { statusCode?: number }) => error.statusCode ?? 500
    );

    expect(status).toBe(404);
    expect(pictureAsks()).toEqual([]);
  });
});
