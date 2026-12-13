import { describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../../support/globals";
import { wording } from "../../../apps/web/shared/wording";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { KeepingRoomPage, MessengerKeeping } from "../../../apps/web/shared/types";

// The conversation history of the settings' messengers section (docs/web.md, 「Settings」, the messengers section):
// every reader with a user of the account service keeps or drops the rooms never added that their own messenger
// accounts read, the administrator as anyone. Each choice is read and set on the receiver naming the reader, the
// service's own choice never; a room's own choice is set only on a room the reader's account there lists.

const READER = 7;
// The reader set an account on these two; the third chat service stands with none of theirs.
const SET = ["chat-a", "chat-b"];
// Rooms of the reader's account on chat-a, over two pages: an added one, one never added, and one on the second page.
const ADDED = -21;
const QUIET = -22;
const LATER = -23;
const ELSEWHERE = -99;

const receiver = standIn("RECEIVER", (one) => {
  const url = new URL(one.path, "http://receiver");

  if (url.pathname === "/providers") {
    return answer({
      items: ["record", "chat-a", "chat-b", "chat-c"].map((key) => ({ key, label: key, can: ["text"], listsRooms: key === "chat-a", listsContacts: false, startsChats: false, startsGroups: false })),
      more: false
    });
  }
  if (/^\/providers\/[^/]+\/keeping$/.test(url.pathname)) return answer({ keep: one.method === "PUT" ? one.body?.keep : false });
  if (url.pathname === "/providers/chat-a/rooms") {
    const room = (id: number, added: boolean) => ({ id, title: null, kind: "group", privateTo: null, held: true, added, keep: null });

    return url.searchParams.get("after") === String(QUIET) ? answer({ items: [room(LATER, false)], more: false }) : answer({ items: [room(ADDED, true), room(QUIET, false)], more: true });
  }
  if (/^\/rooms\/-?\d+\/keeping$/.test(url.pathname)) return answer({ keep: one.body?.keep ?? null });

  return answer({ code: "failed", error: "Not served here." }, 500);
});

// The reader's messenger accounts as the account service answers them: one on each service of `SET`, and one on a
// node service, which reads no rooms.
standIn("WEB_SERVER", (one) => {
  if (one.path.startsWith(`/users/${READER}/messengers`)) {
    return answer({
      items: [
        ...["chat-a", "chat-b", "chat-c"].map((service) => ({ service, offered: true, account: SET.includes(service) ? { mode: "own" } : null })),
        { service: "desk-mail", label: "Desk Mail", offered: true, readsRooms: false, account: { mode: "node", node: "pc" } }
      ],
      nodes: []
    });
  }

  return answer({ code: "failed", error: "Not served here." }, 500);
});

const globals: Record<string, unknown> = globalThis;
let signed: { id: number | null; name: string; administrator: boolean } = { id: READER, name: "reader", administrator: false };

globalsRestoredAfter(["signedInUser"]);
globals.signedInUser = async () => signed;

const read = await routeOf<MessengerKeeping[]>(import("../../../apps/web/server/api/account/messengers/keeping.get"));
const setService = await routeOf<{ keep: boolean }>(import("../../../apps/web/server/api/account/messengers/[service]/keeping.put"));
const rooms = await routeOf<KeepingRoomPage>(import("../../../apps/web/server/api/account/messengers/[service]/rooms.get"));
const setRoom = await routeOf<{ keep: boolean | null }>(import("../../../apps/web/server/api/account/messengers/[service]/rooms/[roomId]/keeping.put"));

const calls = () => receiver.asked.filter((one) => one.path !== "/providers").map((one) => [one.method, one.path]);

describe("a reader's own conversation history", () => {
  for (const administrator of [false, true]) {
    test(`reads each service the reader set an account on as their own choice, ${administrator ? "the administrator" : "a member"} alike`, async () => {
      signed = { id: READER, name: "reader", administrator };
      receiver.asked.length = 0;

      const answered = await read({});

      expect(answered.map((one) => [one.service, one.keep, one.listsRooms])).toEqual([
        ["chat-a", false, true],
        ["chat-b", false, false]
      ]);
      // Each service is asked on its own, in whatever order the answers come.
      expect(calls().sort()).toEqual([
        ["GET", `/providers/chat-a/keeping?account=${READER}`],
        ["GET", `/providers/chat-b/keeping?account=${READER}`]
      ]);
    });
  }

  test("sets the reader's own choice, never the service's, and none on a service they set no account on", async () => {
    signed = { id: READER, name: "reader", administrator: true };
    receiver.asked.length = 0;

    expect((await asked(setService, { params: { service: "chat-b" }, body: { keep: true } })).answer).toEqual({ keep: true });

    const elsewhere = await asked(setService, { params: { service: "chat-c" }, body: { keep: true } });
    const nodeService = await asked(setService, { params: { service: "desk-mail" }, body: { keep: true } });

    expect(elsewhere.status).toBe(403);
    expect(nodeService.status).toBe(403);
    expect(calls()).toEqual([["PUT", `/providers/chat-b/keeping?account=${READER}`]]);
  });

  test("lists the rooms never added of the reader's own account", async () => {
    signed = { id: READER, name: "reader", administrator: false };
    receiver.asked.length = 0;

    expect(await rooms({ params: { service: "chat-a" }, query: {} })).toEqual({ items: [{ id: QUIET, title: null, keep: null }], more: true, next: QUIET });
    expect(calls()).toEqual([["GET", `/providers/chat-a/rooms?accountId=${READER}`]]);
  });

  test("sets a room's own choice on a room the reader's account lists, on any page, and refuses any other", async () => {
    signed = { id: READER, name: "reader", administrator: false };
    receiver.asked.length = 0;

    expect((await asked(setRoom, { params: { service: "chat-a", roomId: String(LATER) }, body: { keep: false } })).answer).toEqual({ keep: false });
    expect(calls().at(-1)).toEqual(["PUT", `/rooms/${LATER}/keeping`]);

    receiver.asked.length = 0;

    const other = await asked(setRoom, { params: { service: "chat-a", roomId: String(ELSEWHERE) }, body: { keep: false } });

    expect({ status: other.status, message: other.message }).toEqual({ status: 403, message: wording("messengers.error.room_not_yours") });
    expect(receiver.asked.filter((one) => one.method === "PUT")).toEqual([]);
  });

  test("answers a login with no user of the account service nothing, and lets it set nothing", async () => {
    signed = { id: null, name: "console", administrator: true };
    receiver.asked.length = 0;

    expect(await read({})).toEqual([]);
    expect((await asked(setService, { params: { service: "chat-a" }, body: { keep: false } })).status).toBe(403);
    expect((await asked(rooms, { params: { service: "chat-a" }, query: {} })).status).toBe(403);
    expect((await asked(setRoom, { params: { service: "chat-a", roomId: String(QUIET) }, body: { keep: null } })).status).toBe(403);
    expect(receiver.asked).toEqual([]);
  });
});
