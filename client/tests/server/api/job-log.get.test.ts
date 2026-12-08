import { describe, expect, test } from "bun:test";

import { asked, routeOf, testerAdministers } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { AgentLogPage } from "../../../apps/web/shared/types";

// The tester signed in is a platform administrator, as the relation store answers it.
testerAdministers();

// A job's own log, read by the job (docs/web.md, 「Where the log comes from」). What is pinned here is the shape the
// agency answers a live job in: its lines carry their job and no run (`runId` 0), they stand under the role agent
// that did the work rather than the checkout whose name the run ledger puts on the run, and the job may hold no run
// name at all. Every page is asked for the job alone, so none of that reaches a screen.

const at = 1_790_000_000_000;
const FIRST = 2_001;
const COUNT = 60;

function lineOf(index: number, id = FIRST + index): Record<string, unknown> {
  return {
    id,
    runId: 0,
    jobId: 77,
    agentName: "coder-07",
    kind: index % 4 === 3 ? "tool-result" : "text",
    text: `line ${index + 1}`,
    at: at + index * 1_000,
    fields: { run: "job-77" },
    metadata: null
  };
}

const LINES: Record<string, unknown>[] = Array.from({ length: COUNT }, (_, index) => lineOf(index));

// The job as the agency holds it: no run name and no ledger row, which is how a job whose turn has published none
// stands, and an agent no screen was opened under.
const JOB = {
  id: 77,
  itemId: 3_989,
  leaseId: 3,
  holderName: "owner",
  assignmentId: 9,
  workerName: "bmo-web-w2",
  repositoryName: "bmo-web",
  roleName: "coder",
  agentName: "coder-07",
  sessionId: "bmo-web-w2@run:4975",
  runId: null,
  runName: null,
  roomId: null,
  state: "running",
  outcome: null,
  report: null,
  tokenCount: 0,
  startedAt: at,
  endedAt: null
};

const agency = standIn("AGENCY", (one) => {
  const url = new URL(one.path, "http://agency");

  // Whose agent the read is for: the names here are seats, not supervisors.
  if (url.pathname === "/supervisors") return answer({ items: [], more: false });
  // The job's agent stands among a role's agents, filed under the reader's account.
  if (url.pathname === "/roles") return answer({ roles: [{ name: "coder", agents: [{ name: JOB.agentName, ownerAccount: 1 }] }], bundles: [], lines: [] });

  if (url.pathname === "/jobs/77") return answer(JOB);

  if (url.pathname === "/log-lines") {
    if (url.searchParams.get("jobId") !== "77") return answer({ items: [], more: false });

    const limit = Number(url.searchParams.get("limit") ?? "500");
    const before = url.searchParams.get("before");
    const after = url.searchParams.get("after");

    if (after !== null) {
      const newer = LINES.filter((line) => (line.id as number) > Number(after));

      return answer({ items: newer.slice(0, limit), more: newer.length > limit });
    }

    // The agency reads the page just before a line id: the last lines under it, oldest first.
    const older = before === null ? LINES : LINES.filter((line) => (line.id as number) < Number(before));

    return answer({ items: older.slice(-limit), more: older.length > limit });
  }

  return answer({ code: "not-found", error: "no route" }, 404);
});

// The paths the agency was asked, the read of whose agent this is — which the route asks before any other — apart.
const askedPaths = (): string[] => agency.asked.map((one) => one.path).filter((path) => !["/supervisors", "/roles"].includes(path.split("?")[0] ?? ""));

// The calls among them that are none of the console's own hunt for where the job stood at a moment: each probe of
// that hunt asks `limit=1` and nothing beside it.
const pageReads = (): string[] => askedPaths().filter((path) => !(path.includes("limit=1&") || path.endsWith("limit=1")));

const log = await routeOf<AgentLogPage>("../../apps/web/server/api/jobs/[id]/log.get");

