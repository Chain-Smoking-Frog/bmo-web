import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn, standInSlot } from "../../support/units";

import type { UnitMachineRow } from "../../../apps/web/shared/person-machine";

// The machines of a unit's people beside its nodes (docs/web.md, 「System and organisation」, the organisation nodes):
// the people are the ones the account service lets the reader read in the unit's subtree, each person's machines are
// agency's records joined to the node list and the account's binding, and a row stays where the reader holds `admin`
// on its node, asked of the account service in one call. A reader the subtree is refused to is answered as if nothing
// stood there.

const ADMIN = 1;
const HEAD = 3;
const MEMBER = 4;
const UNIT = 20;
const NOT_ADMINISTERED = "agency/node:node-foreign";

const reads = (key: string | undefined): boolean => key === String(ADMIN) || key === String(HEAD);
const holds = (subject: string, relation: string, object: string): boolean =>
  relation === "admin" && (subject === `user:${ADMIN}` || (subject === `user:${HEAD}` && object.startsWith("agency/node:") && object !== NOT_ADMINISTERED));

const BINDINGS: Record<number, { agent: string; attached: boolean; kind?: string }> = {
  7: { agent: "u7", attached: true, kind: "desktop" },
  14: { agent: "u14", attached: true, kind: "installed" }
};

const accounts = standIn(
  "WEB_SERVER",
  (one) => {
    const path = one.path.split("?")[0] ?? "";
    const key = one.headers?.["owner-key"];
    const node = /^\/users\/(\d+)\/node$/.exec(path);

    if (path === "/relations/check") {
      const ask = one.body as { subject: string; relation: string; object: string };

      return answer({ allowed: holds(ask.subject, ask.relation, ask.object) });
    }
    if (path === "/relations/checks") {
      return answer({ allowed: (one.body as { checks: { subject: string; relation: string; object: string }[] }).checks.map((ask) => holds(ask.subject, ask.relation, ask.object)) });
    }
    if (node !== null) {
      const bound = BINDINGS[Number(node[1])];

      return answer(bound === undefined ? { active: true, attached: false, left: false } : { active: true, left: false, provenAt: 1, ...bound });
    }
    if (path === `/units/${UNIT}/subtree`) {
      if (!reads(key)) return answer({ code: "forbidden", error: "a unit's subtree is read by a head" }, 403);

      return answer({
        units: [{
          id: UNIT,
          name: "team-a",
          heads: [{ user: String(HEAD), name: "Head" }],
          members: [{ user: "7", name: "Member Seven", left: false }, { user: "14", name: "Member Fourteen", left: false }, { user: "9", name: "Member Nine", left: false }],
          concurrent: []
        }]
      });
    }
    if (/^\/units\/\d+\/subtree$/.test(path)) return answer({ code: "not-found", error: "no such unit" }, 404);

    return answer({ code: "failed", error: "Not served here." }, 500);
  },
  { headers: true }
);

standInSlot("agency/machines", (one) => {
  if (one.method === "GET" && one.path.startsWith("/nodes")) {
    const items = ["u7", "u14", "co", "foreign"].map((agent) => ({ name: `node-${agent}`, label: `Label ${agent}`, kind: "hub", agentName: agent, state: "connected" }));

    return answer({ items, more: false });
  }

  return answer({ code: "no-route", error: "no route" }, 404);
});

const records = [
  { ownerAccount: "7", node: "node-u7", own: true, default: true },
  { ownerAccount: "7", node: "node-co", coOwned: true },
  { ownerAccount: "14", node: "node-foreign", own: true, default: true }
];

standIn("AGENCY", (one) => {
  if (one.method === "GET" && one.path.split("?")[0] === "/person-nodes") return answer({ items: records.map((record) => ({ setAt: 1, ...record })), more: false });

  return answer({ code: "no-route", error: "no route" }, 404);
});

const globals: Record<string, unknown> = globalThis;
let session: Record<string, unknown> = {};
const signedIn = await import("../../../apps/web/server/utils/accounts");

globalsRestoredAfter(["requireUserSession", "getUserSession", "signedInUser"]);
globals.requireUserSession = async () => session;
globals.getUserSession = async () => session;
globals.signedInUser = signedIn.signedInUser;

const as = (user: number) => ({ user: { name: `account-${user}`, id: user }, sid: `bmo.sid=${user}`, administrator: user === ADMIN });
const machines = await routeOf<UnitMachineRow[]>(import("../../../apps/web/server/api/organization/units/[unit]/machines.get"));
const of = (unit: string) => ({ params: { unit } });
const NOT_FOUND = { status: 404, message: wording("people.error.not_found") };
const checkCalls = () => accounts.asked.filter((call) => call.path === "/relations/checks");

describe("a unit's machines beside its nodes", () => {
  test("give a head the machines of its unit's people it holds admin on, each with its person, asked in one call", async () => {
    session = as(HEAD);
    accounts.asked.length = 0;

    const read = await asked(machines, of(String(UNIT)));

    expect(read.status).toBe(200);
    expect((read.answer ?? []).map((row) => [row.person, row.name, row.bound])).toEqual([
      [{ user: "14", name: "Member Fourteen" }, "node-u14", true],
      [{ user: "7", name: "Member Seven" }, "node-u7", true],
      [{ user: "7", name: "Member Seven" }, "node-co", false]
    ]);
    expect(checkCalls()).toHaveLength(1);
    expect((checkCalls()[0]?.body as { checks: unknown[] }).checks).toHaveLength(4);
  });

  test("leave out a machine the account service does not give the reader admin on", async () => {
    session = as(HEAD);

    expect(((await asked(machines, of(String(UNIT)))).answer ?? []).map((row) => row.name)).not.toContain("node-foreign");

    session = as(ADMIN);

    expect(((await asked(machines, of(String(UNIT)))).answer ?? []).map((row) => [row.person.user, row.name])).toEqual([
      ["14", "node-u14"],
      ["14", "node-foreign"],
      ["7", "node-u7"],
      ["7", "node-co"]
    ]);
  });

  test("answer a reader the account service refuses the subtree to, or a unit it does not know, as if nothing stood there", async () => {
    session = as(MEMBER);
    expect(await asked(machines, of(String(UNIT)))).toMatchObject(NOT_FOUND);

    session = as(HEAD);
    expect(await asked(machines, of("99"))).toMatchObject(NOT_FOUND);
  });

  test("refuse a unit that is no number", async () => {
    session = as(HEAD);

    expect(await asked(machines, of("x"))).toMatchObject({ status: 400 });
  });
});
