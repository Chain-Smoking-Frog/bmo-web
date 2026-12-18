import { afterAll, describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { asked, routeOf } from "../../support/nitro";
import { globalsRestoredAfter } from "../../support/globals";
import { standInAccountService } from "../../support/account-service";
import { standInHandler } from "../../support/route-handler";
import { answer, standIn } from "../../support/units";

import type { RouteEvent } from "../../support/nitro";

// The roads of a role agent changed one at a time (docs/web.md, 「System and organisation」, the agents tab; the agency's
// docs/api.md, 「roles」): a member who holds no part of agent management changes those of a role agent filed under their
// own account, the agency asked in their name, and every other agent's answers them as if it did not stand.

const MEMBER = 7;

const service = standInAccountService({ users: [{ id: 1, name: "boss", administrator: true }, { id: MEMBER, name: "member" }] });

process.env.WEB_SERVER_ADDRESS = service.address;
process.env.WEB_SERVER_TOKEN = service.token;

afterAll(() => {
  service.stop();
  delete process.env.WEB_SERVER_ADDRESS;
  delete process.env.WEB_SERVER_TOKEN;
});

const ROAD = { provider: "claude-code", model: "model-a" };

// The agency serves no read of one role agent, so whose a row is stands in its list alone.
const agency = standIn(
  "AGENCY",
  (one) => {
    if (one.method === "GET" && one.path === "/role-agents") return answer({ items: [{ name: "worker-u7", ownerAccount: String(MEMBER) }, { name: "worker-u5", ownerAccount: "5" }] });
    if (!one.path.startsWith("/role-agents/worker-u7/roads")) return answer({ code: "not-found", error: "no such route" }, 404);
    if (one.body?.advisor === "below") return answer({ code: "unprocessable-entity", error: "advisor: it ranks below the model." }, 422);
    if (one.body?.advisor === "held") return answer({ code: "declared-fixed", error: "The declaration holds it." }, 403);

    return answer({ name: "worker-u7", roads: [{ ...ROAD, advisor: one.body?.advisor ?? null, subagentModel: one.body?.subagentModel ?? null }] });
  },
  { headers: true }
);

const globals: Record<string, unknown> = globalThis;
const session = { user: { name: "member", id: MEMBER }, sid: "bmo.sid=member", administrator: false };

globalsRestoredAfter(["carriesSession", "getCookie", "getUserSession", "requireUserSession", "signedInUser", "useRuntimeConfig"]);
globals.getCookie = () => "sealed";
globals.useRuntimeConfig = () => ({ session: { name: "nuxt-session" }, app: { baseURL: "/" } });
globals.getUserSession = async () => session;
globals.requireUserSession = async () => session;
globals.carriesSession = (await import("../../../apps/web/server/utils/session-cookie")).carriesSession;
globals.signedInUser = (await import("../../../apps/web/server/utils/accounts")).signedInUser;

const scope = standInHandler((await import("../../../apps/web/server/middleware/route-scope")).default);

// Each change of a road, with the request that makes it and the call it becomes.
const CHANGES: { method: string; at: string; handler: (event: RouteEvent) => Promise<unknown>; body?: unknown }[] = [
  { method: "POST", at: "/roads", handler: await routeOf(import("../../../apps/web/server/api/role-agents/[name]/roads.post")), body: { provider: "claude-code", model: "model-a", advisor: "word-a" } },
  { method: "PATCH", at: "/roads/0", handler: await routeOf(import("../../../apps/web/server/api/role-agents/[name]/roads/[position].patch")), body: { advisor: "word-a" } },
  { method: "DELETE", at: "/roads/0", handler: await routeOf(import("../../../apps/web/server/api/role-agents/[name]/roads/[position].delete")) },
  { method: "POST", at: "/roads/0/move", handler: await routeOf(import("../../../apps/web/server/api/role-agents/[name]/roads/[position]/move.post")), body: { to: 1 } }
];

// What the route scope and then the route answer a request: the scope's refusal, or the route's own answer.
async function answered(change: (typeof CHANGES)[number], agent: string, body: unknown = change.body) {
  try {
    await scope({ path: `/api/role-agents/${agent}${change.at}`, method: change.method, context: {} });
  } catch (error) {
    return { status: (error as { statusCode?: number }).statusCode ?? 500, message: "", answer: null, data: null };
  }

  return await asked(change.handler, { params: { name: agent, position: "0" }, body });
}

const changes = () => agency.asked.filter((one) => one.path !== "/role-agents");

describe("a role agent's roads changed by a member who holds no part of agent management", () => {
  for (const change of CHANGES) {
    test(`go to the agency in their name where the agent is theirs: ${change.method} ${change.at}`, async () => {
      agency.asked.length = 0;

      expect(await answered(change, "worker-u7")).toMatchObject({ status: 200, answer: { roads: [ROAD] } });
      expect(changes()).toMatchObject([{ method: change.method, path: `/role-agents/worker-u7${change.at}`, headers: { "owner-key": String(MEMBER) } }]);
      if (change.body !== undefined) expect(changes()[0]!.body).toMatchObject(change.body as Record<string, unknown>);
    });

    test(`are refused as absent where the agent is another account's: ${change.method} ${change.at}`, async () => {
      agency.asked.length = 0;

      expect((await answered(change, "worker-u5")).status).toBe(404);
      expect(changes()).toEqual([]);
    });
  }

  test("carry the subagent model a road names to the agency and back, and one let go as none", async () => {
    for (const change of CHANGES.slice(0, 2)) {
      for (const subagentModel of ["word-a", ""]) {
        agency.asked.length = 0;

        const named = subagentModel === "" ? null : subagentModel;

        expect(await answered(change, "worker-u7", { ...ROAD, subagentModel })).toMatchObject({ status: 200, answer: { roads: [{ subagentModel: named }] } });
        expect(changes()[0]!.body).toMatchObject({ subagentModel: named });
      }
    }
  });

  test("say a refused advisor under the advisor and a fixed declaration in the pack's words", async () => {
    expect(await answered(CHANGES[1]!, "worker-u7", { advisor: "below" })).toMatchObject({ message: wording("agents.error.advisor_refused"), data: { field: "advisor" } });
    expect(await answered(CHANGES[1]!, "worker-u7", { advisor: "held" })).toMatchObject({ status: 403, message: wording("own_agents.error.fixed") });
  });
});
