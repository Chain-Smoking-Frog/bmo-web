import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

// The nodes an organisation unit holds on the chart (docs/web.md, 「System and organisation」, its chart; agency's
// `docs/api.md`, 「unit-nodes」): the unit's own read out of agency's list of every unit's, a node given and taken in
// the name of the person signed in, and agency's refusals said in the pack's words naming who may; a member reaches a
// unit the account service lets them read alone, never another company's, and a login with no user reaches none.

globalsRestoredAfter(["requireUserSession", "signedInUser"]);
(globalThis as Record<string, unknown>).requireUserSession = async () => ({ sid: "session-a", user: { id: 7, name: "head-a" }, administrator: false });

const agency = standIn(
  "AGENCY",
  (call) => {
    if (call.method === "GET") {
      return answer({
        items: [
          { unit: 3, node: "pc-team-b", setAt: 2 },
          { unit: 4, node: "pc-other", setAt: 1 },
          { unit: 3, node: "pc-team-a", setAt: 1 },
          { unit: 3, setAt: 1 }
        ],
        more: false
      });
    }
    if (call.method === "PUT" && call.body?.node === "pc-own") return answer({ code: "node-taken", error: "an account's own machine" }, 409);
    if (call.method === "PUT") return answer({ unit: 3, node: call.body?.node, setAt: 3 });
    if (call.path === "/unit-nodes/3?node=pc-held") return answer({ code: "forbidden", error: "heads no holding unit" }, 403);

    return new Response(null, { status: 204 });
  },
  { headers: true }
);

// The account service lets the member read unit 3, under their head, and not unit 9, of another company.
standIn("WEB_SERVER", (call) => (call.path === "/units/3/subtree" ? answer({ units: [] }) : answer({ code: "not-found", error: "no such unit" }, 404)));
process.env.WEB_SERVER_TOKEN = "the token";

const list = await routeOf<{ node: string; setAt: number | null }[]>(import("../../../apps/web/server/api/organization/units/[unit]/nodes.get"));
const give = await routeOf<void>(import("../../../apps/web/server/api/organization/units/[unit]/nodes/[node].put"));
const take = await routeOf<void>(import("../../../apps/web/server/api/organization/units/[unit]/nodes/[node].delete"));

describe("an organisation unit's nodes", () => {
  test("are the unit's own rows of agency's list, by name, a row naming no node left out", async () => {
    expect((await asked(list, { params: { unit: "3" } })).answer).toEqual([
      { node: "pc-team-a", setAt: 1 },
      { node: "pc-team-b", setAt: 2 }
    ]);
  });

  test("are given and taken in the name of the person signed in", async () => {
    agency.asked.length = 0;

    expect((await asked(give, { params: { unit: "3", node: "pc-new" } })).status).toBe(200);
    expect((await asked(take, { params: { unit: "3", node: "pc-new" } })).status).toBe(200);
    expect(agency.asked.map((call) => [call.method, call.path, call.body, call.headers?.["owner-key"]])).toEqual([
      ["PUT", "/unit-nodes/3", { node: "pc-new" }, "7"],
      ["DELETE", "/unit-nodes/3?node=pc-new", null, "7"]
    ]);
  });

  test("refused by agency, say why in the pack's words", async () => {
    const taken = await asked(give, { params: { unit: "3", node: "pc-own" } });
    const refused = await asked(take, { params: { unit: "3", node: "pc-held" } });

    expect([taken.status, taken.message]).toEqual([409, wording("organization.error.unit_node_taken")]);
    expect([refused.status, refused.message]).toEqual([403, wording("organization.error.unit_node_forbidden")]);
  });

  test("reach a member only for a unit the account service lets them read, and no login without a user", async () => {
    const globals = globalThis as Record<string, unknown>;

    globals.signedInUser = async () => ({ id: 7, name: "head-a", administrator: false });
    expect((await asked(list, { params: { unit: "3" } })).answer).toHaveLength(2);
    expect((await asked(list, { params: { unit: "9" } })).status).toBe(404);

    agency.asked.length = 0;
    expect((await asked(give, { params: { unit: "9", node: "pc-new" } })).status).toBe(404);
    expect(agency.asked).toEqual([]);

    globals.signedInUser = async () => ({ id: null, name: "console", administrator: true });
    expect((await asked(list, { params: { unit: "3" } })).message).toBe(wording("organization.error.no_account"));
  });
});
