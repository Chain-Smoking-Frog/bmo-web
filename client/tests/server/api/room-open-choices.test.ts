import { describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { PersonView } from "../../../apps/web/shared/people";
import type { RoomOpenSupervisor } from "../../../apps/web/shared/types";

// What a reader may open a console room with (docs/web.md, the room screen's section on opening a room and letting
// people in): the people of their own company, the opener left out, each with their unit and picture, and the agents
// they may name, their own BMO standing chosen, fixed for anyone but the administrator.

const READER = 3;
const ADMINISTRATOR = 9;

const globals = globalThis as Record<string, unknown>;
let session: Record<string, unknown> = {};

globalsRestoredAfter(["requireUserSession"]);
globals.requireUserSession = async () => session;

const signedAs = (id: number) => {
  session = { sid: `bmo.sid=${id}`, user: { name: `account-${id}`, id }, administrator: false };
};

standIn("RECEIVER", (one) => {
  if (one.path.split("?")[0] === "/avatars") return answer({ items: [], more: false });

  return answer({ code: "failed", error: "Not served here." }, 500);
});

// Each reader owns one BMO; agent-c is filed under nobody and offered to none.
standIn("AGENCY", () =>
  answer({
    items: [
      { name: "agent-a", label: "Agent A", ownerAccount: READER },
      { name: "agent-b", label: "Agent B", ownerAccount: ADMINISTRATOR },
      { name: "agent-c", label: "Agent C" }
    ]
  })
);

// The reader's company: the reader and two colleagues, the members list answered with no room named.
const server = standIn("WEB_SERVER", (one) => {
  const path = one.path.split("?")[0] ?? "";
  const user = path.match(/^\/users\/(\d+)$/)?.[1];

  if (user !== undefined) return answer({ user, name: `account-${user}`, fullName: "", administrator: user === String(ADMINISTRATOR), senders: [] });
  // The relation check: `admin` on `platform:root` is held by the administrator alone.
  if (path === "/relations/check") {
    return answer({ allowed: one.body?.relation === "admin" && one.body?.object === "platform:root" && one.body?.subject === `user:${ADMINISTRATOR}` });
  }

  if (path === "/users/members") {
    return answer({
      members: [
        { user: String(READER), name: "reader", organization: "team-a" },
        { user: "12", name: "person-twelve", organization: "team-a" },
        { user: "7", name: "person-seven", organization: "team-b" }
      ]
    });
  }
  if (path === "/users/senders") return answer({ users: [] });

  return answer({ code: "failed", error: "Not served here." }, 500);
});

const people = await routeOf<PersonView[]>(import("../../../apps/web/server/api/rooms/open-people.get"));
const supervisors = await routeOf<RoomOpenSupervisor[]>(import("../../../apps/web/server/api/rooms/open-supervisors.get"));

describe("what a room is opened with", () => {
  test("the people are the reader's company with no room named, the reader left out, each with their unit", async () => {
    signedAs(READER);
    server.asked.length = 0;

    expect((await asked(people, { query: { q: "" } })).answer).toEqual([
      { user: "12", name: "person-twelve", organization: "team-a", jobTitle: "", picture: null },
      { user: "7", name: "person-seven", organization: "team-b", jobTitle: "", picture: null }
    ]);
    expect(server.asked.map((one) => one.path).filter((path) => path.startsWith("/users/members"))).toEqual(["/users/members"]);
  });

  test("a reader's own BMO stands chosen and fixed, and no other agent is offered", async () => {
    signedAs(READER);

    expect((await asked(supervisors, {})).answer).toEqual([{ name: "agent-a", label: "Agent A", chosen: true, fixed: true }]);
  });

  test("the administrator's own BMO stands chosen and may be taken away, every owned agent offered beside it", async () => {
    signedAs(ADMINISTRATOR);

    expect((await asked(supervisors, {})).answer).toEqual([
      { name: "agent-b", label: "Agent B", chosen: true, fixed: false },
      { name: "agent-a", label: "Agent A", chosen: false, fixed: false }
    ]);
  });

  test("a reader with no BMO is offered none", async () => {
    signedAs(5);

    expect((await asked(supervisors, {})).answer).toEqual([]);
  });
});
