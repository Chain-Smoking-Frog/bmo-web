import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { carriesSession } from "../../../apps/web/server/utils/session-cookie";
import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { rawNumber } from "../../support/raw-number";
import { standInHandler } from "../../support/route-handler";
import { answer, standIn } from "../../support/units";
import { scratchWebDatabase } from "../../support/web-database";

import type { RouteEvent } from "../../support/nitro";

// Every platform administrator is the administrator, by the account service's word alone (docs/accounts.md, 「The
// platform administrators」; docs/web.md, 「Access」): one the account command made after the move passes the route
// guard and every administrator's route though the seal it signed in with recorded nothing, is refused another account's
// private room as if it did not stand, as anyone is, and holds nothing of the owner's account.
// The service no longer naming them takes the standing away at the next request once the session's window lapses, and
// from an open stream at its next read. A member gains nothing.

const BOSS = 1;
const SECOND = 6;
const MEMBER = 2;
const OWNER_SENDER = 900;
// The owner's private chat, his account's own once his sender is linked; a member's private room with their own BMO; a
// group room the owner allowed, both administrators members of it.
const OWNER_CHAT = -1;
const PRIVATE = -21;
const GROUP = -7;
const HIGH = "3973025898369060353";

const PRIVATE_OF: Record<number, number> = { [OWNER_CHAT]: BOSS, [PRIVATE]: MEMBER };
const privacy = (room: number) => ({ privateOf: PRIVATE_OF[room] ?? null, sealed: false });
const marks = (room: number) => ({ added: false, listened: room === GROUP });
// Each account's console memberships.
const ROOMS_OF: Record<number, number[]> = { [BOSS]: [OWNER_CHAT, GROUP], [SECOND]: [GROUP] };

// Whom the account service names a platform administrator: the owner and one the account command made.
const administrators = new Set([BOSS, SECOND]);
// The accounts whose private-room read the receiver finds nothing for, though its room list still names one.
const unfound = new Set<number>();
const INVITE = { token: "a-token", unit: { id: 3, name: "unit-a" }, company: { id: 1, name: "company-a" }, head: false, expiresAt: 1, createdBy: String(BOSS) };

const accounts = standIn(
  "WEB_SERVER",
  (one) => {
    const path = one.path.split("?")[0] ?? "";
    const user = Number(/^\/users\/(\d+)$/.exec(path)?.[1]);
    // The service judges the user the call names, as sumida holds them.
    const administers = administrators.has(Number(one.headers?.["owner-key"]));

    // The relation check: `admin` on `platform:root` is held by the users sumida holds administrators.
    if (path === "/relations/check") {
      const subject = /^user:(\d+)$/.exec(String(one.body?.subject ?? ""))?.[1];

      return answer({ allowed: one.body?.relation === "admin" && one.body?.object === "platform:root" && subject !== undefined && administrators.has(Number(subject)) });
    }
    // A member here holds no section, so a route a section opens stands closed to them.
    if (/^\/users\/\d+\/sections$/.test(path)) return answer({ sections: [] });
    if (Number.isSafeInteger(user)) {
      return answer({ user: String(user), name: `account-${user}`, administrator: administrators.has(user), senders: user === BOSS ? [OWNER_SENDER] : [] });
    }
    // The owner linked his sender to his account as any person links one.
    if (path === "/senders/users") return answer({ links: [{ sender: OWNER_SENDER, user: String(BOSS), signsIn: true }] });
    if (path === "/units") return administers ? answer({ units: [] }) : answer({ code: "forbidden", error: "the administrator's" }, 403);
    if (path === "/invites") return answer({ invites: administers ? [INVITE] : [] });

    return answer({ code: "failed", error: "Not served here." }, 500);
  },
  { headers: true }
);

