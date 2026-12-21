import { describe, expect, test } from "bun:test";

import "../../support/nitro";
import { answer, standIn } from "../../support/units";

// What the runs an item's jobs left say of each stage of its plan: the console reads the item's jobs, then the runs
// they left off the ledger by their names, and folds every send's time, calls and spend into the stage its row names
// (the agency's `docs/api.md`, 「runs」; docs/web.md, 「The progress stepper」). The send going now adds what the job's
// lines written since its open run started hold (docs/boundary.md, 「What a job has called and spent so far」), and
// an agency that answers no stage leaves the item with no stage to show.

// A fixed moment in the ledger's epoch milliseconds; open runs hang off the real now, which the read counts to.
const T0 = 1_780_000_000_000;

const jobRow = (id: number, itemId: number, over: Record<string, unknown> = {}) => ({
  id,
  itemId,
  state: "ended",
  outcome: "ok",
  startedAt: T0 + id * 1_000,
  endedAt: T0 + id * 1_000 + 60_000,
  runName: null,
  agentName: "worker-a",
  workerName: null,
  roleName: "worker-a",
  repositoryName: null,
  usage: null,
  ...over
});

// One ledger row; `stage` stands only where the agency answers one.
const runRow = (id: number, unit: string, stage: number | undefined, startedAt: number, endedAt: number | null, counts: unknown, usage: unknown) => ({
  id,
  unitName: unit,
  startedAt,
  endedAt,
  counts,
  usage,
  ...(stage === undefined ? {} : { stage })
});

const toolResult = (id: number, at: number) => ({ id, kind: "tool-result", text: "{}", at, metadata: null });
const spentLine = (id: number, at: number, requestId: string, input: number, output: number, cache: { read: number; write: number } | null = { read: 0, write: 0 }) => ({
  id,
  kind: "answer",
  text: "done",
  at,
  metadata: {
    request: {
      id: requestId,
      usage: { input_tokens: input, output_tokens: output, ...(cache === null ? {} : { cache_read_input_tokens: cache.read, cache_creation_input_tokens: cache.write }) }
    }
  }
});

let jobs = new Map<number, unknown[]>();
let lines = new Map<number, unknown[]>();
let runsAnswer: (before: string | null) => { items: unknown[]; more: boolean } = () => ({ items: [], more: false });
let runsFail = false;

const agency = standIn("AGENCY", (one) => {
  const url = new URL(one.path, "http://agency");

  if (url.pathname === "/jobs") return answer({ items: jobs.get(Number(url.searchParams.get("itemId"))) ?? [], more: false });

  if (url.pathname === "/log-lines") {
    const held = lines.get(Number(url.searchParams.get("jobId"))) ?? [];
    const after = Number(url.searchParams.get("after") ?? "0");

    return answer({ items: held.filter((line) => (line as { id: number }).id > after), more: false });
  }

  if (url.pathname === "/runs") {
    if (runsFail) return answer({ code: "internal-server-error", error: "the ledger does not answer" }, 500);

    return answer(runsAnswer(url.searchParams.get("before")));
  }

  return answer({ code: "not-found", error: "no such route" }, 404);
});

// The item's review by item number: the reports that tell the stage a send the ledger stamped no stage on worked.
let reviews = new Map<number, unknown[]>();
let reviewsFail = false;

standIn("JOB", (one) => {
  const reviewed = /^\/items\/(\d+)\/reviews/.exec(one.path);

  if (reviewed === null) return answer({ code: "not-found", error: "no such route" }, 404);
  if (reviewsFail) return answer({ code: "internal-server-error", error: "the review does not answer" }, 500);

  return answer({ items: reviews.get(Number(reviewed[1])) ?? [], more: false });
});

// One entry of an item's review, written at `at` epoch milliseconds.
const reviewRow = (id: number, itemId: number, kind: string, stage: number | null, ref: string | null, at: number) => ({
  id,
  itemId,
  ref,
  stage,
  round: 1,
  kind,
  body: "",
  actorName: "agency",
  labels: {},
  createdAt: at
});

const { itemRunsOf } = await import("../../../apps/web/server/utils/job-runs");

// One stage's figures as the read gave them.
const stageOf = (figures: { stages: { stage: number; figures: unknown }[] }, stage: number) => figures.stages.find((one) => one.stage === stage)?.figures;

