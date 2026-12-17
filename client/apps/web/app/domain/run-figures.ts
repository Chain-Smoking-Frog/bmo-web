import { POLL_INTERVAL_MS } from "#shared/config";

import { ROUND_ENDED, useLiveRefresh } from "./events";
import { roadName, roadOutcome, stageLabel } from "./judgements";
import { countText } from "./numbers";
import { newTokens, tokenText } from "./usage";
import { shortModel } from "#shared/model-short";

import type { RoundSpend, RunProgress, SpendFigure, TokenSplit, RunFigures, RunRoad } from "#shared/types";
import type { CountedSoFar } from "./events";
import type { LogRow } from "./log";
import type { Translate } from "#shared/wording";
import type { Ref } from "vue";

// What a run spent, as a chip beside what the run answered: one figure, the tokens it wrote, and
// under it, when pressed, one line for every run the figure adds up — for a round of the chat agent's the
// whole round it belongs to, for any other run that run alone — each with its four kinds.
//
// The chip is what this one answer made. Read, cache read and cache write are what each request
// carried in, and a continued session carries the whole of itself in again on every round, so they
// say how long the session is rather than what the answer cost; they stand in the spread alone.

// A road written before the record kept what its run spent, or one whose run read nothing, has
// no figures; the four kinds then stand as the one dash an unmeasured kind reads as.
const UNMEASURED: TokenSplit = { inputTokens: null, outputTokens: null, cacheReadTokens: null, cacheWriteTokens: null };

// What a figure reads where nothing was measured.
const NOTHING = "—";

export interface RunLine {
  key: number;
  stage: string;
  road: string;
  // How it ended, where it did not simply answer.
  outcome: string | null;
  took: string;
  // The four kinds and the total they are shares of; each kind null where it was never measured.
  tally: TokenSplit & { tokens: number };
  // What the cache read says of the run where the context it carried in is known: how many requests it made, the
  // context each carried, and the cache read itself; null where the context is not known.
  requests: string | null;
}

// A chip and what it spreads into.
export interface SpendChip {
  text: string;
  // The count the text reads, which turns as it changes; none where the text is no count.
  figure: number | null;
  // Whether the figure is still an estimate, which a running round's is.
  estimated: boolean;
  lines: RunLine[];
}

// The row each run's chip stands under: the end of the run, which is where what it answered is.
// A run still going has no end yet, and no chip here.
export function runEnds(rows: readonly LogRow[]): Map<string, string> {
  const ends = new Map<string, string>();

  for (const row of rows) {
    if (row.depth === 0 && row.line.kind === "end") {
      ends.set(row.key, row.line.run);
    }
  }

  return ends;
}

// A figure's line inside a bubble names its road short where a rule shortens it (docs/web.md, 「Model names where room
// is short」), and whole otherwise.
function compactRoad(road: RunRoad): string {
  const whole = `${road.provider}/${road.model}`;
  const short = road.model === "" ? whole : shortModel(whole);

  return short === whole ? roadName(road) : short;
}

export function runLines(t: Translate, roads: readonly RunRoad[]): RunLine[] {
  return roads.map((road) => ({
    key: road.id,
    stage: stageLabel(t, road.stage),
    road: compactRoad(road),
    outcome: road.outcome === "answered" ? null : roadOutcome(t, road.outcome),
    took: `${countText(road.ms)}ms`,
    tally: tallyOf(road.tokens ?? UNMEASURED),
    requests: null
  }));
}

function tallyOf(split: TokenSplit): TokenSplit & { tokens: number } {
  return {
    ...split,
    tokens: (split.inputTokens ?? 0) + (split.outputTokens ?? 0) + (split.cacheReadTokens ?? 0) + (split.cacheWriteTokens ?? 0)
  };
}

// A figure's four kinds, with nothing known where no run of it was measured.
function splitOf(figure: SpendFigure): TokenSplit {
  return figure.measured === 0 ? UNMEASURED : figure;
}

// What the chip reads: the new tokens over the measured runs, or a dash where none was.
function spendCount(figure: SpendFigure): number | null {
  return figure.measured === 0 ? null : newTokens(figure);
}

export function spendText(figure: SpendFigure): string {
  const count = spendCount(figure);

  return count === null ? NOTHING : tokenText(count);
}

// The chip of one run or one round. A figure with runs of its own spreads into them; one without
// spreads into the one line of its own reading.
/**
 * Why a run's cache read stands as high as it does: a session carries its whole context in again on every request,
 * so the cache read over the context is about how many requests the run made. Null where either is not known.
 */
