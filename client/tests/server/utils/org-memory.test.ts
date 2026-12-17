import { describe, expect, test } from "bun:test";
import { createError } from "h3";

import { globalsRestoredAfter } from "../../support/globals";
import { answer, standIn } from "../../support/units";

import { fail } from "../../../apps/web/server/utils/fail";
import { decideCandidate, setBaseMemoryFixed } from "../../../apps/web/server/utils/base-memory";
import { acceptOrgMemory, dropOwnMemory, editOrgMemory, orgMemoryView, ownMemoryView, setOrgMemoryFixed, writeOrgMemory, writeOwnMemory } from "../../../apps/web/server/utils/org-memory";
import { wording } from "../../../apps/web/shared/wording";

import type { SignedIn } from "../../../apps/web/server/utils/accounts";

// A unit's org memory on the org memory tab (docs/web.md, 「System and organisation」, the org memory tab): the console asks the
// account service whether the reader writes the unit's memory before it reads or writes, names the brain write's
// standing from that answer, shows which unit's memory stands for each topic as the brain answers it for the path, and
// leaves a memory a service keeps under its own key as that service wrote it; a memory about one person of the unit is
// written shared, and a person writes their own shared memories into their home unit's org brain under the standing
// `person`. The account service and the brain are stood in for.

const globals = globalThis as Record<string, unknown>;

globalsRestoredAfter(["createError", "fail"]);
globals.createError = createError;
globals.fail = fail;

const COMPANY = 1;
const TEAM = 5;
const COMPANY_BRAIN = 10;
const TEAM_BRAIN = 20;
const BASE_BRAIN = 30;
const AGENT_BRAIN = 40;

// The users the account service says write the team's memory.
const writers = new Set(["7"]);

standIn("WEB_SERVER", (call) => {
  if (call.method === "POST" && call.path === "/checks/org-memory") {
    return answer({ allowed: writers.has(String(call.body?.user)), grant: `bmo_org_memory:${call.body?.unit}#may_write`, user: call.body?.user });
  }
  if (call.method === "GET" && call.path === `/units/${TEAM}/subtree`) {
    return answer({ units: [{ id: TEAM, heads: [{ user: "7", name: "writer-a" }], members: [{ user: "9", name: "member-c", left: false }, { user: "10", name: "member-gone", left: true }], concurrent: [] }] });
  }
  if (call.method === "GET" && call.path === "/users/9/unit") {
    const company = { id: COMPANY, name: "company-a" };

    return answer({ user: "9", company, unit: { id: TEAM, name: "team-a" }, path: [company, { id: TEAM, name: "team-a" }] });
  }
  if (call.method === "GET" && call.path === `/units/${TEAM}`) {
    const company = { id: COMPANY, name: "company-a" };

    return answer({ id: TEAM, name: "team-a", parent: COMPANY, company, path: [company, { id: TEAM, name: "team-a" }], children: [], heads: [], members: [], left: [], roles: [], concurrent: [] });
  }

  return answer({ code: "not-found", error: "no route" }, 404);
});

function row(id: number, brainId: number, extra: Record<string, unknown>): Record<string, unknown> {
  return { id, brainId, key: null, type: "fact", text: `memory ${id}`, subjects: [], locked: false, internalOnly: true, actorName: "writer-a", validFrom: 1_000, createdAt: 1_000, ...extra };
}

const HOURS = { type: "topic", key: "working-hours" };
const memories: Record<string, unknown>[] = [
  row(101, COMPANY_BRAIN, { key: "attendance-working-hours", subjects: [HOURS], locked: true }),
  row(201, TEAM_BRAIN, { subjects: [HOURS] }),
  row(202, TEAM_BRAIN, { type: "rumor" }),
  row(203, TEAM_BRAIN, { subjects: [{ type: "person", key: "9" }], shared: true }),
  row(301, BASE_BRAIN, { status: "pending", labels: { sourceBrainId: String(AGENT_BRAIN), sourceMemoryId: "401" } }),
  row(401, AGENT_BRAIN, { fixed: true })
];

