import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { globalsRestoredAfter } from "../../support/globals";
import { asked, readingIn, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { RoomMembersView } from "../../../apps/web/shared/types";

// A member's do-not-wake mute in a room (docs/web.md, the room screen's members entry): the receiver keeps it and
// says of its own accord whose standing in the room writes it, so the console asks one member's read before the rest,
// folds what it is told into the members read, and hands each change straight on. A chat service's member is keyed
// by the person number the room's lines carry them under even where an account is linked to it, since those are the
// words the room hears; a console member with no number of their own, by their account. A mute read that cannot be
// made leaves the members standing with none at all (docs/boundary.md, 「Gaps the console meets」), and a refusal the
// receiver answers with stands in the pack's own sentence. The signed-in login is the harness's administrator, whose
// account is 1.

const ROOM = -80;
const MSG = -82;
const PRIVATE = -81;
// The owner's two rows: a member of -83 as the number his words go under, and of -84 only as his account.
const OWNERED = -83;
const OWNERED_ACCOUNT = -84;
const OWNER_CHAT = -85;
const BY = "1";
const LINKED = 9_000_000_000_201;
const UNLISTED = "12";
const OTHER = "7";
const OWNER = 9_000_000_000_999;
const OWNER_ACCOUNT = "3";

// What the receiver keeps: whose writing it accepts, how it answers the mute read when it is asked for none, and
// which members stand muted.
let serves: { code: string; status: number } | null = null;
let accepts = true;
const muted = new Set<string>([`members/${LINKED}`]);

const receiver = standIn("RECEIVER", (one) => {
  const path = one.path.split("?")[0] ?? "";
  const query = new URLSearchParams(one.path.split("?")[1] ?? "");
  const keyed = path.match(/^\/rooms\/(-?\d+)\/(members|accounts)\/([^/]+)\/mutes$/);

  // Whose private room each room is: -81 is an account's own, every other room no one's; -80 the console made and
  // -82 a messenger carries.
  if (/^\/rooms\/-?\d+$/.test(path)) return answer({ id: Number(path.split("/")[2]), title: null, privateOf: path === `/rooms/${PRIVATE}` ? 9 : null, sealed: false });
  if (/^\/rooms\/-?\d+\/providers$/.test(path)) return answer({ providers: path === `/rooms/${MSG}/providers` ? ["record", "chat-a"] : ["record"] });
  if (path === `/rooms/${ROOM}/accounts`) return answer({ accounts: [{ account: OTHER, addedBy: BY, addedAt: 1 }, { account: UNLISTED, addedBy: OTHER, addedAt: 2 }] });
  if (path === `/rooms/${MSG}/accounts`) return answer({ accounts: [{ account: OTHER, addedBy: BY, addedAt: 1 }] });
  if (path === `/rooms/${PRIVATE}/accounts`) return answer({ accounts: [{ account: "9", addedBy: BY, addedAt: 1 }] });
  if (path === `/rooms/${OWNERED}/accounts` || path === `/rooms/${OWNERED_ACCOUNT}/accounts`) {
    return answer({ accounts: [{ account: OWNER_ACCOUNT, addedBy: BY, addedAt: 1 }] });
  }
  if (path === `/rooms/${ROOM}/members` || path === `/rooms/${MSG}/members` || path === `/rooms/${PRIVATE}/members`) {
    return answer({ members: path === `/rooms/${MSG}/members` || path === `/rooms/${PRIVATE}/members` ? [] : [{ person: LINKED, name: "member-a", statusMessage: null }] });
  }
  if (path === `/rooms/${OWNERED}/members`) return answer({ members: [{ person: OWNER, name: "the-owner", statusMessage: null }, { person: LINKED, name: "member-a", statusMessage: null }] });
  if (path === `/rooms/${OWNERED_ACCOUNT}/members`) return answer({ members: [] });

  // The owner's own numbers, which the console reads before it asks any mute.
  if (path === "/owner") return answer({ senderId: OWNER, room: OWNER_CHAT });
  if (keyed === null) return answer({ code: "failed", error: "Not served here." }, 500);
  const at = `${keyed[2]}/${keyed[3]}`;

  if (one.method === "GET" && serves !== null) return answer({ code: serves.code, error: "Not served here." }, serves.status);
  if (query.get("by") !== BY && (one.method === "GET" || one.method === "DELETE")) return answer({ code: "bad-request", error: "by is the asking account." }, 400);
  if (one.method === "PUT" && String(one.body?.by ?? "") !== BY) return answer({ code: "bad-request", error: "by is the asking account." }, 400);

  // The owner is muted nowhere, which the receiver says of him by either of his numbers.
  const owners = (keyed[2] === "members" && Number(keyed[3]) === OWNER) || (keyed[2] === "accounts" && keyed[3] === OWNER_ACCOUNT);

  if (one.method === "GET") return answer({ muted: muted.has(at), mutable: !owners, mayWrite: accepts });

  // Nobody's own words stand outside the waking of his supervisor, and a reader whose standing does not reach the
  // room is refused; both in the pack's own sentence.
  if (owners) return answer({ code: "owner-not-muted", error: "The owner is muted nowhere." }, 403);
  if (!accepts) return answer({ code: "not-room-leader", error: "The reader does not lead this room." }, 403);

  if (one.method === "DELETE") {
    muted.delete(at);

    return new Response(null, { status: 204 });
  }

  muted.add(at);

  return answer({ muted: true });
});

// The account service links the chat service's member to account 7, who signs in; the login (user 1) is the
// administrator, and may write in every room it asks about.
const accounts = standIn("WEB_SERVER", (one) => {
  const user = one.path.match(/^\/users\/(\d+)$/)?.[1];

  if (user !== undefined) return answer({ user, name: `account-${user}`, administrator: user === BY, senders: [] });
  if (one.path === "/checks/entry") return answer({ allowed: true, grant: `bmo_room:${ROOM}#entry`, user: BY });

  const held: Record<number, string> = { [LINKED]: OTHER, [OWNER]: OWNER_ACCOUNT };

  return answer({
    links: ((one.body?.senders ?? []) as number[]).flatMap((sender) => {
      const user = held[sender];

      return user === undefined ? [] : [{ sender, user, signsIn: true }];
    })
  });
});

// The signed-in login is read from the session the harness stands, as every route reads it.
const globals: Record<string, unknown> = globalThis;
let session: Record<string, unknown> = {};

globalsRestoredAfter(["requireUserSession", "signedInUser"]);
globals.requireUserSession = async () => session;
globals.signedInUser = (await import("../../../apps/web/server/utils/accounts")).signedInUser;

const signedIn = (id: number | null) => {
  session = id === null ? { user: { name: "owner" } } : { user: { name: `account-${id}`, id }, sid: `bmo.sid=${id}`, administrator: true };
};

signedIn(Number(BY));

const read = readingIn([ROOM, MSG, PRIVATE, OWNERED, OWNERED_ACCOUNT], await routeOf<RoomMembersView>("../../apps/web/server/api/rooms/[chatId]/members.get"));
const muteAccount = readingIn([ROOM, PRIVATE], await routeOf<{ account: string; muted: boolean }>("../../apps/web/server/api/rooms/[chatId]/accounts/[user]/mutes.put"));
const unmuteAccount = readingIn([ROOM, PRIVATE], await routeOf<void>("../../apps/web/server/api/rooms/[chatId]/accounts/[user]/mutes.delete"));
const muteMember = readingIn([ROOM], await routeOf<{ person: number; muted: boolean }>("../../apps/web/server/api/rooms/[chatId]/members/[person]/mutes.put"));
const unmuteMember = readingIn([ROOM], await routeOf<void>("../../apps/web/server/api/rooms/[chatId]/members/[person]/mutes.delete"));

const mutes = () => receiver.asked.filter((one) => one.path.includes("/mutes")).map((one) => [one.method, one.path, one.body]);

describe("a member's mute in a room", () => {
  test("stands beside each member, the chat service's by their number on the record and the console's by their account, beside the reader's own standing", async () => {
    receiver.asked.length = 0;

    const view = (await asked(read, { params: { chatId: String(ROOM) } })).answer!;

    expect(view.mayMute).toBe(true);
    expect(view.members.map((member) => [member.person, member.account, member.muted])).toEqual([
      [LINKED, OTHER, true],
      [null, UNLISTED, false]
    ]);
    // The linked member is asked by their person number, whose words the room hears, and not by their account.
    expect(mutes()).toEqual([
      ["GET", `/rooms/${ROOM}/members/${LINKED}/mutes?by=${BY}`, null],
      ["GET", `/rooms/${ROOM}/accounts/${UNLISTED}/mutes?by=${BY}`, null]
    ]);
  });

  test("of a messenger's room is read as any other's, since the mute is the receiver's own setting", async () => {
    receiver.asked.length = 0;

    const view = (await asked(read, { params: { chatId: String(MSG) } })).answer!;

    expect(view.entry.messenger).toBe(true);
    expect(view.mayMute).toBe(true);
    expect(view.members.map((member) => [member.account, member.muted])).toEqual([[OTHER, false]]);
    expect(mutes()).toEqual([["GET", `/rooms/${MSG}/accounts/${OTHER}/mutes?by=${BY}`, null]]);
  });

  test("where the receiver takes no writing from the reader, is not read for anyone and stands nowhere", async () => {
    accepts = false;
    receiver.asked.length = 0;

    const view = (await asked(read, { params: { chatId: String(ROOM) } })).answer!;

    expect(view.mayMute).toBe(false);
    expect(view.members.every((member) => member.muted === null)).toBe(true);
    // One read says whether this reader writes here at all; the rest are asked only where it does.
    expect(mutes()).toEqual([["GET", `/rooms/${ROOM}/members/${LINKED}/mutes?by=${BY}`, null]]);
    accepts = true;
  });

  // A mute read that cannot be made says nothing of anyone, so the members stand and no control does; which of the
  // receiver's own answers it is does not matter, and the members read is never the one to fail.
  for (const unserved of [{ code: "no-route", status: 404 }, { code: "failed", status: 500 }]) {
    test(`where the mute read answers ${unserved.code}, leave the members standing with no mute and no failure`, async () => {
      serves = unserved;
      receiver.asked.length = 0;

      const askedRead = await asked(read, { params: { chatId: String(ROOM) } });

      expect(askedRead.status).toBe(200);
      expect(askedRead.answer?.members.map((member) => member.account)).toEqual([OTHER, UNLISTED]);
      expect(askedRead.answer?.mayMute).toBe(false);
      expect(askedRead.answer?.members.map((member) => member.muted)).toEqual([null, null]);
      // One read asks whether this reader writes here at all; nothing else is asked when it cannot say.
      expect(mutes()).toEqual([["GET", `/rooms/${ROOM}/members/${LINKED}/mutes?by=${BY}`, null]]);

      serves = null;
    });
  }

  // The owner is muted nowhere, which the receiver says of each of his numbers, so his row never carries a switch.
  test("of the owner are read as any member's and leave his row without a mute, the receiver muting him nowhere", async () => {
    receiver.asked.length = 0;

    const view = (await asked(read, { params: { chatId: String(OWNERED) } })).answer!;

    expect(view.mayMute).toBe(true);
    expect(view.members.map((member) => [member.person, member.account, member.muted])).toEqual([
      [OWNER, OWNER_ACCOUNT, null],
      [LINKED, OTHER, true]
    ]);
    expect(receiver.asked.filter((one) => one.path.includes("/mutes")).map((one) => [one.method, one.path.split("?")[0]])).toEqual([
      ["GET", `/rooms/${OWNERED}/members/${OWNER}/mutes`],
      ["GET", `/rooms/${OWNERED}/members/${LINKED}/mutes`]
    ]);

    // A room whose only member is the owner's account offers no switch to anyone.
    receiver.asked.length = 0;

    const alone = (await asked(read, { params: { chatId: String(OWNERED_ACCOUNT) } })).answer!;

    expect(alone.members.map((member) => [member.person, member.account, member.muted])).toEqual([[null, OWNER_ACCOUNT, null]]);
  });

  test("of a room whose people stand as they are kept is not asked for at all", async () => {
    receiver.asked.length = 0;

    const view = (await asked(read, { params: { chatId: String(PRIVATE) } })).answer!;

    expect(view.mayMute).toBe(false);
    expect(view.members.every((member) => member.muted === null)).toBe(true);
    expect(mutes()).toEqual([]);
  });

  test("is set by the member's own route, the receiver keeping it and the mute as it now stands answering", async () => {
    receiver.asked.length = 0;

    const wrote = await asked(muteAccount, { params: { chatId: String(ROOM), user: UNLISTED } });

    expect(wrote.status).toBe(200);
    expect(wrote.answer).toEqual({ account: UNLISTED, muted: true });
    expect(mutes()).toEqual([["PUT", `/rooms/${ROOM}/accounts/${UNLISTED}/mutes`, { by: Number(BY) }]]);

    // The mute stands for the member from then on, whoever reads the list next.
    expect((await asked(read, { params: { chatId: String(ROOM) } })).answer?.members[1]?.muted).toBe(true);

    muted.delete(`accounts/${UNLISTED}`);
  });

  test("of a chat service's member is set and lifted by their number on the record", async () => {
    receiver.asked.length = 0;

    const wrote = await asked(muteMember, { params: { chatId: String(ROOM), person: String(LINKED) } });

    expect(wrote.status).toBe(200);
    expect(wrote.answer).toEqual({ person: LINKED, muted: true });
    expect(mutes()).toEqual([["PUT", `/rooms/${ROOM}/members/${LINKED}/mutes`, { by: Number(BY) }]]);

    receiver.asked.length = 0;

    expect((await asked(unmuteMember, { params: { chatId: String(ROOM), person: String(LINKED) } })).status).toBe(200);
    expect(mutes()).toEqual([["DELETE", `/rooms/${ROOM}/members/${LINKED}/mutes?by=${BY}`, null]]);
    expect(muted.has(`members/${LINKED}`)).toBe(false);

    muted.add(`members/${LINKED}`);
  });

  test("lifting a console member's is the removal of their route", async () => {
    receiver.asked.length = 0;

    expect((await asked(unmuteAccount, { params: { chatId: String(ROOM), user: OTHER } })).status).toBe(200);
    expect(mutes()).toEqual([["DELETE", `/rooms/${ROOM}/accounts/${OTHER}/mutes?by=${BY}`, null]]);
  });

  test("refused by the receiver for a reader whose standing does not reach it, is said by the pack's sentence and stands as it was", async () => {
    accepts = false;
    receiver.asked.length = 0;

    const refused = await asked(muteAccount, { params: { chatId: String(ROOM), user: UNLISTED } });

    expect(refused.status).toBe(403);
    expect(refused.message).toBe(wording("members.error.mute_forbidden"));
    expect(muted.has(`accounts/${UNLISTED}`)).toBe(false);
    accepts = true;
  });

  test("of the owner is refused by the receiver everywhere and said by the pack's own sentence", async () => {
    receiver.asked.length = 0;

    const refused = await asked(muteMember, { params: { chatId: String(ROOM), person: String(OWNER) } });

    expect(refused.status).toBe(403);
    expect(refused.message).toBe(wording("members.error.mute_owner"));
    expect(muted.has(`members/${OWNER}`)).toBe(false);
  });

  test("asked for of anyone no number of the room carries are refused and reach nobody", async () => {
    receiver.asked.length = 0;

    expect((await asked(muteAccount, { params: { chatId: String(ROOM), user: "seven" } })).status).toBe(400);
    expect((await asked(unmuteAccount, { params: { chatId: String(ROOM), user: "seven" } })).status).toBe(400);
    expect((await asked(muteMember, { params: { chatId: String(ROOM), person: "abc" } })).status).toBe(400);
    expect((await asked(muteMember, { params: { chatId: String(ROOM), person: "0" } })).status).toBe(400);
    expect((await asked(unmuteMember, { params: { chatId: String(ROOM), person: "-3" } })).status).toBe(400);
    expect(mutes()).toEqual([]);
  });

  test("beyond a login standing before the account model, which holds no account to write them as, are refused", async () => {
    signedIn(null);
    receiver.asked.length = 0;

    expect((await asked(muteAccount, { params: { chatId: String(ROOM), user: UNLISTED } })).status).toBe(403);
    expect((await asked(unmuteMember, { params: { chatId: String(ROOM), person: String(LINKED) } })).status).toBe(403);
    expect(mutes()).toEqual([]);

    signedIn(Number(BY));
  });

  test("of a private room are refused by the console's own gate before the receiver is reached", async () => {
    receiver.asked.length = 0;

    expect((await asked(muteAccount, { params: { chatId: String(PRIVATE), user: "9" } })).status).toBe(403);
    expect(mutes()).toEqual([]);
  });
});
