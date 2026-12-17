import { describe, expect, test } from "bun:test";

import { asked, routeOf, testerAdministers } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { StageStatistics } from "../../../apps/web/shared/types";

// The tester signed in is a platform administrator, as the relation store answers it.
testerAdministers();

// The stage times over the jobs (docs/web.md, 「Stage time statistics」): the seats each job's review says its stages
// took, and the spans its sends hold on the run ledger, folded by kind, role and model.

const at = 1_790_000_000_000;

const seat = (key: string, role: string, model: string) => ({ key, role, agent: `${role}-01`, provider: "road-a", model, taken: true, part: null, partIndex: null, parts: null });

function jobRow(id: number, over: Record<string, unknown> = {}, coder = "model-b") {
  const stageSeats = [seat("investigation", "seeker", "model-a"), seat("implementation", "coder", coder), seat("verification", "reviewer", "model-c")];

  return { id, runName: null, state: "ended", startedAt: at + id * 1_000, review: { stages: ["investigate", "implement", "verify"], stage: null as number | null, stageSeats }, ...over };
}

function runRow(id: number, job: number, stage: number | undefined, seconds: number | null) {
  return { id, unitName: `job-${job}`, startedAt: at, endedAt: seconds === null ? null : at + seconds * 1_000, counts: null, usage: null, ...(stage === undefined ? {} : { stage }) };
}

let jobs: Record<string, unknown>[] = [];
let runs: ReturnType<typeof runRow>[] = [];
let runsFail = false;

const agency = standIn("AGENCY", (one) => {
  const url = new URL(one.path, "http://agency");

  if (url.pathname === "/jobs") return answer({ items: jobs, more: false });

  if (url.pathname === "/runs") {
    const named = (url.searchParams.get("names") ?? "").split(",");

    if (runsFail) return answer({ code: "internal-server-error", error: "the ledger does not answer" }, 500);

    return answer({ items: runs.filter((run) => named.includes(run.unitName)), more: false });
  }

  return answer({ code: "not-found", error: "no route" }, 404);
});

const statistics = await routeOf<StageStatistics>(import("../../../apps/web/server/api/stage-statistics.get"));

describe("the stage time statistics", () => {
  test("sums and averages each kind of stage, by the role and model that ran it", async () => {
    jobs = [jobRow(1), jobRow(2), jobRow(3, {}, "model-d")];
    runs = [
      // The first job's implementation was sent back and ran again: one stage of two sends.
      runRow(11, 1, 1, 60), runRow(12, 1, 2, 100), runRow(13, 1, 2, 50), runRow(14, 1, 3, 30),
      runRow(21, 2, 1, 120), runRow(22, 2, 2, 250),
      runRow(31, 3, 2, 40)
    ];
    agency.asked.length = 0;

    const read = (await asked(statistics, {})).answer!;

    expect(agency.asked.map((one) => one.path)).toEqual(["/jobs?limit=500", "/runs?names=job-1%2Cjob-2%2Cjob-3&limit=500"]);
    expect(read).toEqual({
      jobs: 3,
      since: 1_790_000_001,
      kinds: [
        { key: "investigation", stages: 2, seconds: 180, average: 90, seats: [{ role: "seeker", model: "model-a", stages: 2, seconds: 180, average: 90 }] },
        {
          key: "implementation",
          stages: 3,
          seconds: 440,
          average: 146,
          seats: [
            { role: "coder", model: "model-b", stages: 2, seconds: 400, average: 200 },
            { role: "coder", model: "model-d", stages: 1, seconds: 40, average: 40 }
          ]
        },
        { key: "verification", stages: 1, seconds: 30, average: 30, seats: [{ role: "reviewer", model: "model-c", stages: 1, seconds: 30, average: 30 }] }
      ]
    });
  });

  test("counts no stage still under way, none no run is stamped with, and no job of one stage", async () => {
    const review = jobRow(1).review;

    jobs = [
      // Its implementation is under way: between two of its sends it has not taken its time yet.
      jobRow(1, { state: "reviewing", review: { ...review, stage: 2 } }),
      // Its final report's send still goes, under the plan's last stage.
      jobRow(2, { state: "running" }),
      jobRow(3),
      jobRow(4, { review: { stages: [], stage: null, stageSeats: [] } })
    ];
    runs = [runRow(11, 1, 1, 60), runRow(12, 1, 2, 100), runRow(21, 2, 3, 20), runRow(22, 2, 3, null), runRow(31, 3, undefined, 70)];

    const read = (await asked(statistics, {})).answer!;

    expect(read.jobs).toBe(1);
    expect(read.kinds.map((kind) => [kind.key, kind.seconds])).toEqual([["investigation", 60]]);
  });

  test("asks the ledger nothing where no job runs a plan of stages", async () => {
    jobs = [];
    agency.asked.length = 0;

    expect((await asked(statistics, {})).answer).toEqual({ jobs: 0, since: null, kinds: [] });
    expect(agency.asked.map((one) => one.path)).toEqual(["/jobs?limit=500"]);
  });

  test("fails with the ledger's refusal rather than answering statistics without its times", async () => {
    jobs = [jobRow(1)];
    runsFail = true;

    const read = await asked(statistics, {});

    expect(read).toMatchObject({ answer: null, status: 502 });
    runsFail = false;
  });
});
