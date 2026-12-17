import { jobRunName } from "#shared/run-name";

import { agency, agencyCall, isJobUnderWay } from "./agency";
import { ledgerRuns } from "./job-runs";
import { reviewOf, seatOf } from "./job-stages";

import type { Job as AgencyJob } from "@agency/client";
import type { H3Event } from "h3";
import type { StageKindTime, StageSeatTime, StageStatistics, StageTime } from "#shared/types";
import type { LedgerRun } from "./stage-figures";

// How long the stages of the jobs took, by kind, role and model (docs/web.md, 「Stage time statistics」): each
// stage's time is its sends' spans on the run ledger, and its role and model the seat the job's review says it took.

// The agency's largest page of jobs: the statistics stand over the newest of them.
const JOBS_PAGE = 500;

// How many jobs' runs one read of the ledger names, which keeps its address short.
const NAMES_A_READ = 100;

// The order the plan runs its kinds in; a kind the console does not know stands after them.
const KINDS = ["investigation", "implementation", "verification"];

const placeOfKind = (key: string): number => (KINDS.includes(key) ? KINDS.indexOf(key) : KINDS.length);

interface Sum {
  role: string | null;
  model: string | null;
  stages: number;
  milliseconds: number;
}

const timeOf = (stages: number, milliseconds: number): StageTime => ({
  stages,
  seconds: Math.floor(milliseconds / 1000),
  average: Math.floor(milliseconds / stages / 1000)
});

function kindOf(key: string, sums: readonly Sum[]): StageKindTime {
  const seats: StageSeatTime[] = sums
    .map((sum) => ({ role: sum.role, model: sum.model, ...timeOf(sum.stages, sum.milliseconds) }))
    .sort((one, other) => other.stages - one.stages || `${one.role} ${one.model}`.localeCompare(`${other.role} ${other.model}`));

  return {
    key,
    ...timeOf(sums.reduce((all, sum) => all + sum.stages, 0), sums.reduce((all, sum) => all + sum.milliseconds, 0)),
    seats
  };
}

/** The stage times of `jobs`, read off their `runs`. A stage still under way has not taken its time yet, and one no
 * run is stamped with has none; neither is counted. */
export function stageStatisticsOf(jobs: readonly AgencyJob[], runs: readonly LedgerRun[]): StageStatistics {
  const byUnit = Map.groupBy(runs, (run) => run.unit);
  const byKind = new Map<string, Map<string, Sum>>();
  const counted: AgencyJob[] = [];

  for (const job of jobs) {
    const review = reviewOf(job);
    const seats = Array.isArray(review.stageSeats) ? review.stageSeats.map(seatOf) : [];
    const own = byUnit.get(jobRunName(job)) ?? [];
    let timed = false;

    seats.forEach((seat, index) => {
      const stageRuns = own.filter((run) => run.stage === index + 1);
      const underWay = stageRuns.some((run) => run.endedAt === null) || (isJobUnderWay(job.state) && review.stage === index + 1);

      if (seat === null || seat.key === null || stageRuns.length === 0 || underWay) return;

      const sums = byKind.get(seat.key) ?? new Map<string, Sum>();
      const named = JSON.stringify([seat.role, seat.model]);
      const sum = sums.get(named) ?? { role: seat.role, model: seat.model, stages: 0, milliseconds: 0 };

      sum.stages += 1;
      sum.milliseconds += stageRuns.reduce((all, run) => all + Math.max(0, (run.endedAt ?? run.startedAt) - run.startedAt), 0);
      sums.set(named, sum);
      byKind.set(seat.key, sums);
      timed = true;
    });

    if (timed) counted.push(job);
  }

  return {
    jobs: counted.length,
    since: counted.length === 0 ? null : Math.floor(Math.min(...counted.map((job) => job.startedAt)) / 1000),
    kinds: [...byKind.entries()]
      .sort(([one], [other]) => placeOfKind(one) - placeOfKind(other))
      .map(([key, sums]) => kindOf(key, [...sums.values()]))
  };
}

/** The stage times of the newest jobs the person signed in is answered, those that run a plan of stages. */
export async function readStageStatistics(event: H3Event): Promise<StageStatistics> {
  const page = await agencyCall(agency(event).GET("/jobs", { params: { query: { limit: JOBS_PAGE } } }));
  const jobs = page.items.filter((job) => {
    const seats = reviewOf(job).stageSeats;

    return Array.isArray(seats) && seats.length > 0;
  });
  const names = jobs.map((job) => jobRunName(job));
  const reads = Array.from({ length: Math.ceil(names.length / NAMES_A_READ) }, (_, at) => ledgerRuns(names.slice(at * NAMES_A_READ, (at + 1) * NAMES_A_READ)));

  return stageStatisticsOf(jobs, (await Promise.all(reads)).flat());
}
