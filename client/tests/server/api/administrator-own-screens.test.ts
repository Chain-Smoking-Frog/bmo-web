import { describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";
import { scratchWebDatabase } from "../../support/web-database";

import type { OwnAgentsView } from "../../../apps/web/shared/own-agents";
import type { OwnBmoView } from "../../../apps/web/shared/bmo-profile";
import type { SupervisorView } from "../../../apps/web/shared/axes";

// The administrator's own-node screens hold what his account owns and nothing of another person's (docs/web.md,
// 「Access」, and 「Settings」, the own-agents and own-BMO sections): the supervisors list the own-agents table reads, the
// own-agents read and the own-BMO standing each ask for the signed-in account alone, however many other people's
// BMOs and agents the agency holds.

await scratchWebDatabase();

const ADMIN = 1;
const OTHER = 5;

const globals: Record<string, unknown> = globalThis;

globalsRestoredAfter(["signedInUser", "requireUserSession"]);
globals.signedInUser = async () => ({ id: ADMIN, name: "boss", administrator: true });
globals.requireUserSession = async () => ({ sid: "session-a", user: { id: ADMIN, name: "boss" }, administrator: true });

const ROAD = { provider: "codex", model: "model-a", effort: "high", thinking: null, answerTokens: null };
const SUPERVISOR = (name: string, ownerAccount: number | null) => ({
  name, label: name, ownerAccount, aliases: null, icon: null, sessionScope: "agent", promptShape: "window", brainFolder: null, repository: null,
  warming: {}, foldRatio: 0.8, gates: null, voice: null, sampling: null, ...ROAD, roads: [], roadInUse: 0
});

// Whether the administrator's account owns a supervisor beside the others the agency holds.
let adminOwns = true;

const agency = standIn("AGENCY", (call) => {
  if (call.method === "GET" && call.path === "/supervisors") {
    return answer({
      items: [SUPERVISOR(`u${OTHER}`, OTHER), SUPERVISOR("stray", null), ...(adminOwns ? [SUPERVISOR(`u${ADMIN}`, ADMIN)] : []), SUPERVISOR("agent-b", OTHER)],
      more: false
    });
  }

  if (call.method === "GET" && call.path === `/own-agents/${ADMIN}`) {
    return answer({
      add: { allowed: true },
      road: { allowed: true },
      roles: [{ role: "worker", label: "Worker", line: "worker", off: false, most: 2, agents: [{ name: "worker-admin", agent: { label: "Mine", enabled: true, carries: true, ...ROAD } }] }],
      providers: []
    });
  }

  return answer({ code: "no-route", error: "no route" }, 404);
});

standIn("RECEIVER", (call) => (call.path === "/default-answerer" ? answer({ supervisor: "" }) : answer({ code: "no-route", error: "no route" }, 404)));

const service = standIn("WEB_SERVER", (call) => {
  if (call.method === "POST" && call.path === "/relations/check") return answer({ allowed: true });
  if (call.path === `/users/${ADMIN}/sections`) return answer({ sections: ["supervisors", "roles", "repositories"].map((section) => ({ section, read: true, write: true })) });

  if (call.method === "GET" && call.path === `/users/${ADMIN}/agent`) {
    return answer({ personalize: true, name: { from: "deployment" }, callNames: { from: "deployment", callNames: [] }, persona: { from: "deployment" }, picture: { from: "deployment" }, own: { name: null, callNames: [], picture: false } });
  }

  return answer({ code: "not-found", error: "no route" }, 404);
}, { headers: true });

process.env.WEB_SERVER_TOKEN = "token";

const supervisors = await routeOf<SupervisorView[]>(import("../../../apps/web/server/api/supervisors.get"));
const ownAgents = await routeOf<OwnAgentsView>(import("../../../apps/web/server/api/account/own-agents.get"));
const ownBmo = await routeOf<OwnBmoView>(import("../../../apps/web/server/api/account/agent.get"));

describe("the administrator's own-agents screen", () => {
  test("lists the supervisors his account owns, and none another person's or filed under no account", async () => {
    adminOwns = true;

    const read = await asked(supervisors, {});

    expect(read.status).toBe(200);
    expect((read.answer ?? []).map((one) => one.name)).toEqual([`u${ADMIN}`]);
  });

  test("lists no supervisor where his account owns none, though other people's BMOs stand in the agency", async () => {
    adminOwns = false;

    expect((await asked(supervisors, {})).answer).toEqual([]);
  });

  test("reads the agents of his own account alone", async () => {
    agency.asked.length = 0;

    const read = await asked(ownAgents, {});
    const reads = agency.asked.filter((one) => one.path.startsWith("/own-agents"));

    expect(read.status).toBe(200);
    expect(read.answer?.roles.flatMap((role) => role.agents.map((agent) => agent.name))).toEqual(["worker-admin"]);
    expect(reads.map((one) => one.path)).toEqual([`/own-agents/${ADMIN}`]);
  });
});

describe("the administrator's own-BMO section", () => {
  test("asks the account service for his own profile alone and holds no BMO where his account owns none", async () => {
    adminOwns = false;
    service.asked.length = 0;

    const read = await asked(ownBmo, {});

    expect(read.status).toBe(200);
    expect(read.answer).toMatchObject({ personalize: true, hasBmo: false });
    expect(service.asked.map((one) => one.path)).toEqual([`/users/${ADMIN}/agent`]);
    expect(service.asked[0]?.headers?.["owner-key"]).toBe(String(ADMIN));
  });

  test("holds a BMO where his account owns one, whoever else's the agency holds", async () => {
    adminOwns = true;

    expect((await asked(ownBmo, {})).answer).toMatchObject({ hasBmo: true });
  });
});
