import { afterAll, beforeEach, describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";
import { scratchWebDatabase } from "../../support/web-database";

import type { RoomAdded } from "../../../apps/web/shared/types";

// The room two people talk in alone (docs/web.md, the room screen's section on opening a room and letting people in):
// the console room of the two, the one last spoken in, else one opened named after them; none for anyone outside the
// reader's company, and none made for a reader with no BMO of their own.

const READER = 3;
const COLLEAGUE = 4;
const BMOLESS = 5;
const OUTSIDER = 6;
const OPENED = -90;

interface Room {
  accounts: number[];
  lastMessageAt: number;
  privateOf?: number;
  messenger?: boolean;
}

let rooms = new Map<number, Room>();

const view = ([id, room]: [number, Room]) => ({ id, title: `room ${id}`, privateOf: room.privateOf ?? null, lastMessageAt: room.lastMessageAt, senders: [] });

const receiver = standIn("RECEIVER", (one) => {
  const path = one.path.split("?")[0] ?? "";
  const room = Number(/^\/rooms\/(-?\d+)\//.exec(path)?.[1]);
  const of = path.match(/^\/accounts\/(\d+)\/rooms$/)?.[1];

  if (path === "/rooms" && one.method === "POST") {
    rooms.set(OPENED, { accounts: [Number(one.body?.openedBy)], lastMessageAt: 0 });

    return answer({ id: OPENED, title: one.body?.title }, 201);
  }
  if (path === "/rooms") return answer({ items: [...rooms].map(view), more: false });
  if (of !== undefined) return answer({ rooms: [...rooms].filter(([, held]) => held.accounts.includes(Number(of))).map(([id]) => id) });
  if (path.endsWith("/providers")) return answer({ providers: rooms.get(room)?.messenger ? ["record", "telegram"] : ["record"], chosen: false, fileLimit: null });
  if (path.endsWith("/accounts") && one.method === "POST") {
    rooms.get(room)?.accounts.push(...(one.body?.accounts as number[]));

    return answer({ letIn: one.body?.accounts });
  }
  if (path.endsWith("/accounts")) return answer({ accounts: (rooms.get(room)?.accounts ?? []).map((account) => ({ account: String(account) })) });

  return answer({ code: "failed", error: "Not served here." }, 500);
});

standIn("AGENCY", () => answer({ items: [{ name: `u${READER}`, label: "reader's BMO", ownerAccount: READER }] }));

// The status the members list fails with, where a test has it fail.
let membersFail: number | null = null;

standIn("WEB_SERVER", (one) => {
  const path = one.path.split("?")[0] ?? "";
  const user = path.match(/^\/users\/(\d+)$/)?.[1];

  if (user !== undefined) return answer({ user, name: `account-${user}`, fullName: "", administrator: false, senders: [] });
  if (path === "/users/members" && membersFail !== null) return answer({ code: "failed", error: "Not now." }, membersFail);
  if (path === "/users/members") return answer({ members: [READER, COLLEAGUE, BMOLESS].map((id) => ({ user: String(id), name: `account-${id}`, organization: "team-a" })) });
  if (path === "/checks/entry") return answer({ allowed: true, grant: "grant", user: one.body?.user });

  return answer({ code: "failed", error: "Not served here." }, 500);
});

await scratchWebDatabase();

const globals: Record<string, unknown> = globalThis;
let session: Record<string, unknown> = {};

globalsRestoredAfter(["requireUserSession", "signedInUser"]);
globals.requireUserSession = async () => session;
globals.signedInUser = (await import("../../../apps/web/server/utils/accounts")).signedInUser;

const signedAs = (id: number) => {
  session = { user: { name: `account-${id}`, id }, sid: `bmo.sid=${id}`, administrator: false };
};

const direct = await routeOf<RoomAdded>(import("../../../apps/web/server/api/rooms/direct.post"));
const talk = async (user: number) => await asked(direct, { body: { user: String(user) } });

const { forgetLinkedRooms } = await import("../../../apps/web/server/utils/room-reach");
const { forgetRoomLeft, markRoomLeft } = await import("../../../apps/web/server/utils/room-leaves");

afterAll(() => forgetLinkedRooms());

const writes = () => receiver.asked.filter((one) => one.method !== "GET").map((one) => [one.method, one.path, one.body]);
const opening = [
  ["POST", "/rooms", { title: `account-${READER}, account-${COLLEAGUE}`, supervisors: [`u${READER}`], openedBy: READER }],
  ["POST", `/rooms/${OPENED}/accounts`, { accounts: [COLLEAGUE], by: READER }]
];

beforeEach(() => {
  rooms = new Map();
  receiver.asked.length = 0;
  membersFail = null;
  signedAs(READER);
});

describe("the room two people talk in alone", () => {
  test("is the one of the two already standing, the one last spoken in, nothing written", async () => {
    rooms.set(-10, { accounts: [READER, COLLEAGUE], lastMessageAt: 100 });
    rooms.set(-11, { accounts: [COLLEAGUE, READER], lastMessageAt: 200 });

    expect((await talk(COLLEAGUE)).answer).toEqual({ chatId: -11, title: "room -11" });
    expect(writes()).toEqual([]);
  });

  test("is never a room of more, a private one, a messenger's or one the reader is leaving: one is opened", async () => {
    rooms.set(-10, { accounts: [READER, COLLEAGUE, BMOLESS], lastMessageAt: 400 });
    rooms.set(-11, { accounts: [READER, COLLEAGUE], lastMessageAt: 300, privateOf: READER });
    rooms.set(-12, { accounts: [READER, COLLEAGUE], lastMessageAt: 200, messenger: true });
    rooms.set(-13, { accounts: [READER, COLLEAGUE], lastMessageAt: 100 });
    await markRoomLeft(READER, -13, true);

    expect((await talk(COLLEAGUE)).answer).toEqual({ chatId: OPENED, title: `account-${READER}, account-${COLLEAGUE}` });
    expect(writes()).toEqual(opening);
    await forgetRoomLeft(READER, -13);
  });

  test("is opened where the two share none, named after them and answered by the reader's own BMO", async () => {
    expect((await talk(COLLEAGUE)).answer).toEqual({ chatId: OPENED, title: `account-${READER}, account-${COLLEAGUE}` });
    expect(writes()).toEqual(opening);
  });

  test("is the room just opened when asked for again", async () => {
    await talk(COLLEAGUE);

    expect((await talk(COLLEAGUE)).answer).toMatchObject({ chatId: OPENED });
    expect(writes()).toEqual(opening);
  });

  test("tells an account service that fails from a reader who may talk with nobody", async () => {
    for (const [fails, status, key] of [
      [500, 502, "members.error.entry_failed"],
      [403, 403, "room.error.direct_forbidden"]
    ] as const) {
      membersFail = fails;

      const refused = await talk(COLLEAGUE);

      expect([refused.status, refused.message]).toEqual([status, wording(key)]);
    }

    expect(writes()).toEqual([]);
  });

  test("is not made for a reader with no BMO of their own", async () => {
    signedAs(BMOLESS);

    const refused = await talk(COLLEAGUE);

    expect([refused.status, refused.message]).toEqual([409, wording("room.error.open_no_bmo")]);
    expect(writes()).toEqual([]);
  });

  test("is refused with a person of another company and with oneself, nothing made", async () => {
    for (const user of [OUTSIDER, READER]) {
      const refused = await talk(user);

      expect([refused.status, refused.message]).toEqual([403, wording("room.error.direct_forbidden")]);
    }

    expect(writes()).toEqual([]);
  });

  test("refuses a body naming no person", async () => {
    expect((await asked(direct, { body: { user: "someone" } })).status).toBe(400);
  });
});