const brain = standIn("ORG_BRAIN", (call) => {
  const url = new URL(call.path, "http://brain");

  if (call.method === "GET" && url.pathname === "/brains") {
    const id = { [String(COMPANY)]: COMPANY_BRAIN, [String(TEAM)]: TEAM_BRAIN, platform: BASE_BRAIN }[url.searchParams.get("agentKey") ?? ""];

    return answer({ items: id === undefined ? [] : [{ id }], more: false });
  }
  if (call.method === "GET" && url.pathname === "/org-topics") return answer([{ topic: "working-hours", brainId: COMPANY_BRAIN, locked: true, memories: [] }]);

  const listed = /^\/brains\/(\d+)\/memories$/.exec(url.pathname);

  if (call.method === "GET" && listed !== null) {
    const proposals = url.searchParams.get("type") === "rumor";
    const items = memories.filter((one) => one.brainId === Number(listed[1]) && (one.type === "rumor") === proposals);

    return answer({ items, more: false });
  }

  const one = /^\/brains\/(\d+)\/memories\/(\d+)$/.exec(url.pathname);

  if (call.method === "GET" && one !== null) return answer(memories.find((each) => each.id === Number(one[2])));
  if (call.method === "POST") return answer({ id: 900 }, 201);
  if (call.method === "PUT" || call.method === "DELETE") return answer({ id: 900 });
  if (call.method === "PATCH") return answer({ id: 900 });

  return answer({ code: "not-found", error: "no route" }, 404);
});

const WRITER: SignedIn = { name: "writer-a", id: 7, administrator: false };
const MEMBER: SignedIn = { name: "member-b", id: 8, administrator: false };
const PERSON: SignedIn = { name: "member-c", id: 9, administrator: false };
const DRAFT = { text: "Weekly report by Friday", topic: null, locked: false, internalOnly: true, about: null };

describe("a unit's org memory", () => {
  test("shows the unit's own memories, its proposals and the path's, each with the unit standing for its topic", async () => {
    const view = await orgMemoryView(WRITER, TEAM);

    expect(view.own.map((one) => [one.id, one.standsInstead, one.about])).toEqual([
      [201, { id: COMPANY, name: "company-a", locked: true }, null],
      [203, null, { user: "9", name: "member-c" }]
    ]);
    expect(view.people).toEqual([{ user: "9", name: "member-c" }, { user: "7", name: "writer-a" }]);
    expect(view.proposals.map((one) => one.id)).toEqual([202]);
    expect(view.inherited.map((group) => [group.unit.id, group.memories.map((one) => [one.id, one.standsInstead, one.source])])).toEqual([
      [COMPANY, [[101, null, wording("org_memory.label.source_work_pattern")]]]
    ]);
    expect(view.topics).toEqual(["working-hours"]);
  });

  test("refuses a reader who writes the unit's memory not, asking the brain nothing", async () => {
    const before = brain.asked.length;

    await expect(orgMemoryView(MEMBER, TEAM)).rejects.toMatchObject({ statusCode: 403 });
    expect(brain.asked.length).toBe(before);
  });

  test("names a writer's standing as head, accepts a proposal as a fact, and leaves a service's memory as it wrote it", async () => {
    brain.asked.length = 0;

    await writeOrgMemory(WRITER, TEAM, DRAFT);
    await acceptOrgMemory(WRITER, TEAM, 202);
    await expect(editOrgMemory(WRITER, TEAM, 101, DRAFT)).rejects.toMatchObject({ statusCode: 409 });

    const posted = brain.asked.filter((call) => call.method === "POST").map((call) => [call.path, call.body]);

    expect(posted).toEqual([
      [`/brains/${TEAM_BRAIN}/memories`, { type: "fact", text: DRAFT.text, actorName: "writer-a", subjects: [], locked: false, internalOnly: true, shared: false, standing: "head" }],
      [`/brains/${TEAM_BRAIN}/memories/202/versions`, { type: "fact", actorName: "writer-a", standing: "head" }]
    ]);
  });
});

