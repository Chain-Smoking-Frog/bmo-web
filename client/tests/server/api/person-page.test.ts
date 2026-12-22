import { describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { PersonView } from "../../../apps/web/shared/people";

// One person as their page reads them (docs/accounts.md, 「The people directory」): the account service's answer, the
// picture their account wears, and whether the reader may talk with them alone, which only another member of the
// reader's company who has not left may be.

const READER = 3;
const PICTURED = 12;
const BARE = 13;
const ELSEWHERE = 14;
const LEFT = 15;

const globals = globalThis as Record<string, unknown>;

globalsRestoredAfter(["requireUserSession"]);
globals.requireUserSession = async () => ({ sid: `bmo.sid=${READER}`, user: { name: "reader", id: READER }, administrator: false });

standIn("RECEIVER", (one) => {
  if (one.path.split("?")[0] === "/avatars") return answer({ items: [{ kind: "person", id: 40, takenAt: 5, set: false }], more: false });

  return answer({ code: "failed", error: "Not served here." }, 500);
});

const person = (user: number) => ({ user: String(user), name: `person-${user}`, organization: "team-a", jobTitle: "", rank: "", duty: "", posts: [], message: `said by ${user}` });
let membersFail = false;

standIn("WEB_SERVER", (one) => {
  const path = one.path.split("?")[0] ?? "";
  const account = path.match(/^\/users\/(\d+)$/)?.[1];
  const read = path.match(/^\/users\/(\d+)\/person$/)?.[1];

  if (account !== undefined) return answer({ user: account, name: `account-${account}`, fullName: "", administrator: false, senders: [] });
  if (read !== undefined) return answer(person(Number(read)));
  if (path === "/users/members") {
    if (membersFail) return answer({ code: "forbidden", error: "No company." }, 403);

    return answer({ members: [READER, PICTURED, BARE].map((user) => ({ user: String(user), name: `person-${user}`, organization: "team-a" })) });
  }
  if (path === "/users/senders") return answer({ users: [{ user: String(PICTURED), senders: [40] }] });

  return answer({ code: "failed", error: "Not served here." }, 500);
});

const page = await routeOf<PersonView>(import("../../../apps/web/server/api/people/[user].get"));
const read = async (user: number) => (await asked(page, { params: { user: String(user) } })).answer;

describe("a person's page", () => {
  test("reads a colleague with their message, the picture their account wears and the way to talk", async () => {
    expect(await read(PICTURED)).toMatchObject({ message: `said by ${PICTURED}`, picture: "/api/avatars/person/40?v=5", talk: true });
    expect(await read(BARE)).toMatchObject({ picture: null, talk: true });
  });

  test("offers no talk with the reader themselves, a person of another company or one who left", async () => {
    for (const user of [READER, ELSEWHERE, LEFT]) expect(await read(user)).toMatchObject({ user: String(user), talk: false });
  });

  test("still answers where the members cannot be read", async () => {
    membersFail = true;

    expect(await read(PICTURED)).toMatchObject({ name: `person-${PICTURED}`, talk: false });
  });
});
