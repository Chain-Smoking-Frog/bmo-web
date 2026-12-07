import { describe, expect, test } from "bun:test";

import { answer, standIn } from "../../support/units";

// Whether a reader governs a room (docs/web.md, 「Access」), judged as the receiver judges it: a leader of the room, a
// head of a leader's unit or of a unit leading it, or the administrator in a room no account and no unit leads. The
// receiver answers each room's leaders and the units leading it, and the account service each leader's unit and who
// heads which.

const LEADER = 11;
const HEAD = 12;
const MEMBER = 13;
const ADMINISTRATOR = 14;
// A unit the leader stands in, which HEAD heads, and a unit leading a room by the receiver's word, which HEAD heads too.
const LEADERS_UNIT = 30;
const LEADING_UNIT = 31;

const LED = -1;
const UNIT_LED = -2;
const UNLED = -3;
const UNREAD = -4;

standIn("RECEIVER", ({ path }) => {
  if (path === `/rooms/${LED}/leaders`) return answer({ room: LED, leaders: [LEADER], units: [] });
  if (path === `/rooms/${UNIT_LED}/leaders`) return answer({ room: UNIT_LED, leaders: [], units: [LEADING_UNIT] });
  if (path === `/rooms/${UNLED}/leaders`) return answer({ room: UNLED, leaders: [], units: [] });

  return answer({ code: "failed", error: "The receiver did not answer." }, 500);
});
standIn("WEB_SERVER", ({ path, body }) => {
  if (path === `/users/${LEADER}/unit`) {
    const unit = { id: LEADERS_UNIT, name: "unit-a" };

    return answer({ user: String(LEADER), unit, company: unit, path: [unit] });
  }
  if (path.startsWith("/users/")) return answer({ code: "not-found", error: "no such user" }, 404);
  if (path === "/checks/unit") {
    const heads = body?.user === String(HEAD) && [LEADERS_UNIT, LEADING_UNIT].includes(Number(body.unit));

    return answer({ allowed: heads, grant: `organization:${String(body?.unit)}#manage`, user: body?.user ?? null });
  }

  return answer({ code: "not-found", error: "no such route" }, 404);
});
process.env.WEB_SERVER_TOKEN = "token";

const { governsRoom } = await import("../../../apps/web/server/utils/room-governance");

const reader = (id: number | null, administrator = false) => ({ name: `reader-${String(id)}`, id, administrator });

describe("who governs a room", () => {
  test("its leader and a head of the leader's unit, and no other member", async () => {
    expect(await governsRoom(reader(LEADER), LED, true)).toBe(true);
    expect(await governsRoom(reader(HEAD), LED, true)).toBe(true);
    expect(await governsRoom(reader(MEMBER), LED, true)).toBe(false);
  });

  test("a head of a unit leading it, named by the receiver", async () => {
    expect(await governsRoom(reader(HEAD), UNIT_LED, true)).toBe(true);
    expect(await governsRoom(reader(MEMBER), UNIT_LED, true)).toBe(false);
  });

  test("the administrator in a room no account and no unit leads, and not in another account's", async () => {
    expect(await governsRoom(reader(ADMINISTRATOR, true), UNLED, true)).toBe(true);
    expect(await governsRoom(reader(MEMBER), UNLED, true)).toBe(false);
    expect(await governsRoom(reader(ADMINISTRATOR, true), LED, true)).toBe(false);
    expect(await governsRoom(reader(ADMINISTRATOR, true), UNIT_LED, true)).toBe(false);
  });

  test("nobody where the leaders cannot be read or the room is not the reader's to change", async () => {
    expect(await governsRoom(reader(ADMINISTRATOR, true), UNREAD, true)).toBe(false);
    expect(await governsRoom(reader(LEADER), LED, false)).toBe(false);
  });

  test("a console login before the account model, the deployment itself, in every room it may change", async () => {
    expect(await governsRoom(reader(null, true), LED, true)).toBe(true);
    expect(await governsRoom(reader(null, true), LED, false)).toBe(false);
  });
});