describe("a memory that may not be overwritten", () => {
  const ADMINISTRATOR: SignedIn = { name: "writer-a", id: 7, administrator: true };
  const written = (): unknown[][] => brain.asked.filter((call) => call.method !== "GET").map((call) => [call.method, call.path, call.body]);

  test("is set and lifted by a writer of the unit, under the writer's standing, and by no one else", async () => {
    brain.asked.length = 0;

    await setOrgMemoryFixed(WRITER, TEAM, 201, true);
    await setOrgMemoryFixed(WRITER, TEAM, 201, false);
    await expect(setOrgMemoryFixed(MEMBER, TEAM, 201, false)).rejects.toMatchObject({ statusCode: 403 });

    expect(written()).toEqual([
      ["PUT", `/brains/${TEAM_BRAIN}/memories/201/fixed`, { actorName: "writer-a", standing: "head" }],
      ["DELETE", `/brains/${TEAM_BRAIN}/memories/201/fixed`, null]
    ]);
  });

  test("is never set on a service's own memory, which is lifted all the same", async () => {
    brain.asked.length = 0;

    await expect(setOrgMemoryFixed(WRITER, TEAM, 101, true)).rejects.toMatchObject({ statusCode: 409 });
    await setOrgMemoryFixed(WRITER, TEAM, 101, false);

    expect(written().map((call) => call[0])).toEqual(["DELETE"]);
  });

  test("of the base is the administrator's, and keeps a candidate raised from it from being discarded", async () => {
    brain.asked.length = 0;

    await expect(setBaseMemoryFixed(WRITER, 301, true)).rejects.toMatchObject({ statusCode: 403 });
    await expect(decideCandidate(ADMINISTRATOR, 301, "drop")).rejects.toMatchObject({ statusCode: 409, message: expect.stringContaining(wording("org_memory.error.fixed")) });
    await setBaseMemoryFixed(ADMINISTRATOR, 301, true);

    expect(written()).toEqual([["PUT", `/brains/${BASE_BRAIN}/memories/301/fixed`, { actorName: "writer-a", standing: "head" }]]);
  });
});

describe("a memory about one person", () => {
  test("is written shared about a person standing in the unit or under it, and refused for anyone else", async () => {
    brain.asked.length = 0;

    await writeOrgMemory(WRITER, TEAM, { ...DRAFT, text: "Prefers mail to calls", about: "9" });
    await expect(writeOrgMemory(WRITER, TEAM, { ...DRAFT, about: "10" })).rejects.toMatchObject({ statusCode: 409 });
    await expect(writeOrgMemory(WRITER, TEAM, { ...DRAFT, about: "77" })).rejects.toMatchObject({ statusCode: 409 });

    const posted = brain.asked.filter((call) => call.method === "POST").map((call) => call.body);

    expect(posted).toEqual([
      { type: "fact", text: "Prefers mail to calls", actorName: "writer-a", subjects: [{ type: "person", key: "9" }], locked: false, internalOnly: true, shared: true, standing: "head" }
    ]);
  });

  test("of the person's own is read, written and dropped in their home unit's org brain under their own standing", async () => {
    brain.asked.length = 0;

    const own = await ownMemoryView(PERSON);

    expect(own).toEqual({ unit: { id: TEAM, name: "team-a" }, memories: [{ id: 203, text: "memory 203", writtenAt: 1_000, fixed: false }] });

    await writeOwnMemory(PERSON, "Reached by chat first");
    await dropOwnMemory(PERSON, 203);

    const written = brain.asked.filter((call) => call.method !== "GET").map((call) => [call.method, call.path, call.body]);

    expect(written).toEqual([
      ["POST", `/brains/${TEAM_BRAIN}/memories`, { type: "fact", text: "Reached by chat first", actorName: "member-c", subjects: [{ type: "person", key: "9" }], internalOnly: true, shared: true, standing: "person" }],
      ["PATCH", `/brains/${TEAM_BRAIN}/memories/203`, { status: "invalidated", actorName: "member-c", standing: "person" }]
    ]);
  });

  test("leaves a person in no unit with nothing to share", async () => {
    expect(await ownMemoryView(MEMBER)).toEqual({ unit: null, memories: [] });
    await expect(writeOwnMemory(MEMBER, "Anything")).rejects.toMatchObject({ statusCode: 409 });
  });
});
