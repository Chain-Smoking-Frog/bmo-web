import { STATUS_HISTORY_LIMIT, WORKER_AGENT } from "#shared/config";
import { jobRunName } from "#shared/run-name";

import { agency, agencyCall, agencyRoute, isJobUnderWay } from "./agency";
import { requireReadableAgent } from "./agent-reach";
import { job as jobService, jobCall } from "./job";
import { jobFigures } from "./run-tally";
import { placeUnstaged, runSeconds, seatWaits, stageFigures, waitedOf } from "./stage-figures";
import { readTodoReviews } from "./todos";
import { planOf } from "../../app/domain/tool-view";

import type { Job as AgencyJob } from "@agency/client";
import type { components } from "@agency/client/schema";
import type { H3Event } from "h3";
import type { ItemJob, ItemRuns, JobLine, JobPrompt, JobRecord, LiveRun, RanOn } from "#shared/types";
import type { RunFigures } from "./run-tally";
import type { LedgerRun, StageReport } from "./stage-figures";

// A worker's job and the jobs that have just run, as the agency's fixed API reads them (the agency's `docs/api.md`,
// 「assignments and jobs」), into the shapes the worker's screen and the home screen draw. The agency's times are
// milliseconds and the console's seconds.

const seconds = (ms: number): number => Math.floor(ms / 1000);

// How many jobs under way the board reads. More than any machine runs at once, and the agency's largest page.
const LIVE_JOBS_LIMIT = 500;

// The jobs a screen of the agency's names keeps its line for: a repository's, the jobs run in it, and where the
// name is a checkout of one, that checkout's jobs; otherwise a role's, the jobs run as it (the agency's
// `docs/api.md`, 「assignments and jobs」 — it filters by repository, role, item, room and holder, and a checkout
// is none of those, so its repository is asked for and its own jobs kept).
async function jobsOf(name: string): Promise<AgencyJob[]> {
  const inRepository = await agencyCall(agency().GET("/jobs", { params: { query: { repositoryName: name, limit: 50 } } }));

  if (inRepository.items.length > 0) return inRepository.items;

  const base = await repositoryOf(name);

  if (base !== null && base !== name) {
    const inBase = await agencyCall(agency().GET("/jobs", { params: { query: { repositoryName: base, limit: 50 } } }));
    const ofCheckout = inBase.items.filter((job) => job.workerName === name);

    if (ofCheckout.length > 0) return ofCheckout;
  }

  // The published client names no `roleName` filter, which the agency's document states; it is asked as written there,
  // and the answer is held to the role all the same.
  const asked = await agencyRoute<{ items: AgencyJob[] }>("GET", `/jobs?roleName=${encodeURIComponent(name)}&limit=50`);

  return asked.items.filter((job) => job.roleName === name);
}

// The repository a checkout's name belongs to, as the agency's list of repositories says; null where the name is
// no checkout of one it holds.
async function repositoryOf(checkout: string): Promise<string | null> {
  const page = await agencyCall(agency().GET("/repositories")).catch(() => null);

  return page?.items.find((repository) => repository.checkouts?.some((one) => one.name === checkout))?.name ?? null;
}

// The job a line speaks of: the run named, where a run is named, and none where it is not one of these jobs;
// otherwise the one going — starting, running or under its orderer's review — otherwise the latest.
function jobChosen(jobs: readonly AgencyJob[], run: string | null): AgencyJob | null {
  // A link names a run by its name, which for a job is its number's name even before its row has been given one, or
  // by the bare number of a row of the ledger it was drawn from.
  const asked = run?.trim() ?? "";

  if (asked !== "") return jobs.find((job) => jobRunName(job) === asked || String(job.runId ?? job.id) === asked) ?? null;

  return jobs.find((job) => isJobUnderWay(job.state)) ?? [...jobs].sort((one, other) => other.startedAt - one.startedAt)[0] ?? null;
}

/** The job a screen keeps its line for: the job its link names, or the one the worker's or role's own jobs speak
 * of, or null where it has none. */
export async function readWorkerJob(worker: string, run: string | null): Promise<JobLine | null> {
  const job = jobChosen(await jobsOf(worker), run);

  return job === null ? null : await jobLineOf(job, job.agentName ?? job.workerName ?? job.roleName ?? worker);
}

/** The job of one number, read as the signed-in person reads it: a job the agency holds back from them answers as one
 * that does not stand, and the agent its lines stand under is then judged as every agent is, so a screen reaches its
 * job through its number whatever name stands in its address (docs/web.md, 「Access」). */