describe("a job's own log", () => {
  test("opens on its newest lines, asked for the job alone", async () => {
    agency.asked.length = 0;

    const read = await asked(log, { params: { id: "77" }, query: { limit: 20 } });

    expect(askedPaths()).toEqual(["/jobs/77", `/log-lines?jobId=77&limit=20&before=${Number.MAX_SAFE_INTEGER}`]);
    expect(read.answer?.lines.map((line) => line.id)).toEqual(ids(40, 20));
    expect(read.answer?.hasMore).toBe(true);
    expect(read.answer?.unavailable).toBeUndefined();
    // Each line names itself by the run its job's lines carry, under the agent that wrote it.
    expect(read.answer?.lines[0]).toMatchObject({ agent: "coder-07", run: "job-77", kind: "text" });
  });

  test("reads the job's older lines before the oldest line held", async () => {
    const oldest = (await asked(log, { params: { id: "77" }, query: { limit: 5 } })).answer?.lines[0]!;

    agency.asked.length = 0;

    const back = await asked(log, { params: { id: "77" }, query: { limit: 5, before: oldest.id } });

    expect(askedPaths()).toEqual(["/jobs/77", `/log-lines?jobId=77&limit=5&before=${oldest.id}`]);
    expect(back.answer?.lines.map((line) => line.id)).toEqual([0, 1, 2, 3, 4].map((step) => oldest.id - 5 + step));
  });

  test("reads from the job's first line where a screen opens at its place", async () => {
    agency.asked.length = 0;

    const read = await asked(log, { params: { id: "77" }, query: { limit: 5, after: 0 } });

    // An id of nought names no line: this is the read from the start, not the newest page asked another way.
    expect(askedPaths()).toEqual(["/jobs/77", "/log-lines?jobId=77&limit=5&after=0"]);
    expect(read.answer?.lines.map((line) => line.id)).toEqual([2_001, 2_002, 2_003, 2_004, 2_005]);
  });

  test("follows the lines that land after the newest one held", async () => {
    const newest = FIRST + COUNT - 1;

    LINES.push(lineOf(COUNT, 2_100));

    try {
      agency.asked.length = 0;

      const read = await asked(log, { params: { id: "77" }, query: { limit: 50, after: newest } });

      expect(askedPaths()).toEqual(["/jobs/77", `/log-lines?jobId=77&limit=50&after=${newest}`]);
      expect(read.answer?.lines.map((line) => line.id)).toEqual([2_100]);
    } finally {
      LINES.pop();
    }
  });

  test("answers as no job for a number the agency holds none of, and refuses a number that is none", async () => {
    expect((await asked(log, { params: { id: "91" } })).status).toBe(404);
    expect((await asked(log, { params: { id: "not-a-job" } })).status).toBe(400);
  });
});

// One stage's part of a job that ran several, held between the two moments the item's review says its turn stood
// between (docs/web.md, 「The co-work step dialog」). The stand-in's lines are written one second apart from
// 1_790_000_000, so line 2_021 stands at 1_790_000_020 and the stretch 1_790_000_020 to 1_790_000_024 holds five.
describe("a job's log held to a stretch of it", () => {
  const FROM = 1_790_000_020;
  const TO = 1_790_000_024;

  test("opens on its first line, and says no newer line waits past its last", async () => {
    agency.asked.length = 0;

    const read = await asked(log, { params: { id: "77" }, query: { limit: 50, after: 0, from: FROM, to: TO } });

    expect(read.answer?.lines.map((line) => line.id)).toEqual([2_021, 2_022, 2_023, 2_024, 2_025]);
    expect(read.answer?.hasMore).toBe(false);
    // What the agency is asked with is a line id and never a moment, which it cannot narrow a job by. The job is
    // read first, to hold the reader to the agent its lines stand under.
    expect(pageReads()).toEqual(["/jobs/77", "/log-lines?jobId=77&limit=50&after=2020"]);
  });

  test("brings nothing to a reader standing on its last line, though the job has written past it", async () => {
    const read = await asked(log, { params: { id: "77" }, query: { limit: 20, after: 2_025, from: FROM, to: TO } });

    expect(read.answer?.lines).toEqual([]);
    expect(read.answer?.hasMore).toBe(false);
  });

  test("keeps the newest page it opens on, asked with no cursor at all, within the stretch", async () => {
    const read = await asked(log, { params: { id: "77" }, query: { limit: 10, from: 1_790_000_055, to: 1_790_000_059 } });

    expect(read.answer?.lines.map((line) => line.id)).toEqual([2_056, 2_057, 2_058, 2_059, 2_060]);
    expect(read.answer?.hasMore).toBe(false);
  });

  test("reads back no further than where it opens", async () => {
    const read = await asked(log, { params: { id: "77" }, query: { limit: 5, before: 2_030, from: FROM, to: TO } });

    expect(read.answer?.lines.map((line) => line.id)).toEqual([2_021, 2_022, 2_023, 2_024, 2_025]);
    expect(read.answer?.hasMore).toBe(false);
  });

  test("answers nothing at all, and no page waiting, for a stretch the job has not reached", async () => {
    const read = await asked(log, { params: { id: "77" }, query: { limit: 20, after: 0, from: 1_790_000_900 } });

    expect(read.answer?.lines).toEqual([]);
    expect(read.answer?.hasMore).toBe(false);
  });

  test("runs a stretch with no close on to the job's newest line", async () => {
    const read = await asked(log, { params: { id: "77" }, query: { limit: 5, after: 0, from: 1_790_000_057 } });

    expect(read.answer?.lines.map((line) => line.id)).toEqual([2_058, 2_059, 2_060]);
    expect(read.answer?.hasMore).toBe(false);
  });
});

// The ids of `count` lines counting from the line `from` steps past the job's first.
function ids(from: number, count: number): number[] {
  return Array.from({ length: count }, (_, index) => FIRST + from + index);
}
