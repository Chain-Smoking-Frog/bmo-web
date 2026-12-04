import type { ItemFigures, StageFigures, TokenSplit } from "#shared/types";

// What the runs an item's jobs left say of each stage of its plan (the agency's `docs/api.md`, 「runs」): the
// stage a run's turn worked, its span, its calls and its spend, summed per stage and over the whole. Turns run
// one after another, so their seconds add rather than overlap, and every waiting between them — the
// examination, the deployment — stands outside every run and is counted for none of it.
//
// A run going now holds no figures until it ends: its seconds are counted to the reading, and what its turn has
// called and spent so far comes from the lines the console already tallies for the job's own line, minus what
// the job's closed runs stored, so the live part covers only the turn going. Where the two readings of the same
// closed turns disagree, the closed stored figures win and the live part stands at nought.

// One run of the ledger, as far as the figures need it.
export interface LedgerRun {
  // The run's unit: the job's run name, which is where its turn's lines stand too.
  unit: string;
  // The stage of the plan the turn worked, or null where the run names none.
  stage: number | null;
  // Epoch milliseconds; the end is null while the turn still goes.
  startedAt: number;
  endedAt: number | null;
  // The calls the closed run counted within its span; null where the ledger answered none.
  tools: number | null;
  // What the turn spent, the four together; null where its road reported no figures.
  spent: TokenSplit | null;
}

// What the job's lines report so far, as its own line reads them: calls answered and every request's usage.
export interface LiveFigures {
  job: number;
  tools: number | null;
  spent: TokenSplit | null;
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

// The live part of one figure: what the tally holds beyond the job's stored sums, nought where it holds less.
function beyond(live: number | null, stored: number | null): number | null {
  if (live === null) return null;

  return Math.max(0, live - (stored ?? 0));
}

function beyondSpent(live: TokenSplit | null, stored: TokenSplit | null): TokenSplit | null {
  if (live === null) return null;

  return {
    inputTokens: beyond(live.inputTokens, stored?.inputTokens ?? null),
    outputTokens: beyond(live.outputTokens, stored?.outputTokens ?? null),
    cacheReadTokens: beyond(live.cacheReadTokens, stored?.cacheReadTokens ?? null),
    cacheWriteTokens: beyond(live.cacheWriteTokens, stored?.cacheWriteTokens ?? null)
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

// The figures a closed run stored, into the sums of the whole, of its stage or of the runs naming none, and of its
// job alike.
function addClosed(sums: Sums, run: LedgerRun): void {
  sums.tools = addFigure(sums.tools, run.tools);
  sums.spent = addSpent(sums.spent, run.spent);
}

/**
 * The item's stage figures from the runs its jobs left, read at `readAt` (epoch milliseconds). Null where no
 * run was read at all; empty `stages` where none of them names a stage, which is what an agency that does not
 * keep stages yet leaves the stage lines without. The runs naming no stage are summed apart as `unstaged`, so the
 * stages and they together make the whole. `live` names the running job and what its lines have
 * reported so far, and that turn's share is counted to the stage its open run names.
 */
export function stageFigures(runs: readonly LedgerRun[], readAt: number, live: LiveFigures | null): ItemFigures | null {
  if (runs.length === 0) return null;

  const byStage = new Map<number, Sums>();
  const whole = emptySums();
  const unstaged = emptySums();
  const liveUnit = live === null ? null : `job-${live.job}`;
  const jobClosed = emptySums();
  let running: { stage: number | null; from: number } | null = null;
  let openRuns = 0;

  for (const run of runs) {
    const open = run.endedAt === null;
    const seconds = Math.max(0, Math.floor((((open ? readAt : run.endedAt) ?? run.startedAt) - run.startedAt) / 1000));

    const sums = run.stage === null ? unstaged : (byStage.get(run.stage) ?? emptySums());

    whole.seconds += seconds;
    sums.runs += 1;
    sums.seconds += seconds;
    if (run.stage !== null) byStage.set(run.stage, sums);

    if (!open) {
      addClosed(whole, run);
      addClosed(sums, run);
      if (liveUnit !== null && run.unit === liveUnit) addClosed(jobClosed, run);
    }

    if (open) openRuns += 1;
    if (open && (running === null || run.startedAt > running.from * 1000)) {
      running = { stage: run.stage, from: Math.floor(run.startedAt / 1000) };
    }
  }

  // The turn going now: what its job's lines hold beyond that job's closed runs, added to its stage and the whole.
  if (live !== null && running !== null && openRuns > 0) {
    const extraTools = beyond(live.tools, jobClosed.tools);
    const extraSpent = beyondSpent(live.spent, jobClosed.spent);

    whole.tools = addFigure(whole.tools, extraTools);
    whole.spent = addSpent(whole.spent, extraSpent);

    const sums = running.stage === null ? unstaged : byStage.get(running.stage);

    if (sums !== undefined) {
      sums.tools = addFigure(sums.tools, extraTools);
      sums.spent = addSpent(sums.spent, extraSpent);
    }
  }

  return {
    stages: [...byStage.entries()]
      .sort(([one], [other]) => one - other)
      .map(([stage, sums]) => ({ stage, runs: sums.runs, figures: figuresOf(sums) })),
    total: figuresOf(whole),
    unstaged: unstaged.runs === 0 ? null : { runs: unstaged.runs, figures: figuresOf(unstaged) },
    running,
    readAt: Math.floor(readAt / 1000)
  };
}