const receiver = standIn("RECEIVER", (one) => {
  const path = one.path.split("?")[0] ?? "";
  const room = Number(/^\/(?:rooms|pinned-rooms)\/(-?\d+)/.exec(path)?.[1] ?? one.body?.room);
  const rooms = [OWNER_CHAT, PRIVATE, GROUP];

  // Each account's own private room, found as anyone's is; an account that has none is answered so.
  if (one.method === "GET" && /^\/accounts\/\d+\/private-room$/.test(path)) {
    const account = Number(path.split("/")[2]);
    const own = unfound.has(account) ? undefined : Object.entries(PRIVATE_OF).find(([, of]) => of === account)?.[0];

    return own === undefined ? answer({ code: "private-room-missing", error: "No private room is found." }, 404) : answer({ account, room: Number(own) });
  }
  // The sender each account's console words stand under; no account here is linked to the owner's sender, so each is
  // its identity on the record road.
  if (one.method === "PUT" && /^\/accounts\/\d+\/identity$/.test(path)) return answer({ account: Number(path.split("/")[2]), sender: 1000 + Number(path.split("/")[2]) });
  if (one.method === "GET" && path === "/rooms") return answer({ items: rooms.map((id) => ({ id, title: null, senders: [], supervisors: [], ...marks(id), ...privacy(id) })), more: false });
  if (one.method === "GET" && /^\/rooms\/-?\d+$/.test(path)) return answer({ id: room, title: null, ...privacy(room) });
  if (one.method === "GET" && /^\/rooms\/-?\d+\/leaders$/.test(path)) return answer({ leaders: [] });
  if (one.method === "GET" && /^\/accounts\/\d+\/rooms$/.test(path)) return answer({ rooms: ROOMS_OF[Number(path.split("/")[2])] ?? [] });
  if (one.method === "GET" && path === "/providers") return answer({ items: [{ key: "record", label: "Record" }], more: false });
  if (one.method === "GET" && path.endsWith("/providers")) return answer({ providers: ["record"], chosen: true });
  if (one.method === "GET") return answer({ code: "failed", error: "Not served here." }, 500);
  if (path.endsWith("/words")) return answer({ id: rawNumber(HIGH) }, 201);
  if (path.startsWith("/pinned-rooms")) return answer({ roomIds: [room] });
  if (path.endsWith("/registration")) return answer({ mode: one.body?.mode ?? null });

  return answer({ code: "failed", error: "Not served here." }, 500);
});

const globals: Record<string, unknown> = globalThis;
let session: Record<string, unknown> = {};

globalsRestoredAfter(["requireUserSession", "signedInUser", "requireAdministrator", "getUserSession", "getCookie", "useRuntimeConfig", "carriesSession"]);

const signedIn = await import("../../../apps/web/server/utils/accounts");

globals.requireUserSession = async () => session;
globals.getUserSession = async () => session;
globals.signedInUser = signedIn.signedInUser;
globals.requireAdministrator = signedIn.requireAdministrator;
globals.getCookie = () => "sealed";
globals.useRuntimeConfig = () => ({ session: { name: "nuxt-session" }, app: { baseURL: "/bmo/" } });
globals.carriesSession = carriesSession;

await scratchWebDatabase();

const { forgetSession, signedInOf, chatAccountOf } = signedIn;
const { LiveRooms, ownRooms, readableRooms, requireReadableRoom, roomReachChanged } = await import("../../../apps/web/server/utils/room-reach");
const { speakerOf } = await import("../../../apps/web/server/utils/console-rooms");
const { ownSenders } = await import("../../../apps/web/server/utils/room-reads");

const guard = standInHandler((await import("../../../apps/web/server/middleware/route-scope")).default);

// The seal of an administrator the account command made after they signed in: it recorded no administrator.
const AS_SECOND = { user: { name: `account-${SECOND}`, id: SECOND }, sid: "bmo.sid=second", administrator: false };
const AS_BOSS = { user: { name: `account-${BOSS}`, id: BOSS }, sid: "bmo.sid=boss", administrator: true };
const AS_MEMBER = { user: { name: `account-${MEMBER}`, id: MEMBER }, sid: "bmo.sid=member", administrator: false };


// What the route guard answers a request with: 200 where it passes it on to the route.
async function guarded(method: string, path: string): Promise<number> {
  try {
    await guard({ path: `/bmo${path}`, method, context: {} });

    return 200;
  } catch (error) {
    return (error as { statusCode?: number }).statusCode ?? 500;
  }
}

const ADMINISTRATOR_ROUTES: [string, string][] = [
  ["GET", "/api/organization/units"],
  ["GET", "/api/users"],
  ["POST", `/api/rooms/${GROUP}/pin`]
];

const receiverWrites = () => receiver.asked.filter((one) => one.method !== "GET");
const roomOnly = (room: number, body?: unknown): RouteEvent => ({ params: { chatId: String(room) }, ...(body === undefined ? {} : { body }) });

