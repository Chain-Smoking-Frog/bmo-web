import { afterAll, describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../../support/globals";

import { standInAccountService } from "../../support/account-service";
import { ROOM_ID } from "../../support/ids";
import { answer, standIn } from "../../support/units";
import { scratchWebDatabase } from "../../support/web-database";

// The rooms a user reads on the console (docs/web.md, 「Access」), by their account: their console memberships and their
// own BMO's private room, and nothing else, their linked identities reaching no room of their own; the rooms an
// administrator's identities reach are his own, and an open stream of his reads his own and the deployment's again
// (which rooms his reads and lists hold is the administrator's lists' own test). The account service answers the user's
// senders; the receiver answers the rooms with the senders that have stood in each, an account's memberships and a
// room's accounts; the agency answers whose BMO each supervisor is. The rooms an account left stand in a scratch
// database of the console's tables.

const member = 77;
// An account made by an invitation, with no chat service's identity at all, and a colleague it lets in.
const invited = 3;
const colleague = 4;
const PRIVATE = -50;
const GROUP = -51;

// An administrator whose linked identity is the member's.
const linkedBoss = 9;

const service = standInAccountService({
  users: [
    { id: 2, name: "member", senders: [member] },
    { id: invited, name: "invited" },
    { id: colleague, name: "colleague" },
    { id: linkedBoss, name: "linked-boss", administrator: true, senders: [member] }
  ]
});

// The console memberships the receiver holds now, by account, each account's private rooms among them; a test lets a
// person in or takes them out here.
const memberships = new Map<number, number[]>([[invited, [GROUP, PRIVATE]]]);
const roomAccounts = new Map<number, number[]>([[PRIVATE, [invited]]]);

// The receiver's room list: the member has spoken in the room and in -300, someone else in -200, and the
// member's own private room is theirs. The member has spoken too in a sealed room (-310) and in the invited
// account's private room (-320), neither of which is theirs to read. The invited account's memberships hold its BMO's private room and the group
// room it opened.
// Of them -200 alone is the deployment's, the owner having allowed it and no account leading it; the owner allowed
// one room more that an organisation unit leads, as the receiver says. `roomListReads` counts the reads of the room list.
// A read of an account's memberships may be held after it is answered and before the answer goes, as a slow receiver
// holds it; `membershipReads` counts the reads.
const BY_RECEIVER = -401;
let roomListReads = 0;
let held: Promise<void> | null = null;
let membershipReads = 0;

const receiver = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch: async (request) => {
    const path = new URL(request.url).pathname;
    const account = path.match(/^\/accounts\/(\d+)\/rooms$/)?.[1];
    const room = path.match(/^\/rooms\/(-?\d+)\/accounts$/);

    if (path === "/rooms") {
      roomListReads += 1;

      return Response.json({
        items: [ROOM_ID, -300, -200, member, -310, -320, BY_RECEIVER].map((id) => ({
          id,
          title: null,
          messageCount: 1,
          lastMessageAt: 1,
          pinned: false,
          senders: id === -200 || id === BY_RECEIVER ? [5] : [member],
          supervisors: [],
          ownerRoom: id === member,
          added: false,
          listened: id === -200 || id === BY_RECEIVER,
          registered: true,
          workRoom: 0,
          privateOf: id === -320 ? invited : null,
          sealed: id === -310
        })),
        more: false
      });
    }
    if (account !== undefined) {
      const rooms = memberships.get(Number(account)) ?? [];

      membershipReads += 1;
      await held;

      return Response.json({ rooms });
    }
    if (/^\/rooms\/-?\d+\/leaders$/.test(path)) return Response.json(path === `/rooms/${BY_RECEIVER}/leaders` ? { leaders: [], units: [6] } : { leaders: [] });
    if (room !== null) {
      const id = Number(room[1]);
      const held = roomAccounts.get(id) ?? [...memberships].filter(([, rooms]) => rooms.includes(id)).map(([one]) => one);

      return Response.json({ accounts: [...new Set(held)].map((one) => ({ account: String(one) })) });
    }

    return Response.json({ error: "no such route", code: "not-found" }, { status: 404 });
  }
});

standIn("AGENCY", () => answer({ items: [{ name: `u${invited}`, label: "invited's BMO", ownerAccount: invited }] }));

await scratchWebDatabase();

