import { jobRunName } from "#shared/run-name";

import { isJobUnderWay } from "./agency";
import { ledgerRuns } from "./job-runs";
import { readTodoReviews } from "./todos";

import type { Job as AgencyJob } from "@agency/client";
import type { JobStage, JobStageReport, JobStageSeat, JobStages, TodoReview } from "#shared/types";
import type { LedgerRun } from "./stage-figures";

// The stages of one job, as the job modal stands them (docs/web.md, 「Where the log comes from」): the plan the
// job's review carries, each stage with the seat its own turn took, the span its turns hold on the run ledger,
// its newest report and its rejections from the item's review, and the stretch of the job's own lines it wrote —
// which is what a screen opens the job's log within, as every stage view does (「The co-work step dialog」).
//
// The ledger is the first word on where a stage stood: it stamps the stage on the run when the turn opens (the
// agency's `docs/run-records.md`, 「The run ledger」). An agency that stamps none leaves each stretch to the item's
// review, whose report of the stage before opened a stage's turn and whose own report closed it (docs/boundary.md,
// 「An item's jobs, and the job a stage ran in」); where neither the ledger nor the review speaks of a stage, it is
// answered with no stretch, and the screen reads the job whole rather than the console guessing a span.

// The agency's milliseconds into the seconds this console keeps.
const secondsOf = (ms: number): number => Math.floor(ms / 1000);

function textOf(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

function countOf(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

// One row of the review's `stageSeats`, read field by field: the client the console vendors was generated before
// the agency answered a seat per stage (docs/boundary.md, 「Gaps the console meets」). A row that is no row leaves
// its stage with no seat rather than shifting the seats of the stages after it.
function seatOf(row: unknown): JobStageSeat | null {
  if (typeof row !== "object" || row === null) return null;

  const seat = row as Record<string, unknown>;

  return {
    key: textOf(seat.key),
    role: textOf(seat.role),
    agent: textOf(seat.agent),
    provider: textOf(seat.provider),
    model: textOf(seat.model),
    taken: seat.taken === true,
    part: textOf(seat.part),
    partIndex: countOf(seat.partIndex),
    parts: countOf(seat.parts)
  };
}

// The job's review as its answer carries it, held to nothing the answer may leave out: the plan's sentences, the
// stage under way, and the per-stage seats the vendored client does not name yet.
interface JobReviewAnswer {
  stages?: unknown;
  stage?: unknown;
  stageSeats?: unknown;
}

function reviewOf(job: AgencyJob): JobReviewAnswer {
  const review = job.review as JobReviewAnswer | null | undefined;

  return review !== null && typeof review === "object" ? review : {};
}

// The review entries that speak of this job: those naming it, or, where none does — an agency wrote entries before
// it carried the job in the reference — those naming no job at all. Entries naming another job are never read
// into this one's stages.
function entriesOfJob(reviews: readonly TodoReview[], jobId: number): TodoReview[] {
  const named = reviews.filter((one) => one.job === jobId);

  return named.length > 0 ? named : reviews.filter((one) => one.job === null);
}

// The newest of some entries, by the moment each was written.
function newest(entries: readonly TodoReview[]): TodoReview | null {
  return entries.reduce<TodoReview | null>((latest, one) => (latest === null || one.at > latest.at ? one : latest), null);
}

function reportOf(entry: TodoReview): JobStageReport {
  return { body: entry.body, actor: entry.actor, at: entry.at };
}

/**
 * The stages of one job, in its plan's order, folded from the runs its turns left on the ledger and the entries of
 * its item's review, read at `readAt` (epoch milliseconds). The plan's sentences give the stages; where the job
 * runs no plan of stages the answer holds none, and the screen stands what it reads today in their place.
 */
export function jobStagesOf(job: AgencyJob, runs: readonly LedgerRun[], reviews: readonly TodoReview[], readAt: number): JobStages {
  const review = reviewOf(job);
  const labels = Array.isArray(review.stages) ? review.stages.map((one) => textOf(one)) : [];
  const seats = Array.isArray(review.stageSeats) ? review.stageSeats.map(seatOf) : [];
  const current = countOf(review.stage);
  const underWay = isJobUnderWay(job.state);
  const entries = entriesOfJob(reviews, job.id);
  const reports = entries.filter((one) => one.kind === "report" && one.stage !== null);
  const started = secondsOf(job.startedAt);

  const stages: JobStage[] = labels.map((label, index) => {
    const n = index + 1;
    const own = runs.filter((one) => one.stage === n);
    const open = own.some((one) => one.endedAt === null);
    const latest = newest(reports.filter((one) => one.stage === n));
    // The turn before this stage's own reported, which is where this stage's turn opened; the job's own start for
    // the first stage, which no report opens.
    const opener = newest(reports.filter((one) => (one.stage ?? 0) < n));
    // A stage left no trace of until the plan reaches it: the ledger stamped a run of it, it reported, the review
    // names it under way, or the review has left the stages behind for its final report.
    const reached = own.length > 0 || latest !== null || current === null || n <= current;

    // Whether its turn goes now: a run of it stands open on the ledger, or the review names it under way while the
    // job still holds its seat.
    const running = open || (underWay && current === n);

    // Where the stage stood, in the seconds a log read is asked with: the span its turns hold on the ledger where
    // the ledger stamped them; else the moments its reports tie it to, which run on only while its turn runs on;
    // else nothing — a stage the work has not come to, or one passed with no report to close it, is left without a
    // stretch rather than given one the console made up or one that says its turn still goes.
    let from: number | null = null;
    let to: number | null = null;

    if (reached) {
      if (own.length > 0) {
        from = secondsOf(Math.min(...own.map((one) => one.startedAt)));
        to = open ? null : secondsOf(Math.max(...own.map((one) => one.endedAt ?? one.startedAt)));
      } else if (running || latest !== null) {
        from = opener !== null ? opener.at : n === 1 ? started : null;
        to = from === null ? null : (latest?.at ?? null);
      }
    }

    // What the stage took: its turns' spans added, the one going counted to the reading; where the ledger stamped
    // none, the stretch its reports tie it to, running on to the reading while no report has closed it.
    const ran =
      own.length > 0
        ? Math.max(0, Math.floor(own.reduce((sum, one) => sum + (one.endedAt ?? readAt) - one.startedAt, 0) / 1000))
        : from === null
          ? null
          : Math.max(0, (to ?? secondsOf(readAt)) - from);

    return {
      n,
      label,
      seat: seats[index] ?? null,
      state: running ? "running" : reached ? "done" : "waiting",
      seconds: ran,
      rejections: entries.filter((one) => one.kind === "rejection" && one.stage === n).length,
      report: latest === null ? null : reportOf(latest),
      stretch: { from, to }
    };
  });

  return { job: job.id, stages };
}

/**
 * The stages of one job the reader has already been held to: its runs read from the ledger by its run's one name,
 * and its item's review read afresh. A ledger or a review that cannot answer leaves the stages without what only
 * it could have said — a span, a report — rather than failing the list, since the job's own record still stands
 * every stage of its plan.
 */
export async function readJobStages(job: AgencyJob): Promise<JobStages> {
  const [runs, reviews] = await Promise.all([
    ledgerRuns([jobRunName(job)]).catch(() => [] as LedgerRun[]),
    job.itemId > 0 ? readTodoReviews(job.itemId).catch(() => [] as TodoReview[]) : Promise.resolve([] as TodoReview[])
  ]);

  return jobStagesOf(job, runs, reviews, Date.now());
}
