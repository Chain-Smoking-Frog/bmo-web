import { describe, expect, test } from "bun:test";

import { asked, routeOf } from "../../support/nitro";
import { globalsRestoredAfter } from "../../support/globals";
import { answer, standIn } from "../../support/units";

import type { RouteEvent } from "../../support/nitro";

// Whose agents a person reads (docs/web.md, 「Access」): an agent's log, its run figures, its job lines and its own settings
// quote what was said in its rooms, a person's private room among them, so a reader other than the administrator reads
// the agents their own account is filed as the owner of alone — their own BMO and a role agent standing as theirs —
// and every other agent answers them as if it did not stand, nothing of it asked. The administrator reads every agent
// that has an owner, and a supervisor the agency files under no account answers even them as absent, since it is
// nobody's (docs/accounts.md, 「Whose BMO a supervisor is」).
// Whose agent it is, and what a supervisor's page reads, is asked of the agency as the member signed in
// (docs/boundary.md, 「Calls the console makes」).

const MEMBER = 7;

// The member holds every part of agent management, as the account service answers the console's guard.
standIn("WEB_SERVER", (call) => {
  // Boss, user 1, is the platform administrator; the members are not.
  if (call.path === "/relations/check") return answer({ allowed: (call.body as { subject?: string } | null)?.subject === "user:1" });
  if (/^\/users\/[^/]+\/sections/.test(call.path)) {
    return answer({ sections: ["supervisors", "roles", "repositories", "models", "model-files"].map((section) => ({ section, read: true, write: true })) });
  }

  return answer({ code: "not-found", error: "no such route" }, 404);
});

const agency = standIn("AGENCY", (one) => {
  const path = one.path.split("?")[0] ?? "";

  if (path === "/supervisors") {
    // The member's own BMO as the agency files it, another account's, and one the agency files under no account —
    // which only looks like a person's BMO by its name.
    return answer({
      items: [
        { name: `u${MEMBER}`, ownerAccount: MEMBER },
        { name: "u5", ownerAccount: 5 },
        { name: `u0${MEMBER}`, ownerAccount: null }
      ],
      more: false
    });
  }
  if (path === "/roles") return answer({ roles: [{ name: "worker", agents: [{ name: `worker-u${MEMBER}`, ownerAccount: String(MEMBER) }, { name: "worker-u5", ownerAccount: "5" }, { name: "worker-a", ownerAccount: null, ownerUnit: 3 }, { name: "worker-n", ownerAccount: null, ownerUnit: null }] }], bundles: [], lines: [] });
  // A run named `run-of-u5` is the other account's BMO's.
  if (path === "/runs") return answer({ items: [{ id: 9 }], more: false });
  if (path === "/log-lines") return answer({ items: [{ id: 1, runId: 9, jobId: null, agentName: "u5", kind: "text", text: "a private word", at: 1 }], more: false });

  return answer({ items: [], more: false });
}, { headers: true });

const globals: Record<string, unknown> = globalThis;
let session: Record<string, unknown> = {};

globalsRestoredAfter(["requireUserSession"]);
globals.requireUserSession = async () => session;


// Every read keyed by an agent's name, each with the request that reads it.
const READS: { name: string; handler: (event: RouteEvent) => Promise<unknown>; params: (agent: string) => Record<string, string> }[] = [
  { name: "log", handler: await routeOf<unknown>(import("../../../apps/web/server/api/agents/[name]/log.get")), params: (agent) => ({ name: agent }) },
  { name: "run figures", handler: await routeOf<unknown>(import("../../../apps/web/server/api/agents/[name]/run-figures.get")), params: (agent) => ({ name: agent }) },
  { name: "job line", handler: await routeOf<unknown>(import("../../../apps/web/server/api/agents/[name]/job.get")), params: (agent) => ({ name: agent }) },
  { name: "job prompt", handler: await routeOf<unknown>(import("../../../apps/web/server/api/agents/[name]/job-prompt.get")), params: (agent) => ({ name: agent }) },
  { name: "supervisor", handler: await routeOf<unknown>(import("../../../apps/web/server/api/supervisors/[name].get")), params: (agent) => ({ name: agent }) },
  { name: "supervisor's road", handler: await routeOf<unknown>(import("../../../apps/web/server/api/supervisors/[name]/road.get")), params: (agent) => ({ name: agent }) },
  { name: "supervisor's rooms", handler: await routeOf<unknown>(import("../../../apps/web/server/api/supervisors/[name]/rooms.get")), params: (agent) => ({ name: agent }) },
  { name: "supervisor's settings", handler: await routeOf<unknown>(import("../../../apps/web/server/api/supervisors/[name]/settings.get")), params: (agent) => ({ name: agent }) }
];