export async function readableJob(event: H3Event, jobId: number): Promise<AgencyJob | null> {
  let job: AgencyJob | null;

  try {
    job = await agencyCall(agency(event).GET("/jobs/{jobId}", { params: { path: { jobId } } }));
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode === 404) return null;

    throw error;
  }

  await requireReadableAgent(event, job.agentName ?? job.workerName ?? job.roleName ?? "");

  return job;
}

/** The line of a job the reader has already been held to. */
export async function readJobLine(job: AgencyJob): Promise<JobLine> {
  return jobLineOf(job, job.agentName ?? job.workerName ?? job.roleName ?? "");
}

// One job as its line reads it, under the agent its log lines stand under: when it started and ended as its record
// holds them, and its tool calls and tokens as its run counts them.
async function jobLineOf(job: AgencyJob, agent: string): Promise<JobLine> {
  const figures: RunFigures = await jobFigures(job.id);

  return {
    job: job.id,
    run: jobRunName(job),
    agent,
    todoId: job.itemId,
    title: null,
    purpose: null,
    startedAt: seconds(job.startedAt),
    finishedAt: job.endedAt === null ? null : seconds(job.endedAt),
    tools: figures.calls,
    models: [],
    // The agency's own figure once the send has ended; what the run has reported so far while it runs.
    spent: job.endedAt === null ? figures.spent : (job.usage ?? null)
  };
}

/** The prompt of the job that line speaks of, or null where the worker has none. */
export async function readWorkerJobPrompt(worker: string, run: string | null): Promise<JobPrompt | null> {
  const job = await jobNamed(worker, run);

  return job === null ? null : readJobPrompt(job);
}

/** The prompt of a job the reader has already been held to, or null where it left none. */
export async function readJobPrompt(job: AgencyJob): Promise<JobPrompt | null> {
  try {
    const prompt = await agencyCall(agency().GET("/jobs/{jobId}/prompt", { params: { path: { jobId: job.id } } }));

    return { text: prompt.text, english: prompt.english ?? null };
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode === 404) return null;
    throw error;
  }
}

async function jobNamed(worker: string, run: string | null): Promise<AgencyJob | null> {
  return jobChosen(await jobsOf(worker), run);
}

/** The jobs that have just run, newest first, as many as are read of a kind. */
export async function readRecentJobs(): Promise<JobRecord[]> {
  const [ended, stopped] = await Promise.all([
    agencyCall(agency().GET("/jobs", { params: { query: { state: "ended", limit: STATUS_HISTORY_LIMIT } } })),
    agencyCall(agency().GET("/jobs", { params: { query: { state: "stopped", limit: STATUS_HISTORY_LIMIT } } }))
  ]);
  const jobs = new Map([...ended.items, ...stopped.items].map((job) => [job.id, job]));

  return [...jobs.values()]
    .sort((one, other) => other.startedAt - one.startedAt)
    .map((job) => ({
      id: job.id,
      unit: "",
      chatId: 0,
      model: null,
      launchedAt: seconds(job.startedAt),
      finishedAt: job.endedAt === null ? null : seconds(job.endedAt),
      outcome: job.outcome,
      ok: job.outcome === "ok" ? true : job.outcome === null ? null : false,
      todoId: job.itemId,
      attempt: 1,
      purpose: job.report,
      // A job's lines stand under the agent its item named, the one that did the work (the agency's
      // docs/run-records.md, 「Agent log」); a job that named none stands under the checkout it ran in.
      worker: job.agentName ?? job.workerName ?? job.roleName,
      repository: job.repositoryName ?? null,
      checkout: job.workerName ?? null
    }));
}

// The room a job ran for. The agency's answer carries it beside the job, though its published client does not
// name the field yet, so it is read from the answer as it stands. A launch that named no room is placed by the
// item it is a run of, whose scope is the room the item was filed for; an item of no room, or one the job service
// no longer holds, leaves the run in no room.
async function roomOf(job: AgencyJob): Promise<number | null> {
  const direct = (job as AgencyJob & { roomId?: number | null }).roomId;

  if (typeof direct === "number") return direct;
  if (job.itemId <= 0) return null;

  try {
    const item = await jobCall(
      jobService().GET("/items/{itemId}", { params: { path: { itemId: job.itemId } } })
    );
    const scope = item.scope?.trim() ?? "";

    return /^-?\d+$/.test(scope) ? Number(scope) : null;
  } catch {
    return null;
  }
}