export function requestsText(t: Translate, cacheReadTokens: number | null, contextTokens: number | null | undefined): string | null {
  if (contextTokens === null || contextTokens === undefined || contextTokens <= 0 || cacheReadTokens === null || cacheReadTokens <= 0) return null;

  return [
    t("agents.label.run_requests", { n: countText(Math.max(1, Math.round(cacheReadTokens / contextTokens))) }),
    t("agents.label.run_context", { tokens: tokenText(contextTokens) }),
    t("agents.label.run_cache_read", { n: countText(cacheReadTokens) })
  ].join(" · ");
}

export function spendChip(t: Translate, figure: SpendFigure & { contextTokens?: number | null }, roads: readonly RunRoad[]): SpendChip {
  const lines =
    roads.length > 0
      ? runLines(t, roads)
      : [
          {
            key: 0,
            stage: t("agents.label.this_run"),
            road: "",
            outcome: figure.measured === 0 ? t("agents.label.unmeasured") : null,
            took: "",
            tally: tallyOf(splitOf(figure)),
            requests: figure.measured === 0 ? null : requestsText(t, figure.cacheReadTokens, figure.contextTokens)
          }
        ];

  return { text: spendText(figure), figure: spendCount(figure), estimated: false, lines };
}

export function roundChip(t: Translate, spend: RoundSpend): SpendChip {
  return spendChip(t, spend, spend.roads);
}

// The chip of a round still running, from what its stream has said so far. What it wrote is its
// thinking as the CLI counts it and its words and calls by their length, so it is marked as an
// estimate until the round's own figure replaces the chip; read, cache read and cache write are
// what the requests reported, and stand in the spread.
export function liveChip(t: Translate, progress: RunProgress | null, carried: CountedSoFar | null = null): SpendChip {
  // What the round's earlier pictures counted stands under the picture's own, so the figure never falls back as a
  // later send of the round, or a fresh picture of it, counts from nothing again.
  const own =
    progress === null || (progress.thinkingTokens === null && progress.writtenTokens === null)
      ? null
      : (progress.thinkingTokens ?? 0) + (progress.writtenTokens ?? 0);
  const before = carried === null ? null : carried.thinkingTokens + carried.writtenTokens;
  const written = own === null && (before === null || before === 0) ? null : (own ?? 0) + (before ?? 0);
  const spent = progress?.spent ?? null;
  const spentKind = (now: number | undefined, earlier: number | undefined): number | null =>
    now === undefined && (earlier === undefined || earlier === 0) ? null : (now ?? 0) + (earlier ?? 0);
  const split: TokenSplit = {
    inputTokens: spentKind(spent?.inputTokens, carried?.inputTokens),
    outputTokens: written,
    cacheReadTokens: spentKind(spent?.cacheReadTokens, carried?.cacheReadTokens),
    cacheWriteTokens: spentKind(spent?.cacheWriteTokens, carried?.cacheWriteTokens)
  };

  const count = written === null ? null : newTokens(split);

  return {
    text: count === null ? NOTHING : `~${tokenText(count)}`,
    figure: count,
    estimated: true,
    lines: [{ key: 0, stage: t("agents.status.running"), road: "", outcome: null, took: "", tally: tallyOf(split), requests: null }]
  };
}

// The chips of the runs a view is showing, asked for the runs whose end it holds and has not been
// told about yet. A run is written down as it ends, so the newest run without a chip is asked
// again whenever a round ends and on the poll; one that has a chip is never asked twice.
export function useRunChips(t: Translate, agent: string, rows: Readonly<Ref<LogRow[]>>): Ref<Map<string, SpendChip>> {
  const found = ref(new Map<string, SpendChip>());
  let asking = false;

  async function ask(runs: string[]): Promise<void> {
    if (asking || runs.length === 0) {
      return;
    }

    asking = true;

    try {
      const answer = await $fetch<{ runs: RunFigures[] }>(`/api/agents/${encodeURIComponent(agent)}/run-figures`, {
        query: { runs: runs.join(",") }
      });
      const next = new Map(found.value);

      for (const figure of answer.runs) {
        if (figure.spend !== null) {
          next.set(figure.run, spendChip(t, figure.spend, figure.roads));
        }
      }

      found.value = next;
    } catch {
      // Figures are beside the log, not part of it: a question that failed leaves the log as it is.
    } finally {
      asking = false;
    }
  }

  const missing = (): string[] => [...new Set(runEnds(rows.value).values())].filter((run) => !found.value.has(run));

  watch(
    () => [...runEnds(rows.value).values()].join(","),
    () => void ask(missing()),
    { immediate: true }
  );

  useLiveRefresh(() => void ask(missing().slice(-1)), { on: ROUND_ENDED, everyMs: POLL_INTERVAL_MS });

  return found;
}
