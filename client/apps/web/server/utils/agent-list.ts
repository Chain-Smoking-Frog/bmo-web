import { wording } from "#shared/wording";

import { bundleWordOf } from "./agency-words";
import { finiteNumber, nonEmptyText, recordOf } from "#shared/answer-values";

import type { Repository, Role, Supervisor } from "@agency/client";
import type { AgentSummary, RepositoryCheckout, RoleSlotRun, RoleView } from "#shared/types";

// The console's agent list out of the agency's own lists (docs/web.md, 「Sidebar」; the agency's docs/agents.md,
// 「Two axes」): every supervisor, every role and every repository, each its own entry, and what each role's slots
// hold now. The fields the published client leaves untyped — a repository's checkouts and the slots' runs — are
// read as the agency's `docs/api.md` states them, a field not found standing as none (docs/boundary.md, 「Gaps the
// console meets」).

type Held = Record<string, unknown>;

const EMPTY: Omit<AgentSummary, "name" | "kind" | "label"> = {
  aliases: null,
  icon: null,
  sessionScope: null,
  promptShape: null,
  defaultAnswerer: false,
  provider: null,
  model: null,
  effort: null,
  waitingFor: null,
  line: null,
  running: 0,
  waiting: 0,
  maxConcurrent: null,
  runs: [],
  path: null,
  node: null,
  checkouts: []
};

// The model and effort an order names for the provider its row stands on now, none where it names none there.
function onOrder(order: readonly { provider: string; model: string; effort: string | null }[], provider: string | null): { model: string | null; effort: string | null } {
  const entry = provider === null ? undefined : order.find((one) => one.provider === provider);

  return { model: entry?.model ?? null, effort: entry?.effort ?? null };
}

/** One supervisor as the agent list stands it, marked as the default answerer where the receiver's setting names it. */
export function supervisorSummary(supervisor: Supervisor, answerer: string | null): AgentSummary {
  return {
    ...EMPTY,
    name: supervisor.name,
    kind: "supervisor",
    label: nonEmptyText(supervisor.label),
    aliases: nonEmptyText(supervisor.aliases),
    icon: nonEmptyText(supervisor.icon),
    sessionScope: supervisor.sessionScope === "agent" || supervisor.sessionScope === "room" ? supervisor.sessionScope : null,
    promptShape: supervisor.promptShape === "window" || supervisor.promptShape === "pieces" ? supervisor.promptShape : null,
    defaultAnswerer: supervisor.name === answerer,
    provider: nonEmptyText(supervisor.provider),
    model: nonEmptyText(supervisor.model),
    effort: nonEmptyText(supervisor.effort)
  };
}

/** One role as the agent list stands it, with the runs its slots hold now. */
export function roleSummary(role: Role, runs: readonly RoleSlotRun[]): AgentSummary {
  const provider = nonEmptyText(role.provider);
  const placed = onOrder(roadsOf(seatsHere(role.agents ?? [])), provider);

  return {
    ...EMPTY,
    name: role.name,
    kind: "role",
    label: role.name,
    provider,
    model: placed.model,
    effort: placed.effort,
    waitingFor: nonEmptyText(role.waitingFor),
    line: nonEmptyText(role.line),
    running: role.running,
    waiting: role.waiting,
    maxConcurrent: role.maxConcurrent,
    runs: runs.filter((run) => run.role === role.name)
  };
}

/** One checkout of a repository, read as the agency's `docs/api.md` states it: its path and the job holding it, the job
 * standing beside the path or under `job`. */
export function checkoutOf(value: unknown): RepositoryCheckout | null {
  const checkout = recordOf(value);

  if (checkout === null) return null;

  const job = recordOf(checkout.job) ?? checkout;

  return {
    name: nonEmptyText(checkout.name),
    path: nonEmptyText(checkout.path),
    node: nonEmptyText(checkout.nodeName),
    jobId: finiteNumber(job.jobId),
    itemId: finiteNumber(job.itemId),
    role: nonEmptyText(job.role)
  };
}