// The calls a read made beyond asking whose agents are whose.
const reads = () => agency.asked.filter((one) => !["/supervisors", "/roles"].includes(one.path.split("?")[0] ?? ""));

const asMember = () => {
  session = { user: { name: "member", id: MEMBER }, sid: "bmo.sid=member", administrator: false };
};

describe("an agent's reads, for a member", () => {
  for (const read of READS) {
    test(`answer another account's BMO's ${read.name} as absent, asking nothing of it`, async () => {
      asMember();
      agency.asked.length = 0;

      for (const agent of ["u5", "worker-u5", `u0${MEMBER}`]) {
        expect((await asked(read.handler, { params: read.params(agent) })).status).toBe(404);
      }

      expect(reads()).toEqual([]);
    });
  }

  test("open their own BMO's log and their own role agent's", async () => {
    asMember();

    const log = READS[0]!.handler;

    for (const agent of [`u${MEMBER}`, `worker-u${MEMBER}`]) {
      agency.asked.length = 0;

      expect((await asked(log, { params: { name: agent } })).status).toBe(200);
      expect(reads().map((one) => one.path.split("?")[0])).toEqual([`/log/agents/${agent}/lines`]);
    }
  });

  test("read no run of another agent through their own agent's log", async () => {
    asMember();

    const log = READS[0]!.handler;

    expect((await asked(log, { params: { name: `u${MEMBER}` }, query: { run: "run-of-u5" } })).answer).toEqual({ lines: [], hasMore: false, unavailable: true });
  });
});

describe("an agent's page, asked of the agency", () => {
  test("asks whose agent it is and the supervisor's own reads as the member signed in", async () => {
    asMember();

    for (const read of READS) {
      agency.asked.length = 0;

      await asked(read.handler, { params: read.params(`u${MEMBER}`) });

      const managed = agency.asked.filter((one) => /^\/(supervisors|roles)(\/|\?|$)/.test(one.path));

      expect(managed.length).toBeGreaterThan(0);
      expect(managed.map((one) => ({ path: one.path, key: one.headers?.["owner-key"], role: one.headers?.["owner-role"] }))).toEqual(
        managed.map((one) => ({ path: one.path, key: String(MEMBER), role: "member" }))
      );
    }
  });
});

describe("an agent's reads, for the administrator", () => {
  test("open every agent the agency files under an account, and a run by its name", async () => {
    session = { user: { name: "boss", id: 1 }, sid: "bmo.sid=boss", administrator: true };
    agency.asked.length = 0;

    expect((await asked(READS[0]!.handler, { params: { name: "u5" } })).status).toBe(200);

    expect((await asked(READS[0]!.handler, { params: { name: "u5" }, query: { run: "run-of-u5" } })).answer).not.toMatchObject({ unavailable: true });
  });

  test("answer a supervisor filed under no account as absent, asking nothing of it", async () => {
    session = { user: { name: "boss", id: 1 }, sid: "bmo.sid=boss", administrator: true };
    agency.asked.length = 0;

    expect((await asked(READS[0]!.handler, { params: { name: `u0${MEMBER}` } })).status).toBe(404);
    expect(reads()).toEqual([]);
  });

  test("open a role agent filed under a unit, and answer one filed under no account and no unit as absent", async () => {
    session = { user: { name: "boss", id: 1 }, sid: "bmo.sid=boss", administrator: true };

    expect((await asked(READS[0]!.handler, { params: { name: "worker-a" } })).status).toBe(200);
    agency.asked.length = 0;
    expect((await asked(READS[0]!.handler, { params: { name: "worker-n" } })).status).toBe(404);
    expect(reads()).toEqual([]);
  });
});

describe("whose a supervisor is, read off the agency's filing", () => {
  test("is its account's, else nobody's, its name deciding nothing", async () => {
    const { supervisorOwner } = await import("../../../apps/web/server/utils/agent-ownership");

    expect(supervisorOwner({ name: "agent-a", ownerAccount: 9 })).toEqual({ of: "account", id: 9 });
    expect(supervisorOwner({ name: "agent-a", ownerAccount: "9" })).toEqual({ of: "account", id: 9 });

    for (const row of [{ name: "u7", ownerAccount: null }, { name: "u07" }]) {
      expect(supervisorOwner(row)).toBeNull();
    }
  });
});

describe("an account's own BMO's reads, for another account", () => {
  test("answer as absent", async () => {
    session = { user: { name: "member-8", id: 8 }, sid: "bmo.sid=member-8", administrator: false };
    agency.asked.length = 0;

    expect((await asked(READS[0]!.handler, { params: { name: `u${MEMBER}` } })).status).toBe(404);
    expect(reads()).toEqual([]);
  });
});