// One job under way, as the home screen and an agent's screen read it: a worker's run, named by the run its
// log stands under, of the item it is a run of, in the room it reports to. The agency says no model while the
// job runs, and none of its ceiling, depth or launcher; the job's item is what a stop from the board names.
function liveRunOf(job: AgencyJob, room: number | null): LiveRun {
  return {
    id: job.id,
    kind: "worker",
    // A job's lines stand under the agent its item named, so its line leads to that agent's log; a job that
    // named none stands under the checkout it runs in, else the role's name.
    agent: job.agentName ?? job.workerName ?? job.roleName,
    repository: job.repositoryName ?? null,
    checkout: job.workerName ?? null,
    chatId: room,
    messageId: null,
    startedAt: seconds(job.startedAt),
    unit: jobRunName(job),
    capSeconds: null,
    depth: null,
    model: null,
    startedBy: null,
    todoId: job.itemId > 0 ? job.itemId : null,
    purpose: null,
    progress: null,
    waiting: null,
    stop: job.itemId > 0 ? { kind: "item", id: String(job.itemId) } : null
  };
}

/**
 * The jobs running beside the chat, as the agency's `running` filter lists them: starting, running, or reviewing while
 * the job's report awaits its orderer's move, which still holds its agent's seat and so is still going.
 */
export async function readLiveRuns(): Promise<LiveRun[]> {
  const listed = await agencyCall(agency().GET("/jobs", { params: { query: { running: true, limit: LIVE_JOBS_LIMIT } } }));
  // Each job is held to its own state, so a list answering more than its filter asked for hands on no job that has ended.
  const jobs = listed.items.filter((job) => isJobUnderWay(job.state));
  const rooms = await Promise.all(jobs.map(roomOf));

  return jobs.map((job, at) => liveRunOf(job, rooms[at] ?? null));
}

// The most lines of a job's run read for its plan and its road: a plan is laid out early and rewritten as it goes, and
// a run longer than this has both in the lines read.
const RUN_LINES = 500;

// The most runs one page of the agency's ledger answers, and the pages of them this read walks: an item's sends
// across all its jobs stay far under what ten pages hold, and a walk that ends short of the whole still sums what
// it read.
const RUNS_PAGE = 500;
const RUNS_PAGES = 10;

// One run of the ledger as the agency answers it, with the run's `stage`: answered by an agency that keeps it and
// absent from one that does not yet (the agency's `docs/api.md`, 「runs」), which reads as a run working no stage.
type LedgerRow = components["schemas"]["Run"] & { stage?: number | null };

/** The runs the item's jobs left, newest first over the pages: every run whose unit is one of their names, in one
 * read of the ledger. */
export async function ledgerRuns(names: readonly string[]): Promise<LedgerRun[]> {
  const unique = [...new Set(names)];
  const rows: LedgerRow[] = [];
  let before: number | undefined;

  for (let page = 0; page < RUNS_PAGES; page += 1) {
    const read = await agencyCall(
      agency().GET("/runs", {
        params: { query: { names: unique.join(","), limit: RUNS_PAGE, ...(before === undefined ? {} : { before }) } }
      })
    );
    const items: LedgerRow[] = read.items;

    rows.push(...items);

    const ids = items.map((one) => one.id);

    if (!read.more || ids.length === 0) break;
    before = Math.min(...ids);
  }

  return rows.map((row) => {
    const counts = (row.counts ?? {}) as { tools?: unknown };
    const usage = row.usage;
    const figure = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);

    return {
      unit: row.unitName,
      stage: typeof row.stage === "number" ? row.stage : null,
      startedAt: row.startedAt,
      endedAt: row.endedAt,
      tools: figure(counts.tools),
      spent:
        usage === null || usage === undefined
          ? null
          : {
              inputTokens: figure(usage.inputTokens),
              outputTokens: figure(usage.outputTokens),
              cacheReadTokens: figure(usage.cacheReadTokens),
              cacheWriteTokens: figure(usage.cacheWriteTokens)
            }
    };
  });
}

// The reports of the item's review, which tell the stage a send run before the agency stamped stages worked
// (`placeUnstaged`), and its passes, which close an examination ahead of a seat wait (`seatWaits`). A review that
// cannot be read places no such send and takes no examination out, and the figures stand without it.
async function stageReports(todoId: number): Promise<{ reports: StageReport[]; passes: StageReport[] }> {
  try {
    const entries = await readTodoReviews(todoId);
    const of = (kind: "report" | "pass"): StageReport[] =>
      entries.filter((one) => one.kind === kind).map((one) => ({ stage: one.stage, job: one.job, at: one.at * 1000 }));

    return { reports: of("report"), passes: of("pass") };
  } catch {
    return { reports: [], passes: [] };
  }
}

// The road an answer line names: its record's `model`, a `[provider, model]` pair.
function roadOf(text: string): RanOn | null {
  try {
    const record = JSON.parse(text) as { model?: unknown };
    const pair: unknown = typeof record.model === "string" ? JSON.parse(record.model) : record.model;

    return Array.isArray(pair) && typeof pair[0] === "string" && typeof pair[1] === "string" ? { provider: pair[0], model: pair[1], changed: false } : null;
  } catch {
    return null;
  }
}