describe("the stage figures of an item", () => {
  test("closed sends of one and two jobs fold into the stage each worked", async () => {
    jobs = new Map([[701, [jobRow(901, 701), jobRow(902, 701, { startedAt: T0 + 1_000_000, endedAt: T0 + 1_060_000 })]]]);
    lines = new Map([[902, []]]);
    runsAnswer = () => ({
      items: [
        runRow(31, "job-902", 2, T0 + 500_000, T0 + 510_000, { tools: 4 }, { inputTokens: 10, outputTokens: 5, cacheReadTokens: 0, cacheWriteTokens: 0 }),
        runRow(30, "job-902", undefined, T0 + 400_000, T0 + 405_000, { tools: 1 }, null),
        runRow(21, "job-901", 2, T0 + 100_000, T0 + 130_000, { tools: 2 }, null),
        runRow(20, "job-901", 1, T0, T0 + 60_000, { tools: 3 }, { inputTokens: 100, outputTokens: 50, cacheReadTokens: 20, cacheWriteTokens: 5 })
      ],
      more: false
    });

    const figures = (await itemRunsOf(701)).figures!;

    // Stage 2 took both jobs' sends; the stage-less row counts to the whole and to no stage.
    expect(figures.stages).toEqual([
      { stage: 1, runs: 1, figures: { seconds: 60, tools: 3, spent: { inputTokens: 100, outputTokens: 50, cacheReadTokens: 20, cacheWriteTokens: 5 } } },
      { stage: 2, runs: 2, figures: { seconds: 40, tools: 6, spent: { inputTokens: 10, outputTokens: 5, cacheReadTokens: 0, cacheWriteTokens: 0 } } }
    ]);
    expect(figures.total).toEqual({ seconds: 105, tools: 10, spent: { inputTokens: 110, outputTokens: 55, cacheReadTokens: 20, cacheWriteTokens: 5 } });
    // What the stages fall short of the whole by stands apart, with the one run that holds it.
    expect(figures.unstaged).toEqual({ runs: 1, figures: { seconds: 5, tools: 1, spent: null } });
    expect(figures.running).toBeNull();
    // One read of the ledger, naming every run name of the item's jobs, newest job first.
    const reads = agency.asked.filter((one) => one.path.startsWith("/runs"));

    expect(reads.map((one) => one.path)).toHaveLength(1);
    expect(new URL(reads[0]!.path, "http://agency").searchParams.get("names")).toBe("job-902,job-901");
  });

  test("a send the ledger stamped no stage on falls to the stage of its job's first report from its end on", async () => {
    jobs = new Map([[709, [jobRow(981, 709, { startedAt: T0, endedAt: T0 + 900_000 }), jobRow(982, 709, { startedAt: T0 + 1_000_000, endedAt: T0 + 1_100_000 })]]]);
    lines = new Map([[982, []]]);
    runsAnswer = () => ({
      items: [
        runRow(87, "job-982", 3, T0 + 1_000_000, T0 + 1_050_000, { tools: 9 }, null),
        // A send after its job's last report: what follows names another job, so it stays apart.
        runRow(86, "job-981", undefined, T0 + 700_000, T0 + 710_000, { tools: 8 }, null),
        // Two sends of stage 2, the first ending on no report of its own; the review keeps the second to the second.
        runRow(85, "job-981", undefined, T0 + 300_000, T0 + 400_000, { tools: 4 }, null),
        runRow(84, "job-981", undefined, T0 + 400_000, T0 + 600_400, { tools: 2 }, null),
        runRow(83, "job-981", undefined, T0, T0 + 200_000, { tools: 1 }, null)
      ],
      more: false
    });
    reviews.set(709, [
      reviewRow(1, 709, "opened", 1, null, T0),
      reviewRow(2, 709, "report", 1, null, T0 + 200_000),
      reviewRow(3, 709, "pass", 1, null, T0 + 205_000),
      reviewRow(4, 709, "report", 2, null, T0 + 600_000),
      reviewRow(5, 709, "report", 3, "job:982", T0 + 1_050_000)
    ]);

    const figures = (await itemRunsOf(709)).figures!;

    expect(stageOf(figures, 1)).toEqual({ seconds: 200, tools: 1, spent: null });
    expect(stageOf(figures, 2)).toEqual({ seconds: 300, tools: 6, spent: null });
    expect(stageOf(figures, 3)).toEqual({ seconds: 50, tools: 9, spent: null });
    expect(figures.unstaged).toEqual({ runs: 1, figures: { seconds: 10, tools: 8, spent: null } });

    // A review that does not answer places nothing: every such send stays apart, the whole as it was.
    reviewsFail = true;

    const unread = (await itemRunsOf(709)).figures!;

    expect(unread.stages.map((one) => one.stage)).toEqual([3]);
    expect(unread.unstaged?.runs).toBe(4);
    expect(unread.total).toEqual(figures.total);
    reviewsFail = false;
    reviews = new Map();
  });

  test("the wait for seats stands apart from the time worked, per job and over the item", async () => {
    jobs = new Map([[710, [jobRow(991, 710, { startedAt: T0 }), jobRow(992, 710, { startedAt: T0 + 1_000_000 })]]]);
    lines = new Map([[992, []]]);
    runsAnswer = () => ({
      items: [
        runRow(93, "job-992", 2, T0 + 1_030_000, T0 + 1_050_000, {}, null),
        runRow(92, "job-991", 2, T0 + 400_000, T0 + 450_000, {}, null),
        runRow(91, "job-991", 1, T0 + 10_000, T0 + 100_000, {}, null)
      ],
      more: false
    });
    reviews = new Map([[710, [reviewRow(1, 710, "pass", 1, "job:991", T0 + 340_000)]]]);

    const read = await itemRunsOf(710);

    expect(read.jobs.map((one) => [one.job, one.worked, one.waited])).toEqual([
      [992, 20, 30],
      [991, 140, 70]
    ]);
    expect(read.figures?.waited).toBe(100);
    expect(read.figures?.total.seconds).toBe(160);
    reviews = new Map();
  });

  test("a send going now counts its seconds to the reading and the lines written since its run started", async () => {
    const now = Date.now();

    jobs = new Map([[702, [jobRow(911, 702, { state: "running", startedAt: now - 300_000, endedAt: null })]]]);
    // Five calls and one request of the closed send, then two calls and one request of the send going now.
    lines = new Map([
      [
        911,
        [
          ...Array.from({ length: 5 }, (_, at) => toolResult(at + 1, T0 + 10_000)),
          spentLine(6, T0 + 20_000, "req-2", 100, 20),
          toolResult(7, now - 30_000),
          toolResult(8, now - 20_000),
          spentLine(9, now - 10_000, "req-1", 200, 40)
        ]
      ]
    ]);
    runsAnswer = () => ({
      items: [runRow(41, "job-911", 2, now - 45_000, null, {}, null), runRow(40, "job-911", 1, T0, T0 + 120_000, { tools: 5 }, { inputTokens: 100, outputTokens: 20, cacheReadTokens: 0, cacheWriteTokens: 0 })],
      more: false
    });

    const figures = (await itemRunsOf(702)).figures!;

    // The open run stores nothing: its stage holds only the lines written since it started — five calls and the
    // closed send's share of the spend stay with stage 1, and the two calls and the fresh spend go to stage 2.
    expect(stageOf(figures, 1)).toEqual({ seconds: 120, tools: 5, spent: { inputTokens: 100, outputTokens: 20, cacheReadTokens: 0, cacheWriteTokens: 0 } });
    expect(stageOf(figures, 2)).toEqual({ seconds: 45, tools: 2, spent: { inputTokens: 200, outputTokens: 40, cacheReadTokens: 0, cacheWriteTokens: 0 } });
    expect(figures.total).toEqual({ seconds: 165, tools: 7, spent: { inputTokens: 300, outputTokens: 60, cacheReadTokens: 0, cacheWriteTokens: 0 } });
    expect(figures.running).toEqual({ stage: 2, from: Math.floor((now - 45_000) / 1000) });
    expect(figures.unstaged).toBeNull();
    expect(Math.abs(figures.readAt - Math.floor(now / 1000))).toBeLessThanOrEqual(1);
  });

  test("a send going now keeps its own figures where the closed runs stored more than the job's lines tally", async () => {
    const now = Date.now();

    jobs = new Map([[703, [jobRow(921, 703, { state: "running", startedAt: now - 200_000, endedAt: null })]]]);
    // The closed send's lines hold less than its run stored; the send going now reports its own spend.
    lines = new Map([[921, [toolResult(1, T0 + 5_000), spentLine(2, T0 + 6_000, "req-0", 8, 3), toolResult(3, now - 40_000), spentLine(4, now - 30_000, "req-1", 10, 4)]]]);
    runsAnswer = () => ({
      items: [runRow(51, "job-921", 2, now - 60_000, null, {}, null), runRow(50, "job-921", 1, T0, T0 + 30_000, { tools: 9 }, { inputTokens: 500, outputTokens: 90, cacheReadTokens: 40, cacheWriteTokens: 8 })],
      more: false
    });

    const figures = (await itemRunsOf(703)).figures!;

    expect(stageOf(figures, 1)).toEqual({ seconds: 30, tools: 9, spent: { inputTokens: 500, outputTokens: 90, cacheReadTokens: 40, cacheWriteTokens: 8 } });
    expect(stageOf(figures, 2)).toEqual({ seconds: 60, tools: 1, spent: { inputTokens: 10, outputTokens: 4, cacheReadTokens: 0, cacheWriteTokens: 0 } });
    expect(figures.running).toEqual({ stage: 2, from: Math.floor((now - 60_000) / 1000) });
  });

  test("a kind no line of the send going now reported stays none, never nought", async () => {
    const now = Date.now();

    jobs = new Map([[709, [jobRow(981, 709, { state: "running", startedAt: now - 100_000, endedAt: null })]]]);
    lines = new Map([[981, [spentLine(1, now - 10_000, "req-1", 12, 3, null)]]]);
    runsAnswer = () => ({ items: [runRow(81, "job-981", 1, now - 50_000, null, {}, null)], more: false });

    const figures = (await itemRunsOf(709)).figures!;

    expect(stageOf(figures, 1)).toEqual({ seconds: 50, tools: 0, spent: { inputTokens: 12, outputTokens: 3, cacheReadTokens: null, cacheWriteTokens: null } });
  });

  test("an agency that answers no stage leaves the item stages without, the whole still summed", async () => {
    jobs = new Map([[704, [jobRow(931, 704)]]]);
    lines = new Map([[931, []]]);
    runsAnswer = () => ({ items: [runRow(60, "job-931", undefined, T0, T0 + 90_000, { tools: 6 }, { inputTokens: 70, outputTokens: 9, cacheReadTokens: 0, cacheWriteTokens: 0 })], more: false });

    const figures = (await itemRunsOf(704)).figures!;

    expect(figures.stages).toEqual([]);
    expect(figures.total).toEqual({ seconds: 90, tools: 6, spent: { inputTokens: 70, outputTokens: 9, cacheReadTokens: 0, cacheWriteTokens: 0 } });
    expect(figures.unstaged).toEqual({ runs: 1, figures: figures.total });
    expect(figures.running).toBeNull();
  });

  test("a send going now that names no stage counts its live part to the runs naming none", async () => {
    const now = Date.now();

    jobs = new Map([[708, [jobRow(971, 708, { state: "running", startedAt: now - 100_000, endedAt: null })]]]);
    lines = new Map([[971, [toolResult(1, T0 + 5_000), toolResult(2, now - 10_000), spentLine(3, now - 5_000, "req-1", 30, 6)]]]);
    runsAnswer = () => ({
      items: [runRow(71, "job-971", undefined, now - 20_000, null, {}, null), runRow(70, "job-971", 1, T0, T0 + 10_000, { tools: 1 }, null)],
      more: false
    });

    const figures = (await itemRunsOf(708)).figures!;

    expect(stageOf(figures, 1)).toEqual({ seconds: 10, tools: 1, spent: null });
    expect(figures.unstaged?.runs).toBe(1);
    expect(figures.unstaged?.figures.tools).toBe(1);
    expect(figures.unstaged?.figures.spent).toEqual({ inputTokens: 30, outputTokens: 6, cacheReadTokens: 0, cacheWriteTokens: 0 });
    expect(figures.running?.stage).toBeNull();
  });

  test("no run read, or a ledger that does not answer, leaves the item without figures; the jobs read stands", async () => {
    jobs = new Map([[705, [jobRow(941, 705)]]]);
    lines = new Map([[941, []]]);
    runsAnswer = () => ({ items: [], more: false });

    expect((await itemRunsOf(705)).figures).toBeNull();

    runsFail = true;
    jobs.set(706, [jobRow(951, 706)]);
    lines.set(951, []);

    const refused = await itemRunsOf(706);

    expect(refused.figures).toBeNull();
    expect(refused.jobs.map((one) => [one.job, one.worked, one.waited])).toEqual([[951, null, null]]);
    runsFail = false;
  });

  test("a longer ledger is walked page by page to the oldest run", async () => {
    jobs = new Map([[707, [jobRow(961, 707)]]]);
    lines = new Map([[961, []]]);
    runsAnswer = (before) =>
      before === null
        ? { items: [runRow(301, "job-961", 1, T0, T0 + 20_000, { tools: 2 }, null), runRow(300, "job-961", 1, T0 + 60_000, T0 + 80_000, { tools: 5 }, null)], more: true }
        : { items: [runRow(298, "job-961", 1, T0 + 90_000, T0 + 100_000, { tools: 2 }, null)], more: false };

    const figures = (await itemRunsOf(707)).figures!;

    expect(figures.stages).toEqual([{ stage: 1, runs: 3, figures: { seconds: 50, tools: 9, spent: null } }]);
    const reads = agency.asked.filter((one) => one.path.startsWith("/runs"));

    expect(new URL(reads[reads.length - 1]!.path, "http://agency").searchParams.get("before")).toBe("300");
  });
});