describe("an administrator the account command made, whose seal recorded none", () => {
  test("passes the route guard on the administrator's routes, as the owner does", async () => {
    for (const as of [AS_SECOND, AS_BOSS]) {
      session = as;

      for (const [method, path] of ADMINISTRATOR_ROUTES) expect({ path, as: as.user.id, status: await guarded(method, path) }).toEqual({ path, as: as.user.id, status: 200 });
    }
  });

  test("reads the organisation's units and every open invitation, handed on as the administrator's user", async () => {
    session = AS_SECOND;
    accounts.asked.length = 0;

    expect((await asked(await routeOf<unknown>(import("../../../apps/web/server/api/organization/units.get")), {})).status).toBe(200);
    expect(await asked(await routeOf<unknown>(import("../../../apps/web/server/api/invites/index.get")), {})).toMatchObject({ status: 200, answer: [INVITE] });
    expect(accounts.asked.filter((one) => one.path === "/units" || one.path === "/invites").map((one) => [one.headers?.["owner-key"], one.headers?.["owner-role"]])).toEqual([
      [String(SECOND), undefined],
      [String(SECOND), undefined]
    ]);
  });

  test("administers a group room", async () => {
    session = AS_SECOND;
    receiver.asked.length = 0;

    expect((await asked(await routeOf<unknown>(import("../../../apps/web/server/api/rooms/[chatId]/pin.post")), roomOnly(GROUP, { pinned: true }))).status).toBe(200);
    expect(receiverWrites().map((one) => one.body?.account)).toEqual([SECOND]);
  });

  test("is refused another account's private room as if it did not stand, before a unit hears of it", async () => {
    session = AS_SECOND;
    receiver.asked.length = 0;

    expect(await requireReadableRoom({ context: {} } as never, PRIVATE).then(() => 200, (error: { statusCode: number }) => error.statusCode)).toBe(404);

    for (const [file, loading, body] of [
      ["rooms/[chatId]/say.post", import("../../../apps/web/server/api/rooms/[chatId]/say.post"), { text: "hello" }],
      ["rooms/[chatId]/pin.post", import("../../../apps/web/server/api/rooms/[chatId]/pin.post"), { pinned: true }]
    ] as const) {
      expect({ file, ...(await asked(await routeOf<unknown>(loading), roomOnly(PRIVATE, body))) }).toMatchObject({ file, status: 404 });
    }

    expect(receiverWrites()).toEqual([]);
  });

  test("holds nothing of the owner's: the owner's chat is another's private room to him, and he speaks as himself", async () => {
    session = AS_SECOND;
    receiver.asked.length = 0;

    const second = await signedInOf(AS_SECOND);

    expect(second).toEqual({ name: `account-${SECOND}`, id: SECOND, administrator: true });
    expect(await speakerOf(second)).toEqual({ account: String(SECOND), name: `account-${SECOND}` });
    expect((await ownRooms(second)).has(OWNER_CHAT)).toBe(false);
    expect(await ownSenders(second)).toEqual([]);
    expect(await chatAccountOf(second)).toEqual({ accountId: SECOND });

    const owner = await asked(await routeOf<unknown>(import("../../../apps/web/server/api/owner.get")), {});

    // His own private room is none yet, and the owner's is never his.
    expect(owner.answer).toEqual({ chatId: null, senderId: 1006, senders: [1006], administrator: true, questions: true, questionRoom: null, name: "account-6" });

    // The owner's chat answers him as any account's private room does, and nothing is said there.
    expect(await asked(await routeOf<unknown>(import("../../../apps/web/server/api/rooms/[chatId]/say.post")), roomOnly(OWNER_CHAT, { text: "hello" }))).toMatchObject({ status: 404 });
    expect(receiverWrites().filter((one) => !one.path.endsWith("/identity"))).toEqual([]);
  });

  test("is never linked to the owner's sender", () => {
    expect(accounts.asked.filter((one) => one.method === "PUT" && one.path.includes("/senders/"))).toEqual([]);
  });
});

describe("the owner beside a second administrator", () => {
  test("holds his own: his chat, his linked sender's words and his account for the chat services", async () => {
    session = AS_BOSS;

    const boss = await signedInOf(AS_BOSS);

    expect((await ownRooms(boss)).has(OWNER_CHAT)).toBe(true);
    expect(await ownSenders(boss)).toEqual([OWNER_SENDER]);
    expect(await chatAccountOf(boss)).toEqual({ accountId: BOSS });
    expect((await asked(await routeOf<unknown>(import("../../../apps/web/server/api/owner.get")), {})).answer).toEqual({ chatId: OWNER_CHAT, senderId: 1001, senders: [OWNER_SENDER, 1001], administrator: true, questions: true, questionRoom: OWNER_CHAT, name: "account-1" });
  });

  test("has the questions' card in the first room kept private to him while no own room is found", async () => {
    session = AS_BOSS;
    unfound.add(BOSS);

    try {
      expect((await asked(await routeOf<unknown>(import("../../../apps/web/server/api/owner.get")), {})).answer).toMatchObject({ chatId: null, questionRoom: OWNER_CHAT });
    } finally {
      unfound.delete(BOSS);
    }
  });
});

