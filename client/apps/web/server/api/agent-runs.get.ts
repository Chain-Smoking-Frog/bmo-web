import { jobRunName } from "#shared/run-name";

import { providerLabelOf, slotSourceOf } from "../utils/agency-words";
import { repositorySummary, runPlace, slotRunsOf } from "../utils/agent-list";
import { agentOwners, listedRuns } from "../utils/agent-ownership";

import type { H3Event } from "h3";

import type { SignedIn } from "../utils/accounts";
import type { Owner } from "../utils/agent-ownership";

import type { AgentRun, AgentRunsView, RoleReservation } from "#shared/agent-runs";
import type { AgentSummary, JobWait, RoleSlotRun, StopTarget } from "#shared/types";

// What the agents are doing now (docs/web.md, 「What each agent is doing now」): every run the agency's
// `GET /slots` names as let in, on the agent it names, with the place it works in and the item a stop of it reaches,
// and every role's slots kept by a reservation. The published client leaves the slot rows untyped, so they are read as
// the agency's `docs/api.md` states them.

type Held = Record<string, unknown>;

const held = (value: unknown): Held | null => (typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Held) : null);
const count = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? value : 0);

// A job going now, by its id: the run its log is kept under, the item it is a run of, and what it waits on.
interface JobGoing {
  run: string;
  itemId: number | null;
  waiting: JobWait | null;
}

// The job rows of the agency's `/jobs` answer, as far as this read needs them. The published client is pinned to the
// release vendored here and does not name `jobWaiting` yet, so these rows are read of the answer itself.
interface JobRow {
  id: number;
  itemId: number;
  runName: string | null;
  jobWaiting?: JobWait | null;
}

// The item a run is a job of: the item of the job the slot names, or else of the job holding the checkout its path
// is (the agency's `docs/api.md`, 「assignments and jobs」); none where no job of an item holds it.
function itemOf(job: JobGoing | null, path: string | null, repositories: readonly AgentSummary[]): number | null {
  const checkout = path === null ? undefined : repositories.flatMap((one) => one.checkouts).find((one) => one.path === path && one.jobId !== null);
  const itemId = job?.itemId ?? checkout?.itemId ?? null;

  return itemId === null || itemId <= 0 ? null : itemId;
}

// The jobs going now, by id, asked as the reader is; a read that fails names none, and a run then opens by the run
// its binding names.
async function jobsGoing(event: H3Event): Promise<Map<number, JobGoing>> {
  try {
    const page = await agencyRoute<{ items?: JobRow[] }>("GET", "/jobs?running=true&limit=500", undefined, {}, event);

    return new Map(
      (page.items ?? []).map((job): [number, JobGoing] => [
        job.id,
        { run: jobRunName({ id: job.id, runName: job.runName ?? null }), itemId: job.itemId, waiting: job.jobWaiting ?? null }
      ])
    );
  } catch {
    return new Map();
  }
}

// The runs a reader is told of: for the administrator, who reads every agent that has an owner, those of every
// account's and every unit's agents; for anyone else those of the agents their agent list holds (docs/web.md,
// 「Access」). A run that names no agent is told to every reader. Whose an agent is reads off the agency's own filing;
// an agent filed under no account and no unit is nobody's and its runs are told to nobody, and where the filing cannot be read,
// nobody else's run is told.
async function readersRuns(event: H3Event, reader: SignedIn, runs: RoleSlotRun[]): Promise<RoleSlotRun[]> {
  const asked = agency(event);
  const owners: ReadonlyMap<string, Owner> = await Promise.all([agencyCall(asked.GET("/supervisors")), agencyCall(asked.GET("/roles"))])
    .then(([supervisors, roles]) => agentOwners(supervisors.items, roles.roles))
    .catch(() => new Map());

  if (reader.administrator) return runs.filter((run) => run.agent === null || (owners.get(run.agent) ?? null) !== null);

  return listedRuns(runs, owners, reader.id);
}

export default defineEventHandler(async (event): Promise<AgentRunsView> => {
  const reader = await signedInUser(event);

  // The agency is asked as the reader, as every read of agent management's tabs is.
  const asked = agency(event);
  const [slots, repositories, jobs] = await Promise.all([
    agencyCall(asked.GET("/slots")),
    agencyCall(asked.GET("/repositories")).then((page) => page.items.map(repositorySummary)).catch(() => []),
    jobsGoing(event)
  ]);

  const runs = (await readersRuns(event, reader, slotRunsOf(slots))).map((run): AgentRun => {
    // A run opens its log by its job's run where the slot names the job, else by the run its binding names, else by the
    // role session it is bound to (the agency's `docs/api.md`, 「slots」).
    const job = run.jobId === null ? null : (jobs.get(run.jobId) ?? null);
    const itemId = itemOf(job, run.path, repositories);
    const stop: StopTarget | null = itemId === null ? null : { kind: "item", id: String(itemId) };

    return {
      role: run.role,
      agent: run.agent,
      place: runPlace(run.path, repositories),
      path: run.path,
      source: slotSourceOf(run.source),
      provider: run.provider === null ? null : providerLabelOf(undefined, run.provider),
      model: run.model,
      since: run.since,
      title: run.title,
      itemId,
      job: run.jobId ?? null,
      waiting: job?.waiting ?? null,
      log: job?.run ?? run.runName,
      session: run.session,
      stop
    };
  });

  const reservations = (Array.isArray(slots.items) ? slots.items : []).flatMap((item): RoleReservation[] => {
    const row = held(item);
    const reserved = count(row?.reserved);

    return typeof row?.role === "string" && reserved > 0 ? [{ role: row.role, reserved }] : [];
  });

  return { readAt: Date.now(), runs, reservations };
});
