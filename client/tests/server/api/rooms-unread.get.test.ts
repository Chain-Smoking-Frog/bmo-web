import { expect, test } from "bun:test";

import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";
import { scratchWebDatabase } from "../../support/web-database";

await scratchWebDatabase();

// The unread counts of the rooms a screen names (docs/web.md, 「Sidebar」): a room kept off the room list is counted,
// and a room the reader does not read gets none.

const READER = 9;
const PROJECT = -41;
const OTHERS = -44;
let line = [{ id: 1, sentAt: 100_000 }];

const view = (id: number) => ({ id, title: null, senders: [], supervisors: [], privateOf: null, sealed: false, listed: false, lastMessageAt: line.at(-1)!.sentAt });
const received = (one: { id: number; sentAt: number }) => ({ ...one, room: PROJECT, senderId: 7, senderName: "sender-7", text: "", files: [] });

standIn("RECEIVER", (one) => {
  const url = new URL(one.path, "http://receiver");

  if (url.pathname === "/rooms") return answer({ items: [view(PROJECT), view(OTHERS)], more: false });
  if (url.pathname === `/rooms/${PROJECT}`) return answer(view(PROJECT));
  if (url.pathname === `/accounts/${READER}/rooms`) return answer({ rooms: [PROJECT] });

  if (url.pathname === `/rooms/${PROJECT}/messages`) {
    const after = url.searchParams.get("after");

    return answer({ items: (after === null ? line.slice(-1) : line.filter((said) => said.id > Number(after))).map(received), more: false });
  }

  return answer({ code: "failed", error: "Not served here." }, 500);
});

standIn("WEB_SERVER", (one) => {
  if (one.path === `/users/${READER}`) return answer({ user: String(READER), name: "tester", administrator: false, senders: [] });

  return answer({ code: "failed", error: "Not served here." }, 500);
});

const globals: Record<string, unknown> = globalThis;

globalsRestoredAfter(["requireUserSession", "signedInUser", "readableRooms"]);
globals.requireUserSession = async () => ({ user: { name: "tester", id: READER }, sid: "bmo.sid=tester", administrator: false });
globals.signedInUser = (await import("../../../apps/web/server/utils/accounts")).signedInUser;
globals.readableRooms = (await import("../../../apps/web/server/utils/room-reach")).readableRooms;

const route = await routeOf<Record<string, number>>(import("../../../apps/web/server/api/rooms/unread.get"));
const read = async () => (await asked(route, { query: { rooms: `${PROJECT},${OTHERS},x` } })).answer;

test("counts what landed past the mark in a room the reader reads, and nothing of any other room", async () => {
  expect(await read()).toEqual({ [PROJECT]: 0 });

  line = [...line, { id: 2, sentAt: 110_000 }];

  expect(await read()).toEqual({ [PROJECT]: 1 });
});
