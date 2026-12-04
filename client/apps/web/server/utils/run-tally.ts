import { agency, agencyCall } from "./agency";

import type { TokenSplit } from "#shared/types";

// What a job has done so far, read off its own lines: the calls whose result has come back, and what its model's
// requests have reported spending. The agency answers a job's usage only once its turn has ended and no count of its
// calls at all (docs/boundary.md, 「Gaps the console meets」), while every line a model's request produced keeps that
// request's id and its usage in the metadata the writer filed, the same usage on every line of one request. So a
// run's lines are read once, only the newer ones on each later read, and every request's usage counts once. A kind a
// request's usage does not name stays none rather than nought, so a figure nobody reported never reads as 0.

// The most lines one read of the agency answers.
const AGENCY_PAGE = 500;

// The most runs whose tally the server keeps at once; the run asked about longest ago gives its place up first.
const RUNS_KEPT = 64;

interface RequestUsage {
  id: string;
  // Epoch milliseconds of the request's first line read; 0 where the line named no moment.
  at: number;
  input: number | null;
  output: number | null;
  cacheRead: number | null;
  cacheWrite: number | null;
}

// One job's tally: the newest line read, the moment of each call result, and every request's usage by its id.
interface RunTally {
  after: number;
  results: number[];
  requests: Map<string, RequestUsage>;
}

/** What a job has done so far: its calls whose result has come back, and its spend, null where no request has
 * reported any. */
export interface RunFigures {
  calls: number;
  spent: TokenSplit | null;
}

const tallies = new Map<number, RunTally>();

// A count the usage names, nought where it names no usable number, and none where it names none at all.
function countOf(value: unknown): number | null {
  if (value === undefined || value === null) return null;

  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;
}

/** The request a log line came from and the usage it reported, as the line's metadata keeps them under `request` in
 * the model API's own field names; null on a line no request's usage stands on. */
export function requestUsageOf(metadata: unknown, at = 0): RequestUsage | null {
  if (typeof metadata !== "object" || metadata === null) return null;

  const request = (metadata as Record<string, unknown>).request;

  if (typeof request !== "object" || request === null) return null;

  const { id, usage } = request as Record<string, unknown>;

  if (typeof id !== "string" || id === "" || typeof usage !== "object" || usage === null) return null;

  const figures = usage as Record<string, unknown>;

  return {
    id,
    at,
    input: countOf(figures.input_tokens),
    output: countOf(figures.output_tokens),
    cacheRead: countOf(figures.cache_read_input_tokens),
    cacheWrite: countOf(figures.cache_creation_input_tokens)
  };
}

/** Every request's usage added up, each request once, each kind none where no request named it; null where no
 * request has reported any. */
export function spendOf(requests: Iterable<RequestUsage>): TokenSplit | null {
  const all = [...requests];
  const sum = (figure: (one: RequestUsage) => number | null): number | null =>
    all.reduce<number | null>((total, one) => {
      const count = figure(one);

      return count === null ? total : (total ?? 0) + count;
    }, null);

  if (all.length === 0) return null;

  return {
    inputTokens: sum((one) => one.input),
    outputTokens: sum((one) => one.output),
    cacheReadTokens: sum((one) => one.cacheRead),
    cacheWriteTokens: sum((one) => one.cacheWrite)
  };
}

// The tally of a job, made the newest one kept.
function tallyOf(jobId: number): RunTally {
  const tally = tallies.get(jobId) ?? { after: 0, results: [], requests: new Map() };

  tallies.delete(jobId);
  tallies.set(jobId, tally);

  for (const oldest of tallies.keys()) {
    if (tallies.size <= RUNS_KEPT) break;
    tallies.delete(oldest);
  }

  return tally;
}

/** What one job has done so far, read on from where the last read of its lines stopped, and read by the job — the
 * one name its lines carry, which reaches every turn of it and asks nothing of the run ledger (docs/web.md,
 * 「Where the log comes from」). `since` (epoch milliseconds) narrows the figures to the lines written from that
 * moment, a request counted at its first line, which is how the turn going now is read apart from the job's
 * earlier turns. A read that fails leaves the figures as far as they were read: they stand beside the job's line,
 * not as part of it. */
export async function jobFigures(jobId: number, since = 0): Promise<RunFigures> {
  const tally = tallyOf(jobId);

  try {
    for (;;) {
      const page = await agencyCall(agency().GET("/log-lines", { params: { query: { jobId, after: tally.after, limit: AGENCY_PAGE } } }));

      for (const line of page.items) {
        // Two reads of one run may overlap; a line the other has counted already is passed over.
        if (line.id <= tally.after) continue;

        const at = typeof line.at === "number" ? line.at : 0;
        const request = requestUsageOf(line.metadata, at);

        // A request's usage stands on each of its lines alike; its first line read says when it was made.
        if (request !== null && !tally.requests.has(request.id)) tally.requests.set(request.id, request);
        if (line.kind === "tool-result") tally.results.push(at);
        tally.after = Math.max(tally.after, line.id);
      }

      if (!page.more || page.items.length === 0) break;
    }
  } catch {
    // What was read stands.
  }

  const requests = [...tally.requests.values()].filter((one) => one.at >= since);

  return { calls: tally.results.filter((at) => at >= since).length, spent: spendOf(requests) };
}
