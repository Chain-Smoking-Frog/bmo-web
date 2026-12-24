import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { asked, routeOf } from "../../support/nitro";
import { globalsRestoredAfter } from "../../support/globals";
import { answer, standIn } from "../../support/units";

import type { JobQuestion, QuestionReading } from "../../../apps/web/shared/types";
import type { RouteEvent } from "../../support/nitro";

// A job's question naming the account whose person answers it (docs/web.md, 「Access」, 「The questions window」): it is
// that account's login's alone to read, answer and pause, a member holding no section included, and no other
// login's, the administrator's included; the card names that person. A question naming no account stays the live
// section's and the administrator's, and no member of their own reaches it.

const OWNER = 1;
const MEMBER = 3;

const row = (id: number, addresseeAccount: string | null) => ({
  id,
  itemId: 9,
  askerName: "pc-agent",
  addressee: "person",
  addresseeAccount,
  text: "Run it on desk?",
  choices: ["Run it", "Do not run it"],
  recommendation: null,
  createdAt: 1,
  dueAt: null,
  state: "open",
  toldByAsker: false,
  heardThrough: null,
  readdressedBy: null,
  readdressedAt: null
});

const UNNAMED = row(5, null);
const MEMBERS = row(7, String(MEMBER));
const OWNERS = row(8, String(OWNER));
// One whose item its reader does not view, which bmo-job refuses them, and one it holds none of.
const UNVIEWED = 98;
const ABSENT = 99;
const ROWS = [UNNAMED, MEMBERS, OWNERS];

standIn("WEB_SERVER", (one) => {
  if (one.path === `/users/${MEMBER}`) return answer({ user: String(MEMBER), name: "tester", fullName: "person-b", administrator: false, senders: [] });

  return answer({ code: "not-found", error: "No such user." }, 404);
});

const job = standIn("JOB", (one) => {
  const url = new URL(one.path, "http://job");
  const id = Number(/^\/questions\/(\d+)/.exec(url.pathname)?.[1]);
  const question = ROWS.find((held) => held.id === id);

  if (url.pathname === "/questions" && one.method === "GET") {
    return answer({ items: ROWS.filter((held) => held.state === url.searchParams.get("state")), more: false });
  }
  if (id === UNVIEWED) return answer({ code: "forbidden", error: "Not yours to view." }, 403);
  if (id === ABSENT) return answer({ code: "not-found", error: "No such question." }, 404);
  if (question === undefined) return answer({ code: "failed", error: "Not served here." }, 500);
  if (url.pathname.endsWith("/replies") && one.method === "GET") return answer({ items: [], more: false });
  if (url.pathname.endsWith("/replies") && one.method === "POST") return answer({ id: 1, text: one.body?.text, settles: true, createdAt: 1 }, 201);
  if (one.method === "PATCH") return answer({ ...question, state: one.body?.state });
  if (one.method === "GET") return answer(question);

  return answer({ code: "failed", error: "Not served here." }, 500);
});

const globals: Record<string, unknown> = globalThis;
let session: Record<string, unknown> = {};

globalsRestoredAfter(["requireUserSession"]);
globals.requireUserSession = async () => session;

const list = await routeOf<JobQuestion[]>(import("../../../apps/web/server/api/questions.get"));
const one = await routeOf<QuestionReading>(import("../../../apps/web/server/api/questions/[id].get"));
const ACTS: { name: string; handler: (event: RouteEvent) => Promise<unknown>; body: (id: number) => unknown }[] = [
  { name: "answer", handler: await routeOf(import("../../../apps/web/server/api/questions.post")), body: (id) => ({ id, chosen: 0 }) },
  { name: "pause", handler: await routeOf(import("../../../apps/web/server/api/question-pause.post")), body: (id) => ({ id, paused: true }) }
];

const OWNER_SESSION = { user: { name: "owner", id: OWNER }, sid: "bmo.sid=owner", administrator: true };
const MEMBER_SESSION = { user: { name: "tester", id: MEMBER }, sid: "bmo.sid=member", administrator: false };
// The route scope's word for a member who does not hold the live section.
const OWN_ONLY = { questionsOwnOnly: true };

const writes = () => job.asked.filter((one) => one.method !== "GET");

describe("a question naming the account that answers it", () => {
  test("is listed for that account's member alone, with that person's name, and no unnamed one beside it", async () => {
    session = MEMBER_SESSION;

    const read = await asked(list, { context: OWN_ONLY });

    expect(read.answer?.map((question) => [question.id, question.answerer])).toEqual([[MEMBERS.id, { name: "person-b" }]]);
  });

  test("is left out of the administrator's list where it names another account, which still lists its own and the unnamed", async () => {
    session = OWNER_SESSION;

    const read = await asked(list, {});

    expect(read.answer?.map((question) => [question.id, question.answerer]).toSorted()).toEqual([
      [UNNAMED.id, null],
      [OWNERS.id, { name: null }]
    ]);
  });

  test("is read by its number by its account's member, and any other reads as one there is none of", async () => {
    const read = async (id: number, context: Record<string, unknown> = {}) => {
      const { status, answer: reading } = await asked(one, { params: { id: String(id) }, context });

      return { status, reading };
    };
    const gone: { status: number; reading: QuestionReading } = { status: 200, reading: { state: "gone", question: null } };

    session = MEMBER_SESSION;
    expect(await read(MEMBERS.id, OWN_ONLY)).toMatchObject({ status: 200, reading: { state: "waiting", question: { id: MEMBERS.id, answerer: { name: "person-b" } } } });
    for (const id of [UNNAMED.id, OWNERS.id, UNVIEWED, ABSENT]) expect(await read(id, OWN_ONLY)).toEqual(gone);

    session = OWNER_SESSION;
    expect(await read(MEMBERS.id)).toEqual(gone);
  });

  for (const act of ACTS) {
    test(`is its account's member's to ${act.name}, holding no section`, async () => {
      session = MEMBER_SESSION;
      job.asked.length = 0;

      expect((await asked(act.handler, { body: act.body(MEMBERS.id), context: OWN_ONLY })).status).toBe(200);
      expect(writes().length).toBeGreaterThan(0);
    });

    test(`is not the administrator's to ${act.name} where it names another account, nothing written`, async () => {
      session = OWNER_SESSION;
      job.asked.length = 0;

      expect(await asked(act.handler, { body: act.body(MEMBERS.id) })).toMatchObject({ status: 409, message: wording("question.error.not_put_to_owner") });
      expect(writes()).toEqual([]);
    });

    test(`leaves a member of their own no unnamed question or another account's to ${act.name}`, async () => {
      session = MEMBER_SESSION;
      job.asked.length = 0;

      for (const id of [UNNAMED.id, OWNERS.id]) {
        expect((await asked(act.handler, { body: act.body(id), context: OWN_ONLY })).status).toBe(409);
      }
      expect(writes()).toEqual([]);
    });
  }
});
