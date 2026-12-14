import { afterAll, describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { asked, routeOf } from "../../support/nitro";
import { standInAccountService } from "../../support/account-service";
import { answer, standIn } from "../../support/units";
import { scratchWebDatabase } from "../../support/web-database";

import type { AgentList } from "../../../apps/web/shared/types";

// The agent list as the agency answers it: its supervisors with the rooms the receiver names for each, its roles with the runs
// their slots hold now, its repositories with their checkouts, and the line a job goes out on. An agency that does not
// answer leaves the list empty and says so. The gate order is the gate unit's, which is not split, so none stands
// beside the list; the supervisor the receiver's default answerer setting names does. Of the supervisors only the
// reader's own stand, and of the role agents with their runs and the repositories the reader's own alone, one filed
// under no account being nobody's, and under a supervisor only the rooms the reader's room list holds (docs/web.md,
// 「Access」): the reader here is the administrator, whose own account the supervisor agent-a stands under, and
// account 5 is another person's.

// Room reach reads the rooms an account left from the console's own tables.
await scratchWebDatabase();

const OTHER = 5;
const ADMIN = 1;

// The account service the console asks who the reader is: one platform administrator, holding no sender of their own.
const service = standInAccountService({ users: [{ id: ADMIN, name: "boss", administrator: true }] });

process.env.WEB_SERVER_ADDRESS = service.address;
process.env.WEB_SERVER_TOKEN = service.token;

afterAll(() => {
  service.stop();
  delete process.env.WEB_SERVER_ADDRESS;
  delete process.env.WEB_SERVER_TOKEN;
});

let agencyAnswers = true;
// A refusal the agency answers every call with while it answers, where one is set.
let agencyRefuses: number | null = null;

const ROAD = { provider: "codex", model: "model-a", effort: "high", thinking: null, answerTokens: null };
// One agent of a role on that road.
const AGENT = (role: string, name: string, ownerAccount: string | null) => ({
  ...ROAD, name, role, enabled: true, keepsCache: false, sessions: "keep", foldRatio: null, prompt: null, bundles: null, skills: null,
  followsSupervisor: false, carries: false, ownerAccount
});
const AGENTS = (role: string) => [AGENT(role, `${role}-01`, String(ADMIN)), AGENT(role, `${role}-nobodys`, null)];

standIn("AGENCY", (call) => {
  if (!agencyAnswers) return answer({ code: "service-unavailable", error: "the store is not open" }, 503);
  if (agencyRefuses !== null) return answer({ code: "internal", error: "the read broke" }, agencyRefuses);

  if (call.path === "/supervisors/agent-a/rooms") {
    return answer({ items: [{ roomId: 42, runs: 3, lastRunId: 9, lastRunUnit: "chat:42:1700000005500", lastStartedAt: 1_700_000_005_500, lastFinishedAt: null }], more: false });
  }

  if (call.path.startsWith("/supervisors")) {
    return answer({
      items: [
        {
          name: "agent-a", label: "Agent A", ownerAccount: ADMIN, aliases: null, icon: "i-material-symbols-mark-a", sessionScope: "agent",
          turnShape: "window", brainFolder: null, repository: null, warming: {}, foldRatio: 0.8, gates: null, voice: null,
          sampling: null, provider: "codex", model: "model-a", effort: "high", thinking: null, answerTokens: null
        },
        {
          name: "agent-b", label: "Agent B", ownerAccount: OTHER, aliases: null, icon: null, sessionScope: "agent",
          turnShape: "window", brainFolder: null, repository: null, warming: {}, foldRatio: 0.8, gates: null, voice: null,
          sampling: null, provider: "codex", model: "model-a", effort: "high", thinking: null, answerTokens: null
        }
      ],
      more: false
    });
  }

  if (call.path.startsWith("/roles")) {
    return answer({
      roles: [
        {
          name: "worker", code: "worker", label: "Worker", prompt: null, description: null,
          bundles: [{ name: "graph.read", code: "graph-read", label: "Graph" }], line: "worker", agents: [...AGENTS("worker"), { ...AGENT("worker", "worker-other", String(OTHER)), model: "model-b" }, { ...AGENT("worker", "worker-apart", String(ADMIN)), place: "project-3" }],
          maxConcurrent: 4, running: 2, waiting: 2, provider: "codex", waitingFor: null
        },
        {
          name: "role-x", code: "role-x", label: "Role X", prompt: null, description: null, bundles: [], line: "search", agents: AGENTS("role-x"),
          maxConcurrent: 2, running: 0, waiting: 0, provider: null,
          waitingFor: "no quota"
        }
      ],
      bundles: [],
      lines: ["worker", "search"]
    });
  }

  if (call.path.startsWith("/repositories")) {
    return answer({
      items: [
        {
          name: "repo-a", label: "Repository A", icon: null, ownerAccount: ADMIN, path: "/srv/repo-a", nodeName: null,
          prefixDocuments: [], preamble: null, rules: null, devCommand: null, pin: null, downgradeHeal: true, sampling: null,
          checkouts: [{ name: "repo-a", path: "/srv/repo-a", nodeName: null, job: { jobId: 7, itemId: 42, role: "worker" } }, { name: "repo-a-1", path: "/srv/repo-a-1", nodeName: null, job: null }]
        },
        {
          name: "repo-n", label: "Nobody's repository", icon: null, ownerAccount: null, path: "/srv/repo-n", nodeName: null,
          prefixDocuments: [], preamble: null, rules: null, devCommand: null, pin: null, downgradeHeal: true, sampling: null, checkouts: []
        },
        {
          name: "repo-b", label: "Repository B", icon: null, ownerAccount: OTHER, path: "/srv/repo-b", nodeName: null,
          prefixDocuments: [], preamble: null, rules: null, devCommand: null, pin: null, downgradeHeal: true, sampling: null, checkouts: []
        },
        {
          name: "repo-u", label: "A unit's repository", icon: null, ownerAccount: null, ownerUnit: 3, path: "/srv/repo-u", nodeName: null,
          prefixDocuments: [], preamble: null, rules: null, devCommand: null, pin: null, downgradeHeal: true, sampling: null, checkouts: []
        }
      ],
      more: false
    });
  }

  if (call.path.startsWith("/slot-requests")) {
    return answer({ items: [{ role: "worker", seatPlace: "project-3" }, { role: "worker", seatPlace: null }], more: false });
  }

  if (call.path.startsWith("/slots")) {
    return answer({
      items: [
        { role: "worker", maxConcurrent: 3, active: 1, reserved: 0, waiting: 0, runs: [{ role: "worker", path: "/srv/repo-a", provider: "codex", model: "model-a", source: "job", since: 1_000, agent: "worker-01", runName: "run-a" }, { role: "worker", path: "/srv/repo-b", provider: "codex", model: "model-b", source: "job", since: 2_000, agent: "worker-other" }, { role: "worker", path: "/srv/repo-n", provider: "codex", model: "model-a", source: "job", since: 3_000, agent: "worker-nobodys" }, { role: "worker", path: "/srv/repo-a", provider: "codex", model: "model-a", source: "job", since: 500, agent: "worker-apart", place: "project-3" }] },
        { role: "role-x", maxConcurrent: 2, active: 0, reserved: 0, waiting: 0, runs: [] }
      ]
    });
  }

  // The run ledger names the room the open run works for.
  if (call.path.startsWith("/runs?") && call.path.includes("names=run-a")) {
    return answer({ items: [{ id: 5, name: "run-a", agentName: "worker", unitName: "run-a", roomId: -7, state: "open" }], more: false });
  }

  if (call.path.startsWith("/jobs")) return answer({ items: [{ id: 7, roleName: "worker" }], more: false });

  return answer({ code: "no-route", error: "no route" }, 404);
});
standIn("RECEIVER", (call) => {
  if (call.path === "/default-answerer") return answer({ supervisor: "agent-a" });
  // The default answerer answers the room its turns went into, and a room naming none it never spoke in; the room it
  // spoke in and that names another supervisor now is not its own.
  if (call.path === "/supervisors/agent-a/rooms") {
    return answer({ items: [{ id: 42, title: null, named: false, alone: true }, { id: -7, title: "Room", named: false, alone: true }, { id: -9, title: "Theirs", named: false, alone: true }], more: false });
  }
  // The administrator is a member of 42 and -7; -9 is another account's private room.
  if (call.path === `/accounts/${ADMIN}/rooms`) return answer({ rooms: [42, -7] });
  if (call.path === "/rooms" || call.path.startsWith("/rooms?")) {
    return answer({
      items: [
        { id: 42, title: null, added: true, listened: false, privateOf: null, sealed: false, senders: [], supervisors: [] },
        { id: -7, title: "Room", added: false, listened: true, privateOf: null, sealed: false, senders: [], supervisors: [] },
        { id: -9, title: "Theirs", added: true, listened: false, privateOf: OTHER, sealed: false, senders: [], supervisors: [] }
      ],
      more: false
    });
  }

  return answer({ code: "no-route", error: "no route" }, 404);
});

const handler = await routeOf<AgentList>(import("../../../apps/web/server/api/agents.get"));

describe("the agent list", () => {
  test("is the agency's supervisors, roles and repositories, each its own entry", async () => {
    agencyAnswers = true;

    const list = (await asked(handler, {})).answer as AgentList;

    expect(list.reachable).toBe(true);
    expect(list.agents.map((agent) => [agent.name, agent.kind])).toEqual([
      ["agent-a", "supervisor"],
      ["worker", "role"],
      ["role-x", "role"],
      ["repo-a", "repository"],
      ["repo-u", "repository"]
    ]);
    expect(list.agents[0]).toMatchObject({ label: "Agent A", defaultAnswerer: true, provider: "codex", model: "model-a", sessions: [{ chatId: 42, lastAt: 1_700_000_005 }, { chatId: -7, lastAt: null }] });
    expect(list.agents[1]).toMatchObject({ running: 1, model: "model-a", effort: "high", runs: [{ role: "worker", path: "/srv/repo-a", source: "job", since: 1_000, agent: "worker-01", roomId: -7 }] });
    expect(list.agents[1]?.runs).toHaveLength(1);
    // A project's seat, run and wait count on none of the role's figures.
    expect(list.agents[1]).toMatchObject({ maxConcurrent: 3, running: 1, waiting: 1 });
    expect(list.agents[2]).toMatchObject({ provider: null, waitingFor: "no quota", runs: [] });
    expect(list.agents[3]?.checkouts).toEqual([
      { name: "repo-a", path: "/srv/repo-a", node: null, jobId: 7, itemId: 42, role: "worker" },
      { name: "repo-a-1", path: "/srv/repo-a-1", node: null, jobId: null, itemId: null, role: null }
    ]);
    // A role is named by its name alone, never its label.
    expect(list.agents[1]?.label).toBe("worker");
    expect(list.agents[2]?.label).toBe("role-x");
    expect(list.roles).toEqual([
      { name: "worker", label: "worker", bundles: [{ name: "graph.read", label: wording("agents.label.bundle_graph_read") }] },
      { name: "role-x", label: "role-x", bundles: [] }
    ]);
    expect(list.jobLine).toBe("worker");
    expect(list.gateOrder).toBeNull();
    expect(list.defaultAnswerer).toBe("agent-a");
  });

  test("stands empty, and says so, while the agency does not answer", async () => {
    agencyAnswers = false;

    expect((await asked(handler, {})).answer).toEqual({ reachable: false, agents: [], roles: [], jobLine: null, gateOrder: null, defaultAnswerer: "agent-a" });
  });

  test("fails with the agency's refusal where it answers but fails the read, never standing empty", async () => {
    agencyAnswers = true;
    agencyRefuses = 500;

    const read = await asked(handler, {});

    agencyRefuses = null;

    expect(read.status).toBe(502);
    expect(read.answer).toBeNull();
  });
});