/** One repository as the agent list stands it. */
export function repositorySummary(repository: Repository): AgentSummary {
  return {
    ...EMPTY,
    name: repository.name,
    kind: "repository",
    label: nonEmptyText(repository.label),
    icon: nonEmptyText(repository.icon),
    path: nonEmptyText(repository.path),
    node: nonEmptyText(repository.nodeName),
    checkouts: (Array.isArray(repository.checkouts) ? repository.checkouts : []).flatMap((one) => checkoutOf(one) ?? [])
  };
}

/** Every active run the agency's `GET /slots` answers, read as its `docs/api.md` states them. */
export function slotRunsOf(answer: unknown): RoleSlotRun[] {
  const items = recordOf(answer)?.items;

  return (Array.isArray(items) ? items : []).flatMap((item) => {
    const role = recordOf(item);
    const runs = role?.runs;

    return (Array.isArray(runs) ? runs : []).flatMap((value): RoleSlotRun[] => {
      const run = recordOf(value);
      const name = nonEmptyText(run?.role) ?? nonEmptyText(role?.role);

      return run === null || name === null
        ? []
        : [{
            role: name,
            path: nonEmptyText(run.path),
            provider: nonEmptyText(run.provider),
            model: nonEmptyText(run.model),
            source: nonEmptyText(run.source),
            since: finiteNumber(run.since),
            session: nonEmptyText(run.session),
            runName: nonEmptyText(run.runName),
            jobId: finiteNumber(run.jobId),
            title: nonEmptyText(run.title),
            agent: nonEmptyText(run.agent),
            seatPlace: nonEmptyText(run.place),
            roomId: null
          }];
    });
  });
}

/** Whether a seat's, a run's or a wait's place is the console's own: `todo`, or none. */
export function onOwnPlace(place: unknown): boolean {
  const named = nonEmptyText(place);

  return named === null || named === "todo";
}

/** The seats of the console's own place, the only ones its lists hold. */
export function seatsHere<Seat extends object>(seats: readonly Seat[]): Seat[] {
  return seats.filter((seat) => onOwnPlace(recordOf(seat)?.place));
}

/** A role with its cap, its runs and its waits counted over the console's own place alone, read off `GET /slots` and
 * the waiting `GET /slot-requests`: the agency counts every place. */
export function countedHere(role: Role, slots: unknown, waits: unknown): Role {
  const asked = recordOf(waits)?.items;
  const runsApart = slotRunsOf(slots).filter((run) => run.role === role.name && !onOwnPlace(run.seatPlace)).length;
  const waitsApart = (Array.isArray(asked) ? asked : []).filter((one) => recordOf(one)?.role === role.name && !onOwnPlace(recordOf(one)?.seatPlace)).length;
  const seatsApart = (role.agents ?? []).filter((agent) => agent.enabled && !onOwnPlace(recordOf(agent)?.place)).length;

  return {
    ...role,
    maxConcurrent: Math.max(0, role.maxConcurrent - seatsApart),
    running: Math.max(0, role.running - runsApart),
    waiting: Math.max(0, role.waiting - waitsApart)
  };
}

/** The roles with the bundles each gives, each bundle in the pack's words, for the screens that list them. */
export function roleViewsOf(roles: readonly Role[]): RoleView[] {
  return roles.map((role) => ({
    name: role.name,
    label: role.name,
    bundles: role.bundles.map((bundle) => ({ name: bundle.name, label: bundleWordOf(bundle.code, bundle.name) }))
  }));
}

/** What a run works in: the repository one of whose checkouts — or whose own folder — its path is, by that
 * repository's label, or the folder's last part where the path is no repository's. */
export function runPlace(path: string | null, repositories: readonly AgentSummary[]): string {
  if (path === null) return wording("agents.label.run_no_place");

  const repository = repositories.find((one) => one.path === path || one.checkouts.some((checkout) => checkout.path === path));

  if (repository !== undefined) return repository.label ?? repository.name;

  return path.split("/").filter((part) => part !== "").at(-1) ?? path;
}
