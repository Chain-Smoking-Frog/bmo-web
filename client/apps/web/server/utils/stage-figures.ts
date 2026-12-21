import type { ItemFigures, StageFigures, TokenSplit } from "#shared/types";

// What the runs an item's jobs left say of each stage of its plan (the agency's `docs/api.md`, 「runs」): the
// stage a run's send worked, its span, its calls and its spend, summed per stage and over the whole. Sends run
// one after another, so their seconds add rather than overlap, and every waiting between them — the
// examination, the deployment — stands outside every run and is counted for none of it.
//
// The waiting that is counted is the wait for a seat before a job takes up a stage (`seatWaits`).
//
// A run going now holds no figures until it ends: its seconds are counted to the reading, and what its send has
// called and spent so far comes from the job's lines written since that run started, the send's own reading of its
// lines, which the closed runs' stored figures take nothing from. A kind no line of the send reported stays none.

// One run of the ledger, as far as the figures need it.
export interface LedgerRun {
  // The run's unit: the job's run name, which is where its send's lines stand too.
  unit: string;
  // The stage of the plan the send worked, or null where the run names none.
  stage: number | null;
  // Epoch milliseconds; the end is null while the send still goes.
  startedAt: number;
  endedAt: number | null;
  // The calls the closed run counted within its span; null where the ledger answered none.
  tools: number | null;
  // What the send spent, the four together; null where its road reported no figures.
  spent: TokenSplit | null;
}

// What the running job's lines written since its open run started report: calls answered and every request's usage.
export interface LiveFigures {
  // The running job's run name, the unit its runs stand under on the ledger.
  unit: string;
  tools: number | null;
  spent: TokenSplit | null;
}

// One report of the item's review: the stage it reports, the job it names where it names one, and when it was
// written, in epoch milliseconds floored to the second as the review keeps it.
export interface StageReport {
  stage: number | null;
  job: number | null;
  at: number;
}

// A job by when it started, in epoch milliseconds, the ledger unit of its run name being the key it is held under.
export interface SeatedJob {
  job: number;
  startedAt: number;
}

// Seconds a job waited for a seat, by unit and then by the stage waited for.
export type SeatWaits = Map<string, Map<number, number>>;

// The job a ledger unit is the run name of, and when that job ended, in epoch milliseconds; null while it goes.
export interface UnitJob {
  job: number;
  endedAt: number | null;
}

// The review keeps a report's moment to the second, so a report written as its send closed may stand up to a second
// before the run's own end.
const REPORT_SLACK_MS = 1_000;

/**
 * The runs with the stage each closed send that names none worked, read off the item's review (docs/web.md, 「The
 * progress stepper」). A job's send ends on its report, so such a run worked the stage of the first report written
 * from its end on, within its own job: one naming that job or none, written before the job ended. A send no such
 * report follows, or whose report names no stage, keeps naming none; a run that names a stage keeps it.
 */
export function placeUnstaged(runs: readonly LedgerRun[], reports: readonly StageReport[], jobs: ReadonlyMap<string, UnitJob>): LedgerRun[] {
  const ordered = [...reports].sort((one, other) => one.at - other.at);

  return runs.map((run) => {
    const job = jobs.get(run.unit);

    if (run.stage !== null || run.endedAt === null || job === undefined) return run;

    const end = run.endedAt;
    const report = ordered.find(
      (one) =>
        one.at >= end - REPORT_SLACK_MS &&
        (job.endedAt === null || one.at <= job.endedAt + REPORT_SLACK_MS) &&
        (one.job === null || one.job === job.job)
    );

    return report === undefined || report.stage === null ? run : { ...run, stage: report.stage };
  });
}

/**
 * The wait for a seat of each job before each stage it took up: a run opens only once its stage has its seat, so
 * the wait ends where a run of another stage than the run before it starts, or the job's first run. It opens at
 * the job's start for that first run, and afterwards at the later of the previous run's end and the last pass of
 * the previous stage, which leaves the examination out. Gaps within one stage hold the seat and count for
 * nothing; runs naming no stage are passed over. `passes` are the review's pass entries, one naming no job read
 * for every job.
 */
export function seatWaits(runs: readonly LedgerRun[], jobs: ReadonlyMap<string, SeatedJob>, passes: readonly StageReport[]): SeatWaits {
  const waits: SeatWaits = new Map();
  const before = new Map<string, LedgerRun>();

  for (const run of [...runs].sort((one, other) => one.startedAt - other.startedAt)) {
    const job = jobs.get(run.unit);

    if (run.stage === null || job === undefined) continue;

    const previous = before.get(run.unit);

    before.set(run.unit, run);

    if (previous?.stage === run.stage) continue;

    const from =
      previous === undefined
        ? job.startedAt
        : passes
            .filter((one) => one.stage === previous.stage && (one.job === null || one.job === job.job) && one.at <= run.startedAt)
            .reduce((latest, one) => Math.max(latest, one.at), previous.endedAt ?? run.startedAt);
    const stages = waits.get(run.unit) ?? new Map<number, number>();

    stages.set(run.stage, (stages.get(run.stage) ?? 0) + Math.max(0, Math.floor((run.startedAt - from) / 1000)));
    waits.set(run.unit, stages);
  }

  return waits;
}