process.env.WEB_SERVER_ADDRESS = service.address;
process.env.WEB_SERVER_TOKEN = service.token;
process.env.RECEIVER_ADDRESS = `http://127.0.0.1:${receiver.port}`;

const globals: Record<string, unknown> = globalThis;
let session: Record<string, unknown> = {};

globalsRestoredAfter(["createError", "fail", "requireUserSession"]);
globals.requireUserSession = async () => session;
globals.createError = (error: { statusCode: number; statusMessage?: string; message?: string }) =>
  Object.assign(new Error(error.statusMessage ?? error.message), error);
globals.fail = (statusCode: number, message: string) => Object.assign(new Error(message), { statusCode });

const { LiveRooms, administratorsRooms, ownRooms, readableRooms, requireReadableRoom, roomReachChanged, roomReachSettled } = await import("../../../apps/web/server/utils/room-reach");

// The addresses are the whole suite's environment, so they go with the stand-ins that answered them.
afterAll(async () => {
  service.stop();
  await receiver.stop(true);
  delete process.env.WEB_SERVER_ADDRESS;
  delete process.env.RECEIVER_ADDRESS;
});

const event = () => ({ context: {} }) as never;
const signedAs = (id: number, name: string) => {
  session = { user: { name, id }, sid: `bmo.sid=${name}`, administrator: false };
};
const read = async () => [...(await readableRooms(event()))].sort((a, b) => a - b);
const status = async (room: number) => await requireReadableRoom(event(), room).then(() => 200, (error: { statusCode: number }) => error.statusCode);

describe("the rooms a user reads on the console", () => {
  test("for a person with a linked messenger identity, are the rooms it has spoken in and its one-to-one, as for anyone", async () => {
    signedAs(2, "member");

    expect(await read()).toEqual([-300, ROOM_ID, member].sort((a, b) => a - b));

    for (const read of [ROOM_ID, member, -300]) {
      expect(await status(read)).toBe(200);
    }

    // Where the identity never spoke, a sealed room, another account's private room and rooms it was never let into
    // stay closed.
    for (const absent of [-200, -310, -320, PRIVATE, GROUP]) {
      expect(await status(absent)).toBe(404);
    }
  });

  test("for an account with no messenger identity, are its own BMO's private room and the group room it opened", async () => {
    signedAs(invited, "invited");

    expect(await read()).toEqual([GROUP, PRIVATE]);
  });

  test("hold no membership of a room since become another account's private room or sealed", async () => {
    signedAs(colleague, "colleague");
    memberships.set(colleague, [GROUP, -310, -320]);

    expect(await read()).toEqual([GROUP]);
    memberships.set(colleague, []);
  });

  test("for a person let in, hold the room, never its opener's private room, and stop holding it once they are taken out", async () => {
    signedAs(colleague, "colleague");
    memberships.set(colleague, [GROUP]);

    expect(await read()).toEqual([GROUP]);
    expect(await status(PRIVATE)).toBe(404);

    memberships.set(colleague, []);

    expect(await read()).toEqual([]);
    expect(await status(GROUP)).toBe(404);
  });

  test("hold the owner's private chat as the administrator's own only where the receiver says it is his account's", async () => {
    const boss = { name: "boss", id: 1, administrator: true };

    memberships.set(1, []);
    expect([...(await ownRooms(boss))]).toEqual([]);

    memberships.set(1, [member]);
    expect([...(await ownRooms(boss))]).toEqual([member]);
    memberships.delete(1);
  });

  test("hold the rooms an administrator's linked identities reach as his own, never a sealed room or another's private room", async () => {
    const boss = { name: "linked-boss", id: linkedBoss, administrator: true };

    expect([...(await ownRooms(boss))].sort((a, b) => a - b)).toEqual([ROOM_ID, -300, member].sort((a, b) => a - b));
  });
});

