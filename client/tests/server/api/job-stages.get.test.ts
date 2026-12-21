import { describe, expect, test } from "bun:test";

import { asked, routeOf, testerAdministers } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { JobStageSeat, JobStages } from "../../../apps/web/shared/types";

// The tester signed in is a platform administrator, as the relation store answers it.
testerAdministers();

// The stages of one job, as the job modal's stage list reads them (docs/web.md, 「Where the log comes from」):
// the plan the job's review carries, each stage with the seat its own send took, what its sends took by the run
// ledger, and its newest report and its rejections from the item's review.

const at = 1_790_000_000_000;

// The plan's sentences are the orderer's own words — data, not the pack's — and the seats what each stage's send
// took, as the agency's review answers them (the agency's `docs/job-review.md`, 「Stages」).
const SEATS: [JobStageSeat, JobStageSeat, JobStageSeat] = [
  { key: "investigation", role: "seeker", agent: "seeker-01", provider: "road-a", model: "model-a", taken: true, part: null, partIndex: null, parts: null },
  { key: "implementation", role: "coder", agent: "coder-07", provider: "road-b", model: "model-b", taken: true, part: null, partIndex: null, parts: null },
  { key: "verification", role: "reviewer", agent: null, provider: null, model: null, taken: false, part: null, partIndex: null, parts: null }
];

function jobRow(over: Record<string, unknown> = {}) {
  return {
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
    endedAt: null,
    review: { stages: ["investigate", "implement", "verify"], stage: 2, round: 2, check: null, rejections: 1, question: null, parked: false, stageSeats: SEATS },
    ...over
  };
}

// One ledger row of the job's run; `stage` stands only where the agency stamped one.
function runRow(id: number, stage: number | undefined, startedAt: number, endedAt: number | null) {
  return { id, unitName: "job-77", startedAt, endedAt, counts: null, usage: null, ...(stage === undefined ? {} : { stage }) };
}

// One entry of the item's review, written at `createdAt` epoch milliseconds.
function reviewRow(id: number, kind: string, stage: number | null, ref: string | null, createdAt: number, over: Record<string, unknown> = {}) {
  return { id, kind, stage, round: 1, body: `${kind} ${id}`, actorName: "supervisor-a", labels: {}, ref, createdAt, ...over };
}

let job = jobRow();
let runs: Record<string, unknown>[] = [];
let reviews: Record<string, unknown>[] = [];
let reviewsFail = false;
let runsFail = false;

const agency = standIn("AGENCY", (one) => {
  const url = new URL(one.path, "http://agency");

  // Whose agent the read is for: the names here are seats, not supervisors.
  if (url.pathname === "/supervisors") return answer({ items: [], more: false });
  if (url.pathname === "/roles") return answer({ roles: [{ name: "coder", agents: [{ name: "coder-07", ownerAccount: 1 }] }], bundles: [], lines: [] });

  if (url.pathname === "/jobs/77") return answer(job);
  if (url.pathname === "/runs") return runsFail ? answer({ code: "internal-server-error", error: "the ledger does not answer" }, 500) : answer({ items: runs, more: false });

  return answer({ code: "not-found", error: "no route" }, 404);
});

const jobUnit = standIn("JOB", (one) => {
  const reviewed = /^\/items\/(\d+)\/reviews/.exec(one.path);

  if (reviewed === null) return answer({ code: "not-found", error: "no route" }, 404);
  if (reviewsFail) return answer({ code: "internal-server-error", error: "the review does not answer" }, 500);

  return answer({ items: reviews, more: false });
});

// The paths the agency was asked, the reads of whose agent this is — which the route asks before any other — apart.
const askedPaths = (): string[] => agency.asked.map((one) => one.path).filter((path) => !["/supervisors", "/roles"].includes(path.split("?")[0] ?? ""));

const stages = await routeOf<JobStages>(import("../../../apps/web/server/api/jobs/[id]/stages.get"));