// One job of an item as its line in the item's job record reads it: under way while its send or its review goes on.
function itemJobOf(job: AgencyJob): ItemJob {
  return {
    job: job.id,
    run: jobRunName(job),
    agent: job.agentName ?? job.workerName ?? job.roleName ?? "",
    state: isJobUnderWay(job.state) ? "running" : job.state === "stopped" ? "stopped" : "ended",
    startedAt: seconds(job.startedAt),
    finishedAt: job.endedAt === null ? null : seconds(job.endedAt),
    worked: null,
    waited: null
  };
}

/**
 * The jobs of an item, read from the agency: how many ran it and for how long, every one of them, and of its latest —
 * the item's own job that started last — its line, the road it answered on and the newest plan it laid out of its own
 * (docs/web.md, the TODO modal's state tab and its job record). They are asked by the item's number alone: a job whose
 * checkout no repository holds any longer names no repository, so narrowing by one would lose it (docs/boundary.md,
 * 「An item's jobs, and the job a stage ran in」). The runs those jobs left give the item its stage figures
 * (`stage-figures.ts`): what each stage of the plan worked, called and spent, and the whole over them, and each job
 * what it worked and waited for seats.
 */
export async function itemRunsOf(todoId: number): Promise<ItemRuns> {
  const query = { itemId: todoId, limit: 50 };
  const jobs = (await agencyCall(agency().GET("/jobs", { params: { query } }))).items.filter((one) => one.itemId === todoId);
  const ended = jobs.filter((one) => one.endedAt !== null);
  const newestFirst = [...jobs].sort((one, other) => other.startedAt - one.startedAt);
  const latest = newestFirst[0];
  const runs: ItemRuns = {
    attempts: jobs.length,
    seconds: ended.length === 0 ? null : ended.reduce((sum, one) => sum + ((one.endedAt ?? one.startedAt) - one.startedAt) / 1000, 0),
    ranOn: null,
    plan: [],
    latest: null,
    jobs: newestFirst.map(itemJobOf),
    figures: null
  };

  if (latest === undefined) return runs;

  const agent = latest.agentName ?? latest.workerName ?? latest.roleName;
  const [jobLine, read] = await Promise.all([
    jobLineOf(latest, agent),
    agencyCall(agency().GET("/log-lines", { params: { query: { jobId: latest.id, after: 0, limit: RUN_LINES } } }))
  ]);
  const lines = read.items;

  runs.latest = jobLine;

  for (const line of [...lines].reverse()) {
    if (runs.ranOn === null && line.kind === "answer") runs.ranOn = roadOf(line.text);
    if (runs.plan.length === 0 && line.kind === "tool") runs.plan = planOf(line.text) ?? [];
  }

  // The runs of every job that carried the item, in one read of the ledger by their names. A ledger that does not
  // answer, or does not answer stages yet, leaves the item without figures (docs/boundary.md, 「Gaps the console
  // meets」): the stage lines and the whole stand as they did before them.
  try {
    const [read, { reports, passes }] = await Promise.all([ledgerRuns(newestFirst.map((job) => jobRunName(job))), stageReports(todoId)]);
    const ledger = placeUnstaged(read, reports, new Map(jobs.map((job) => [jobRunName(job), { job: job.id, endedAt: job.endedAt }])));
    // The running job's send is read from its own lines since its newest open run started (docs/boundary.md,
    // 「What a job has called and spent so far」).
    const openRun = ledger
      .filter((run) => run.unit === jobRunName(latest) && run.endedAt === null)
      .reduce<LedgerRun | null>((newest, run) => (newest === null || run.startedAt > newest.startedAt ? run : newest), null);
    const figures = latest.endedAt === null && openRun !== null ? await jobFigures(latest.id, openRun.startedAt) : null;
    const live = figures === null ? null : { unit: jobRunName(latest), tools: figures.calls, spent: figures.spent };

    const readAt = Date.now();
    const waits = seatWaits(ledger, new Map(jobs.map((job) => [jobRunName(job), { job: job.id, startedAt: job.startedAt }])), passes);

    runs.figures = stageFigures(ledger, readAt, live, waits);
    runs.jobs = runs.jobs.map((one) => ({
      ...one,
      worked: ledger.filter((run) => run.unit === one.run).reduce((sum, run) => sum + runSeconds(run, readAt), 0),
      waited: waitedOf(waits.get(one.run))
    }));
  } catch {
    runs.figures = null;
  }

  return runs;
}