describe("a room an account left", () => {
  test("is read no more through the messages its identity left there, and is read again once it is let in", async () => {
    signedAs(2, "member");

    await roomReachSettled({ account: 2, room: -300, left: true });
    expect(await read()).toEqual([ROOM_ID, member].sort((a, b) => a - b));
    expect(await status(-300)).toBe(404);

    await roomReachSettled({ account: 2, room: -300, left: false });
    expect(await read()).toEqual([-300, ROOM_ID, member].sort((a, b) => a - b));
  });

  test("is read no more where it is its identity's one-to-one", async () => {
    signedAs(2, "member");

    await roomReachSettled({ account: 2, room: member, left: true });
    expect(await read()).toEqual([-300, ROOM_ID].sort((a, b) => a - b));
    expect(await status(member)).toBe(404);

    await roomReachSettled({ account: 2, room: member, left: false });
    expect(await read()).toEqual([-300, ROOM_ID, member].sort((a, b) => a - b));
  });

  test("is read through a membership it holds again, whatever its leave says, but for one the receiver still owes taking away", async () => {
    signedAs(colleague, "colleague");
    memberships.set(colleague, [GROUP]);
    await roomReachSettled({ account: colleague, room: GROUP, left: true });

    expect(await read()).toEqual([GROUP]);

    // A leave the receiver has yet to carry out hides the membership it still holds.
    await roomReachSettled({ account: colleague, room: GROUP, left: true }, true);
    expect(await read()).toEqual([]);

    memberships.set(colleague, []);
    await roomReachSettled({ account: colleague, room: GROUP, left: false });
  });

  test("of the deployment's, is the administrator's no more", async () => {
    const boss = { name: "boss", id: 1, administrator: true };

    await roomReachSettled({ account: 1, room: -200, left: true });
    expect([...(await administratorsRooms(boss, 5 * 10 ** 13))]).toEqual([]);

    await roomReachSettled({ account: 1, room: -200, left: false });
    expect([...(await administratorsRooms(boss, 6 * 10 ** 13))]).toEqual([-200]);
  });

  test("falls silent on an open stream, and stays out as its rooms are read again", async () => {
    signedAs(2, "member");

    const rooms = new LiveRooms({ name: "member", id: 2, administrator: false }, await readableRooms(event()), async () => ({ name: "member", id: 2, administrator: false }));
    const stop = rooms.follow(() => undefined, 60_000);

    expect(rooms.has(-300)).toBe(true);
    await roomReachSettled({ account: 2, room: -300, left: true });
    expect(rooms.has(-300)).toBe(false);
    await rooms.settled();
    expect(rooms.has(-300)).toBe(false);
    stop();
    await roomReachSettled({ account: 2, room: -300, left: false });
  });
});