describe("the stages of a job", () => {
  test("stands each stage with its seat, its ledger time, its report and its rejections", async () => {
    job = jobRow();
    runs = [runRow(11, 1, at + 1_000, at + 31_000), runRow(12, 2, at + 40_000, null)];
    reviews = [
      reviewRow(1, "report", 1, "job:77", at + 32_000, { body: "the field is read" }),
      reviewRow(2, "rejection", 1, "job:77", at + 36_000, { body: "once more" })
    ];
    agency.asked.length = 0;
    jobUnit.asked.length = 0;

    const read = await asked(stages, { params: { id: "77" } });

    // The job first, to hold the reader to the agent its lines stand under; then its sends' rows by the run's one
    // name, and the item's review.
    expect(askedPaths()).toEqual(["/jobs/77", "/runs?names=job-77&limit=500"]);
    expect(jobUnit.asked.map((one) => one.path)).toEqual(["/items/3989/reviews?limit=500"]);

    expect(read.answer?.job).toBe(77);
    expect(read.answer?.stages.length).toBe(3);

    // The stage over: its time is the ledger's, its report and its one rejection the review's, its seat its own send's.
    expect(read.answer?.stages[0]).toEqual({
      n: 1,
      label: "investigate",
      seat: SEATS[0],
      state: "done",
      seconds: 30,
      waited: 1,
      waiting: false,
      rejections: 1,
      report: { body: "the field is read", actor: "supervisor-a", at: 1_790_000_032 }
    });

    // The stage under way, and the stage after it that the work has not come to.
    expect(read.answer?.stages[1]).toMatchObject({
      n: 2,
      seat: SEATS[1],
      state: "running",
      waited: 9,
      waiting: false,
      rejections: 0,
      report: null
    });
    expect(read.answer?.stages[2]).toEqual({
      n: 3,
      label: "verify",
      seat: SEATS[2],
      state: "waiting",
      seconds: null,
      waited: null,
      waiting: false,
      rejections: 0,
      report: null
    });
  });

  test("counts the wait for a seat to the reading, apart from any time worked", async () => {
    const started = Date.now() - 600_000;

    job = jobRow({ startedAt: started });
    runs = [runRow(11, 1, started + 20_000, started + 100_000)];
    reviews = [reviewRow(1, "report", 1, "job:77", started + 101_000), reviewRow(2, "pass", 1, "job:77", started + 300_000)];

    const read = await asked(stages, { params: { id: "77" } });

    expect(read.answer?.stages[0]).toMatchObject({ seconds: 80, waited: 20, waiting: false });
    expect(read.answer?.stages[1]).toMatchObject({ state: "running", seconds: null, waiting: true });
    expect(read.answer!.stages[1]!.waited).toBeGreaterThanOrEqual(300);
    expect(read.answer!.stages[1]!.waited).toBeLessThan(360);

    // The first stage of a job with no run yet waits from the job's start.
    job = jobRow({ startedAt: started, review: { stages: ["investigate", "implement"], stage: 1, stageSeats: SEATS } });
    runs = [];
    reviews = [];

    const first = await asked(stages, { params: { id: "77" } });

    expect(first.answer?.stages[0]).toMatchObject({ seconds: null, waiting: true });
    expect(first.answer!.stages[0]!.waited).toBeGreaterThanOrEqual(600);
  });

  test("times a stage by its reports' moments where the ledger stamps no stage", async () => {
    // An agency that stamps no stage on its runs (docs/boundary.md, 「An item's jobs, and the job a stage ran
    // in」): the report of the stage before opens a stage's send and its own report closes it, the job's own start
    // opening the first.
    job = jobRow({ review: { stages: ["investigate", "implement", "verify"], stage: 3, round: 1, check: null, rejections: 0, question: null, parked: false, stageSeats: SEATS } });
    runs = [runRow(11, undefined, at + 1_000, at + 31_000), runRow(12, undefined, at + 40_000, at + 71_000)];
    reviews = [reviewRow(1, "report", 1, "job:77", at + 32_000), reviewRow(2, "report", 2, "job:77", at + 72_000)];

    const read = await asked(stages, { params: { id: "77" } });

    expect(read.answer?.stages[0]).toMatchObject({ state: "done", seconds: 32 });
    expect(read.answer?.stages[1]).toMatchObject({ state: "done", seconds: 40 });
    expect(read.answer?.stages[2]).toMatchObject({ state: "running" });
  });

  test("answers no time for a stage neither the ledger nor the review times", async () => {
    // Nothing stamped the stages and no report named them: a passed stage is not given a time that says its send
    // still goes, and a running one whose opening no report names stands without one too.
    job = jobRow();
    runs = [];
    reviews = [];

    const read = await asked(stages, { params: { id: "77" } });

    expect(read.answer?.stages[0]).toMatchObject({ state: "done", seconds: null });
    expect(read.answer?.stages[1]).toMatchObject({ state: "running", seconds: null, waited: null, waiting: false });
    expect(read.answer?.stages[2]).toMatchObject({ state: "waiting", seconds: null });
  });

  test("stands the stages without seats an agency that answers none leaves them with", async () => {
    job = jobRow({ review: { stages: ["investigate", "implement", "verify"], stage: 2, round: 1, check: null, rejections: 0, question: null, parked: false } });
    runs = [];
    reviews = [];

    const read = await asked(stages, { params: { id: "77" } });

    expect(read.answer?.stages.map((one) => one.seat)).toEqual([null, null, null]);
  });

  test("keeps another job's entries out of the stages, and reads an old agency's nameless ones", async () => {
    // Entries naming another job are none of this one's; entries naming no job at all — written before the agency
    // carried the job in the reference — are read for every job of the item alike.
    job = jobRow();
    runs = [];
    reviews = [
      reviewRow(1, "report", 1, "job:88", at + 32_000),
      reviewRow(2, "rejection", 1, "job:88", at + 36_000),
      reviewRow(3, "report", 1, null, at + 34_000, { body: "read at last" })
    ];

    const read = await asked(stages, { params: { id: "77" } });

    expect(read.answer?.stages[0]).toMatchObject({ rejections: 0, report: { body: "read at last", at: 1_790_000_034 } });
  });

  test("stands no stages for a job of one stage, which runs no plan of them", async () => {
    job = jobRow({ review: { stages: [], stage: null, round: 1, check: null, rejections: 0, question: null, parked: false, stageSeats: [] } });
    runs = [];
    reviews = [];

    const read = await asked(stages, { params: { id: "77" } });

    expect(read.answer).toEqual({ job: 77, stages: [] });
  });

  test("fails the read, as the unit refused it, when the item's review cannot be read", async () => {
    job = jobRow();
    runs = [runRow(11, 1, at + 1_000, at + 31_000)];
    reviews = [];
    reviewsFail = true;

    try {
      const read = await asked(stages, { params: { id: "77" } });

      expect(read.status).toBeGreaterThanOrEqual(500);
      expect(read.answer).toBeNull();
    } finally {
      reviewsFail = false;
    }
  });

  test("fails the read, as the unit refused it, when the run ledger cannot be read", async () => {
    job = jobRow();
    runs = [];
    reviews = [];
    runsFail = true;

    try {
      const read = await asked(stages, { params: { id: "77" } });

      expect(read.status).toBeGreaterThanOrEqual(500);
      expect(read.answer).toBeNull();
    } finally {
      runsFail = false;
    }
  });

  test("answers as no job for a number the agency holds none of, and refuses a number that is none", async () => {
    expect((await asked(stages, { params: { id: "91" } })).status).toBe(404);
    expect((await asked(stages, { params: { id: "not-a-job" } })).status).toBe(400);
  });
});
