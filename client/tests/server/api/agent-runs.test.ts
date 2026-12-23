import { afterAll, describe, expect, test } from "bun:test";

import { asked, routeOf } from "../../support/nitro";
import { standInAccountService } from "../../support/account-service";
import { answer, standIn } from "../../support/units";

import type { AgentRun, AgentRunsView } from "../../../apps/web/shared/agent-runs";
import type { JobWait } from "../../../apps/web/shared/types";

// What the roles tab is told the roles' agents are doing now (docs/web.md, 「Agent management screen」, the roles tab):
// every run the agency's `GET /slots` names as let in, on the agent it names, and beside it what that run's job waits
// on — the agency's kind and its facts, read of the same `/jobs` answer that names each run's log (the agency's
// `docs/api.md`, 「assignments and jobs」), so a reader can tell a waiting run without asking anything again.

const ADMIN = 1;

// The account service the console asks who the reader is: one platform administrator.
const service = standInAccountService({ users: [{ id: ADMIN, name: "boss", administrator: true }] });

process.env.WEB_SERVER_ADDRESS = service.address;
process.env.WEB_SERVER_TOKEN = service.token;

afterAll(() => {
  service.stop();
  delete process.env.WEB_SERVER_ADDRESS;
  delete process.env.WEB_SERVER_TOKEN;
});

const WAITING: JobWait = {
  for: "background-work",
  since: 1_700_000_000_000,
  resting: true,
  seat: null,
  checkout: null,
  service: null,
  question: null,
  parked: null,
  check: null,
  orderer: null,
  owes: null,
  reason: null,
  said: null,
  waits: [{ id: "run-a", kind: "shell", description: "photo test of the album screen", command: "bun run shot", since: 1_700_000_000_000, lastWroteAt: null, passed: null, failed: null }]
};

let jobsDown = false;

standIn("AGENCY", (call) => {
  if (call.path.startsWith("/slots")) {
    return answer({
      items: [
        {
          role: "coder",
          reserved: 1,
          runs: [
            { role: "coder", agent: "agent-a", place: "todo", path: "/srv/repo-a", provider: null, model: null, source: "job", since: 1_700_000_000_000, session: null, runName: null, jobId: 91, title: null },
            { role: "coder", agent: "agent-b", path: "/srv/repo-b", provider: null, model: null, source: "job", since: 1_700_000_000_000, session: null, runName: null, jobId: 92, title: null },
            { role: "coder", agent: "agent-c", path: null, provider: null, model: null, source: "ask", since: 1_700_000_000_000, session: "session-c", runName: "ask-c", jobId: null, title: "Look into a thing" },
            { role: "coder", agent: "agent-n", path: null, provider: null, model: null, source: "ask", since: 1_700_000_000_000, session: "session-n", runName: "ask-n", jobId: null, title: "Nobody's" },
            { role: "coder", agent: "agent-p", place: "project-3", path: "/srv/repo-a", provider: null, model: null, source: "job", since: 1_700_000_000_000, session: null, runName: null, jobId: 94, title: null }
          ]
        }
      ]
    });
  }

  if (call.path.startsWith("/repositories")) return answer({ items: [], more: false });
  if (call.path.startsWith("/supervisors")) return answer({ items: [], more: false });
  // Whose each role agent is: two the administrator's, one another account's, and agent-n filed under no account,
  // which is nobody's and whose run is told to nobody, the administrator neither.
  if (call.path.startsWith("/roles")) {
    return answer({
      roles: [
        {
          name: "coder",
          agents: [
            { name: "agent-a", ownerAccount: String(ADMIN) },
            { name: "agent-b", ownerAccount: String(ADMIN) },
            { name: "agent-c", ownerAccount: "5" },
            { name: "agent-n", ownerAccount: null },
            { name: "agent-p", ownerAccount: String(ADMIN) }
          ]
        }
      ],
      bundles: [],
      lines: []
    });
  }

  if (call.path.startsWith("/jobs")) {
    if (jobsDown) return answer({ code: "service-unavailable", error: "the store is not open" }, 503);

    return answer({
      items: [
        { id: 91, itemId: 42, runName: null, jobWaiting: WAITING },
        // Job 93 waits on a seat and stands no run the slots name; job 92 works on something.
        { id: 92, itemId: 43, runName: null, jobWaiting: null },
        { id: 93, itemId: 44, runName: null, jobWaiting: { ...WAITING, for: "seat", seat: "agent-d", waits: [] } }
      ],
      more: false
    });
  }

  return answer({ code: "no-route", error: "no route" }, 404);
});

const handler = await routeOf<AgentRunsView>(import("../../../apps/web/server/api/agent-runs.get"));

const runsOf = async (): Promise<AgentRun[]> => {
  const { answer: view, status } = await asked(handler, {});

  expect(status).toBe(200);

  return view!.runs;
};

const byAgent = (runs: readonly AgentRun[]): Record<string, AgentRun> =>
  Object.fromEntries(runs.map((one) => [one.agent ?? "", one])) as Record<string, AgentRun>;

describe("what each agent is doing now", () => {
  test("carries what a run's job waits on, as the agency answered the kind of it", async () => {
    const runs = byAgent(await runsOf());

    expect(runs["agent-a"]?.waiting).toEqual(WAITING);
    expect(runs["agent-a"]?.job).toBe(91);
    expect(runs["agent-a"]?.itemId).toBe(42);
    // A job at work with nothing to wait on carries no wait, which is what stands a turning mark on its cell.
    expect(runs["agent-b"]?.waiting).toBeNull();
    // A run no job of the answers carries — an ask, or a job the read did not name — waits on nothing the console may say.
    expect(runs["agent-c"]?.waiting).toBeNull();
    expect(runs["agent-c"]?.job).toBeNull();
    // The reservations the tab counts are still read beside the runs.
    expect((await asked(handler, {})).answer?.reservations).toEqual([{ role: "coder", reserved: 1 }]);
  });

  test("holds no run let in on a seat of another place than the console's own queue", async () => {
    expect(Object.keys(byAgent(await runsOf())).sort()).toEqual(["agent-a", "agent-b", "agent-c"]);
  });

  test("fails where the read of the jobs fails, never standing runs whose waits it could not read", async () => {
    jobsDown = true;
    const read = await asked(handler, {});
    jobsDown = false;

    expect(read.status).toBe(503);
    expect(read.answer).toBeNull();
  });
});