describe("the rooms an open stream hears", () => {
  // Who the stream's login is each time it is asked, as the seal and the account model answer it now.
  let standing: () => Promise<{ name: string; id: number | null; administrator: boolean }>;
  let lost = 0;

  const live = async (id: number, name: string) => {
    signedAs(id, name);
    standing = async () => ({ name, id, administrator: false });
    lost = 0;

    const rooms = new LiveRooms({ name, id, administrator: false }, await readableRooms(event()), async () => await standing());

    return { rooms, stop: rooms.follow(() => (lost += 1), 60_000) };
  };

  test("fall silent on a room the moment its account is taken out of it, before the rooms are read again", async () => {
    memberships.set(colleague, [GROUP]);

    const { rooms, stop } = await live(colleague, "colleague");

    expect(rooms.has(GROUP)).toBe(true);

    memberships.set(colleague, []);
    roomReachChanged({ account: colleague, room: GROUP, left: true });

    expect(rooms.has(GROUP)).toBe(false);
    await rooms.settled();
    expect(rooms.has(GROUP)).toBe(false);
    stop();
  });

  test("hear a room once its account is let in, and nothing of another account's change", async () => {
    memberships.set(colleague, []);

    const { rooms, stop } = await live(colleague, "colleague");

    memberships.set(colleague, [GROUP]);
    roomReachChanged({ account: invited, room: GROUP, left: false });
    await rooms.settled();
    expect(rooms.has(GROUP)).toBe(false);

    roomReachChanged({ account: colleague, room: GROUP, left: false });
    await rooms.settled();
    expect(rooms.has(GROUP)).toBe(true);
    stop();

    // A stream that has ended follows nothing more.
    memberships.set(colleague, []);
    roomReachChanged({ account: colleague, room: GROUP, left: true });
    expect(rooms.has(GROUP)).toBe(true);
  });

  test("are read again as a room read under its old number is given another, and not for a room not read", async () => {
    memberships.set(colleague, [GROUP]);

    const { rooms, stop } = await live(colleague, "colleague");

    memberships.set(colleague, [-9051]);

    const reads = membershipReads;

    rooms.moved(-999);
    await rooms.settled();
    expect(membershipReads).toBe(reads);

    rooms.moved(GROUP);
    await rooms.settled();
    expect([rooms.has(GROUP), rooms.has(-9051)]).toEqual([false, true]);
    stop();
    memberships.set(colleague, []);
  });

  test("keep a dropped room out though a read begun before the drop lands after it", async () => {
    memberships.set(colleague, [GROUP]);

    const { rooms, stop } = await live(colleague, "colleague");
    let release: () => void = () => undefined;

    // A read that took the memberships while the account still held the room, held until the take-out is said.
    held = new Promise((resolve) => (release = resolve));

    const before = membershipReads;

    roomReachChanged({ account: colleague, room: -300, left: false });

    for (let tries = 0; tries < 100 && membershipReads === before; tries += 1) await Bun.sleep(5);

    memberships.set(colleague, []);
    roomReachChanged({ account: colleague, room: GROUP, left: true });

    // The early read lands while the one begun after the take-out is held in its turn.
    const first = release;

    held = new Promise((resolve) => (release = resolve));
    first();

    for (let tries = 0; tries < 100 && membershipReads < before + 2; tries += 1) await Bun.sleep(5);

    expect(membershipReads).toBe(before + 2);
    expect(rooms.has(GROUP)).toBe(false);

    held = null;
    release();
    await rooms.settled();
    expect(rooms.has(GROUP)).toBe(false);
    stop();
  });

  test("end where a read of the rooms cannot be made, and hear no room from then on", async () => {
    memberships.set(colleague, [GROUP]);

    const { rooms, stop } = await live(colleague, "colleague");

    standing = async () => {
      throw new Error("the login no longer stands");
    };
    roomReachChanged({ account: colleague, room: -300, left: false });
    await rooms.settled();

    expect(lost).toBe(1);
    expect(rooms.has(GROUP)).toBe(false);

    // A later read that would say the room stands changes nothing.
    standing = async () => ({ name: "colleague", id: colleague, administrator: false });
    roomReachChanged({ account: colleague, room: -300, left: false });
    await rooms.settled();
    expect(rooms.has(GROUP)).toBe(false);
    stop();
  });

  test("of the administrator are read again as his own and the deployment's, and end once his login is no longer the administrator's", async () => {
    session = { user: { name: "boss", id: 1 }, sid: "bmo.sid=boss", administrator: true };
    lost = 0;

    let administrator = true;
    const rooms = new LiveRooms({ name: "boss", id: 1, administrator: true }, await readableRooms(event()), async () => ({ name: "boss", id: 1, administrator }));
    const stop = rooms.follow(() => (lost += 1), 60_000);

    memberships.set(1, [GROUP]);
    roomReachChanged({ account: 1, room: GROUP, left: false });
    await rooms.settled();
    expect([lost, rooms.has(GROUP), rooms.has(-200)]).toEqual([0, true, true]);

    administrator = false;
    roomReachChanged({ account: 1, room: GROUP, left: false });
    await rooms.settled();

    expect([lost, rooms.has(GROUP)]).toEqual([1, false]);
    stop();
    memberships.delete(1);
  });
});

describe("the rooms the administrator reads", () => {
  const boss = { name: "boss", id: 1, administrator: true };
  // Each test reads on moments of its own, past any read made on the real clock, so it begins with nothing kept.

  test("hold the deployment's rooms and none a unit leads by the receiver's word", async () => {
    expect([...(await administratorsRooms(boss, 10 ** 13))]).toEqual([-200]);
  });

  test("are read once a window for his login, and again once a change of an account's rooms is said", async () => {
    const start = 3 * 10 ** 13;
    const reads = roomListReads;

    await administratorsRooms(boss, start);

    // The reads one reading of his rooms makes of the room list.
    const once = roomListReads - reads;

    await administratorsRooms(boss, start + 29_999);
    expect([once > 0, roomListReads - reads]).toEqual([true, once]);

    await administratorsRooms(boss, start + 30_000);
    expect(roomListReads - reads).toBe(2 * once);

    roomReachChanged({ account: invited, room: GROUP, left: false });
    await administratorsRooms(boss, start + 30_001);
    expect(roomListReads - reads).toBe(3 * once);
  });
});
