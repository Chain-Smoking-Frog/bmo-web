import { describe, expect, test } from "bun:test";

import { seatWaits, waitedOf } from "../../../apps/web/server/utils/stage-figures";

import type { LedgerRun } from "../../../apps/web/server/utils/stage-figures";

// The wait for a seat before each stage a job took up, folded from its runs and its review's passes.

const T0 = 1_780_000_000_000;

const run = (stage: number | null, from: number, to: number | null, unit = "job-1"): LedgerRun => ({
  unit,
  stage,
  startedAt: T0 + from * 1_000,
  endedAt: to === null ? null : T0 + to * 1_000,
  tools: null,
  spent: null
});

const pass = (stage: number, at: number, job: number | null = 1) => ({ stage, job, at: T0 + at * 1_000 });

const jobs = new Map([["job-1", { job: 1, startedAt: T0 }]]);

const waits = (runs: LedgerRun[], passes: ReturnType<typeof pass>[] = []) => [...(seatWaits(runs, jobs, passes).get("job-1") ?? [])];

describe("the seat waits of a job", () => {
  test("the first stage waits from the job's start", () => {
    expect(waits([run(1, 40, 100)])).toEqual([[1, 40]]);
  });

  test("a stage taken up cleanly waits from the end of the run before it", () => {
    // Handed over newest first, as the ledger answers.
    expect(waits([run(2, 130, 200), run(1, 10, 100)])).toEqual([[1, 10], [2, 30]]);
  });

  test("a stage taken up after a pass waits from the pass, the job's own or a nameless one", () => {
    const runs = [run(1, 0, 100), run(2, 500, 600)];
    // Another job's pass, one of another stage and one written after the run opened take nothing out.
    const others = [pass(1, 450, 2), pass(2, 460), pass(1, 550)];

    expect(waits(runs, [pass(1, 400), ...others])).toEqual([[1, 0], [2, 100]]);
    expect(waits(runs, [pass(1, 420, null), ...others])).toEqual([[1, 0], [2, 80]]);
  });

  test("gaps within one stage are no wait, and a stage returned to adds its second one", () => {
    expect(waits([run(1, 5, 50), run(1, 900, 950), run(2, 960, 1_000), run(1, 1_020, 1_100)])).toEqual([[1, 25], [2, 10]]);
  });

  test("a run naming no stage is passed over", () => {
    expect(waits([run(1, 0, 100), run(null, 110, 120), run(2, 150, null)])).toEqual([[1, 0], [2, 50]]);
  });

  test("each job waits on its own", () => {
    const two = new Map([...jobs, ["job-2", { job: 2, startedAt: T0 + 200_000 }]]);
    const read = seatWaits([run(1, 10, 100), run(2, 260, 300, "job-2"), run(2, 130, 150)], two, []);

    expect([waitedOf(read.get("job-1")), waitedOf(read.get("job-2"))]).toEqual([40, 60]);
  });
});
