import { describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { PersonMark } from "../../../apps/web/shared/people";

// What a picker shows beside a person it knows by account (docs/web.md, the room screen's section on opening a room
// and letting people in): every person of the reader's company with their unit and the picture their account wears,
// and nobody for a login with no user of the model.

const READER = 3;

const globals = globalThis as Record<string, unknown>;
let session: Record<string, unknown> = {};

globalsRestoredAfter(["requireUserSession"]);
globals.requireUserSession = async () => session;

standIn("RECEIVER", (one) => {
  if (one.path.split("?")[0] === "/avatars") return answer({ items: [{ kind: "person", id: 40, takenAt: 5, set: false }], more: false });

  return answer({ code: "failed", error: "Not served here." }, 500);
});

const server = standIn("WEB_SERVER", (one) => {
  const path = one.path.split("?")[0] ?? "";
  const user = path.match(/^\/users\/(\d+)$/)?.[1];

  if (user !== undefined) return answer({ user, name: `account-${user}`, fullName: "", administrator: false, senders: [] });
  if (path === "/users/members") {
    return answer({
      members: [
        { user: String(READER), name: "reader", organization: "team-a" },
        { user: "12", name: "person-twelve", organization: "team-b" }
      ]
    });
  }
  if (path === "/users/senders") return answer({ users: [{ user: "12", senders: [40] }] });

  return answer({ code: "failed", error: "Not served here." }, 500);
});

const marks = await routeOf<PersonMark[]>(import("../../../apps/web/server/api/people/marks.get"));

describe("the marks of the reader's company", () => {
  test("name each person's unit and the picture their account wears", async () => {
    session = { sid: `bmo.sid=${READER}`, user: { name: "reader", id: READER }, administrator: false };

    expect((await asked(marks, {})).answer).toEqual([
      { user: String(READER), organization: "team-a", picture: null },
      { user: "12", organization: "team-b", picture: "/api/avatars/person/40?v=5" }
    ]);
  });

  test("are nobody for a login with no user, and the account service is not asked for members", async () => {
    session = { sid: "bmo.sid=console", user: { name: "console", id: null }, administrator: true };
    server.asked.length = 0;

    expect((await asked(marks, {})).answer).toEqual([]);
    expect(server.asked.some((one) => one.path.startsWith("/users/members"))).toBe(false);
  });
});