/** The seconds one job waited for seats, over every stage. */
export function waitedOf(stages: ReadonlyMap<number, number> | undefined): number {
  return [...(stages?.values() ?? [])].reduce((sum, one) => sum + one, 0);
}

/** The seconds a run worked, the one going counted to the reading. */
export function runSeconds(run: LedgerRun, readAt: number): number {
  return Math.max(0, Math.floor(((run.endedAt ?? readAt) - run.startedAt) / 1000));
}

// A figure no run reported stays null through the summing; one reported by any run counts once per run.
function addFigure(held: number | null, one: number | null): number | null {
  return one === null ? held : (held ?? 0) + one;
}

function addSpent(held: TokenSplit | null, one: TokenSplit | null): TokenSplit | null {
  if (one === null) return held;

  return {
    inputTokens: addFigure(held?.inputTokens ?? null, one.inputTokens),
    outputTokens: addFigure(held?.outputTokens ?? null, one.outputTokens),
    cacheReadTokens: addFigure(held?.cacheReadTokens ?? null, one.cacheReadTokens),
    cacheWriteTokens: addFigure(held?.cacheWriteTokens ?? null, one.cacheWriteTokens)
  };
}

interface Sums {
  runs: number;
  seconds: number;
  tools: number | null;
  spent: TokenSplit | null;
}

const emptySums = (): Sums => ({ runs: 0, seconds: 0, tools: null, spent: null });

const figuresOf = (sums: Sums): StageFigures => ({ seconds: sums.seconds, tools: sums.tools, spent: sums.spent });

// The figures a closed run stored, into the sums of the whole and of its stage or of the runs naming none.
function addClosed(sums: Sums, run: LedgerRun): void {
  sums.tools = addFigure(sums.tools, run.tools);
  sums.spent = addSpent(sums.spent, run.spent);
}

/**
 * The item's stage figures from the runs its jobs left, read at `readAt` (epoch milliseconds). Null where no
 * run was read at all; empty `stages` where none of them names a stage, which is what an agency that does not
 * keep stages yet leaves the stage lines without. The runs naming no stage are summed apart as `unstaged`, so the
 * stages and they together make the whole. `live` names the running job and what its lines written since its open
 * run started report, and that share is counted to the stage the job's newest open run names.
 */
export function stageFigures(runs: readonly LedgerRun[], readAt: number, live: LiveFigures | null, waits: SeatWaits): ItemFigures | null {
  if (runs.length === 0) return null;

  const byStage = new Map<number, Sums>();
  const whole = emptySums();
  const unstaged = emptySums();
  const liveUnit = live?.unit ?? null;
  let running: { stage: number | null; from: number } | null = null;
  let liveRun: LedgerRun | null = null;

  for (const run of runs) {
    const open = run.endedAt === null;
    const seconds = runSeconds(run, readAt);

    const sums = run.stage === null ? unstaged : (byStage.get(run.stage) ?? emptySums());

    whole.seconds += seconds;
    sums.runs += 1;
    sums.seconds += seconds;
    if (run.stage !== null) byStage.set(run.stage, sums);

    if (!open) {
      addClosed(whole, run);
      addClosed(sums, run);
    }

    if (open && run.unit === liveUnit && (liveRun === null || run.startedAt > liveRun.startedAt)) liveRun = run;
    if (open && (running === null || run.startedAt > running.from * 1000)) {
      running = { stage: run.stage, from: Math.floor(run.startedAt / 1000) };
    }
  }

  // The send going now: what its job's lines report since its open run started, added to its stage and the whole.
  if (live !== null && liveRun !== null) {
    whole.tools = addFigure(whole.tools, live.tools);
    whole.spent = addSpent(whole.spent, live.spent);

    const sums = liveRun.stage === null ? unstaged : byStage.get(liveRun.stage);

    if (sums !== undefined) {
      sums.tools = addFigure(sums.tools, live.tools);
      sums.spent = addSpent(sums.spent, live.spent);
    }
  }

  return {
    stages: [...byStage.entries()]
      .sort(([one], [other]) => one - other)
      .map(([stage, sums]) => ({ stage, runs: sums.runs, figures: figuresOf(sums) })),
    total: figuresOf(whole),
    waited: [...waits.values()].reduce((sum, stages) => sum + waitedOf(stages), 0),
    unstaged: unstaged.runs === 0 ? null : { runs: unstaged.runs, figures: figuresOf(unstaged) },
    running,
    readAt: Math.floor(readAt / 1000)
  };
}