describe("a member", () => {
  test("gains nothing of an administrator's or the owner's", async () => {
    session = AS_MEMBER;

    const member = await signedInOf(AS_MEMBER);

    expect(member.administrator).toBe(false);
    expect(await guarded("GET", "/api/organization/units")).toBe(404);
    expect(await guarded("GET", "/api/users")).toBe(404);
    // The talk about a document or an item and a word to a worker open by a section alone, which this member holds
    // none of.
    for (const [method, path] of [["GET", "/api/documents/talk"], ["POST", "/api/documents/talk"], ["POST", "/api/todos/5/talk"], ["POST", "/api/worker-word"]] as const) {
      expect({ path, status: await guarded(method, path) }).toEqual({ path, status: 404 });
    }
    // A job's questions open to them narrowed to the ones put to their own account, which the routes judge.
    for (const [method, path] of [["GET", "/api/questions"], ["POST", "/api/questions"], ["POST", "/api/question-pause"]] as const) {
      const context: Record<string, unknown> = {};

      await guard({ path: `/bmo${path}`, method, context });
      expect({ path, context }).toEqual({ path, context: { routeScope: "user", questionsOwnOnly: true } });
    }
    expect(await asked(await routeOf<unknown>(import("../../../apps/web/server/api/organization/units.get")), {})).toMatchObject({ status: 403, message: wording("common.error.administrator_only") });
    expect(await chatAccountOf(member)).toEqual({ accountId: MEMBER });
    expect((await asked(await routeOf<unknown>(import("../../../apps/web/server/api/owner.get")), {})).answer).toMatchObject({ administrator: false });
  });
});

describe("an administrator the service no longer names one", () => {
  test("loses the standing at the next request once the session's window lapses, the seal's word notwithstanding", async () => {
    // A seal that recorded the standing at sign-in.
    session = { ...AS_SECOND, administrator: true };
    expect(await guarded("GET", "/api/organization/units")).toBe(200);

    administrators.delete(SECOND);

    try {
      // Within the window the word read last holds; the window lapsed, the service is asked again.
      expect(await guarded("GET", "/api/organization/units")).toBe(200);
      forgetSession(AS_SECOND.sid);

      for (const [method, path] of ADMINISTRATOR_ROUTES) expect({ path, status: await guarded(method, path) }).toEqual({ path, status: 404 });

      expect(await asked(await routeOf<unknown>(import("../../../apps/web/server/api/organization/units.get")), {})).toMatchObject({ status: 403, message: wording("common.error.administrator_only") });
    } finally {
      administrators.add(SECOND);
      forgetSession(AS_SECOND.sid);
    }
  });

  test("holds no standing while the relation check cannot be asked, an administrator's route refused as the service's silence", async () => {
    const address = process.env.WEB_SERVER_ADDRESS;

    const unanswered = { user: { name: `account-${BOSS}`, id: BOSS }, sid: "bmo.sid=boss-unanswered" };

    session = unanswered;
    process.env.WEB_SERVER_ADDRESS = "";

    try {
      expect(await signedInOf(unanswered)).toEqual({ name: `account-${BOSS}`, id: BOSS, administrator: false, unanswered: true });

      for (const [method, path] of ADMINISTRATOR_ROUTES) expect({ path, status: await guarded(method, path) }).toEqual({ path, status: 503 });

      expect(await asked(await routeOf<unknown>(import("../../../apps/web/server/api/organization/units.get")), {})).toMatchObject({ status: 503, message: wording("common.error.administrator_unanswered") });
    } finally {
      process.env.WEB_SERVER_ADDRESS = address;
      forgetSession("bmo.sid=boss-unanswered");
    }
  });

  test("loses an open stream at its next read", async () => {
    session = AS_SECOND;

    const signed = await signedInOf(AS_SECOND);
    const rooms = new LiveRooms(signed, await readableRooms({ context: {} } as never), async () => await signedInOf(AS_SECOND));
    let lost = 0;
    // The clock's own reads stand far off; a change of his rooms said asks the next read at once.
    const stop = rooms.follow(() => (lost += 1), 60_000);
    const read = async () => {
      roomReachChanged({ account: SECOND, room: GROUP, left: false });
      await rooms.settled();
    };

    try {
      await read();
      expect([lost, rooms.has(GROUP), rooms.has(PRIVATE)]).toEqual([0, true, false]);

      administrators.delete(SECOND);
      forgetSession(AS_SECOND.sid);
      await read();

      expect([lost, rooms.has(GROUP)]).toEqual([1, false]);
    } finally {
      stop();
      administrators.add(SECOND);
      forgetSession(AS_SECOND.sid);
    }
  });
});
