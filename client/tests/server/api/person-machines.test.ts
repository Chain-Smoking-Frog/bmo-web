import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn, standInSlot } from "../../support/units";

import type { PersonMachineRow } from "../../../apps/web/shared/person-machine";

// A person's machines on the people tab (docs/web.md, 「System and organisation」, the people tab): the roster decides
// whom a reader looks through, agency's records of the person are joined to the node list and the account's binding,
// the bound machine standing once even where the node service lists none, and each row stays where the reader holds
// `admin` on its node, asked of the account service in one call.

const ADMIN = 1;
const HEAD = 3;
const MEMBER = 4;

const COMPANY = { id: 10, name: "company-a" };
const rowOf = (user: number) => ({
  user: String(user), login: `person-${user}`, name: `Person ${user}`, company: COMPANY, unit: COMPANY, head: false, administrator: false, state: "active",
  jobTitle: "", machine: null, madeAt: 1, lastSignInAt: null
});

// Who looks through the people, and the nodes a head administers: the platform administrator holds `admin` on every
// node, the head on those of the people of its company but one.
const looksThrough = (key: string | undefined): boolean => key === String(ADMIN) || key === String(HEAD);
const NOT_ADMINISTERED = "agency/node:node-foreign";
const holds = (subject: string, relation: string, object: string): boolean =>
  relation === "admin" && (subject === `user:${ADMIN}` || (subject === `user:${HEAD}` && object.startsWith("agency/node:") && object !== NOT_ADMINISTERED));

// What each account is bound to; an account named in none is bound to nothing.
const BINDINGS: Record<number, { agent: string; attached: boolean; kind?: string }> = {
  7: { agent: "u7", attached: true, kind: "desktop" },
  8: { agent: "u8-new", attached: false },
  10: { agent: "u10", attached: true, kind: "installed" },
  11: { agent: "u11", attached: true, kind: "installed" },
  13: { agent: "u13-unlisted", attached: true, kind: "installed" },
  15: { agent: "u15", attached: true, kind: "desktop" }
};

const accounts = standIn(
  "WEB_SERVER",
  (one) => {
    const path = one.path.split("?")[0] ?? "";
    const key = one.headers?.["owner-key"];
    const user = Number(/^\/users\/(\d+)$/.exec(path)?.[1]);
    const node = /^\/users\/(\d+)\/node$/.exec(path);

    if (path === "/relations/check") {
      const ask = one.body as { subject: string; relation: string; object: string };

      return answer({ allowed: holds(ask.subject, ask.relation, ask.object) || (ask.subject === `user:${ADMIN}` && ask.object === "platform:root") });
    }
    if (path === "/relations/checks") {
      return answer({ allowed: (one.body as { checks: { subject: string; relation: string; object: string }[] }).checks.map((ask) => holds(ask.subject, ask.relation, ask.object)) });
    }
    if (node !== null) {
      const bound = BINDINGS[Number(node[1])];

      return answer(bound === undefined ? { active: true, attached: false, left: false } : { active: true, left: false, provenAt: 1, ...bound });
    }
    if (Number.isSafeInteger(user)) return answer({ user: String(user), name: `account-${user}`, administrator: user === ADMIN, senders: [] });
    if (path === "/people/companies") return answer({ companies: looksThrough(key) ? [COMPANY] : [] });
    if (!looksThrough(key)) return answer({ code: "forbidden", error: "looks through no company" }, 403);

    const person = Number(/^\/people\/(\d+)$/.exec(path)?.[1]);

    if (Number.isSafeInteger(person) && person < 50) {
      return answer({ ...rowOf(person), path: [COMPANY], headOf: [], actingFor: [], posts: [], history: [], left: null, machineStanding: null });
    }
    if (/^\/people\/\d+$/.test(path)) return answer({ code: "not-found", error: "no such person here" }, 404);

    return answer({ code: "failed", error: "Not served here." }, 500);
  },
  { headers: true }
);

// The node service lists each machine under a node name of its own, but the ones a person's binding names alone.
standInSlot("agency/machines", (one) => {
  if (one.method === "GET" && one.path.startsWith("/nodes")) {
    const items = ["u7", "u10", "u11", "u15", "co", "shared", "foreign"].map((agent) => ({ name: `node-${agent}`, label: `Label ${agent}`, kind: "hub", agentName: agent, state: agent === "co" ? "unreachable" : "connected" }));

    return answer({ items, more: false });
  }

  return answer({ code: "no-route", error: "no route" }, 404);
});

// Agency's records by account: 7 owns a machine and designated onto another; 10 and 11 co-own one; 13's binding is
// named by a record the node service lists nothing under; 14 owns a machine the head does not administer; 15 is bound to a listed machine agency holds no record of.
const records = [
  { ownerAccount: "7", node: "node-u7", own: true, default: true },
  { ownerAccount: "7", node: "node-co", coOwned: true },
  { ownerAccount: "10", node: "node-shared", coOwned: true, default: true },
  { ownerAccount: "11", node: "node-shared", coOwned: true, default: true },
  { ownerAccount: "13", node: "u13-unlisted", own: true, default: true },
  { ownerAccount: "13", node: "node-unlisted-extra", coOwned: true },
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
const machines = await routeOf<PersonMachineRow[]>(import("../../../apps/web/server/api/organization/people/[user]/machines.get"));
const of = (user: number) => ({ params: { user: String(user) } });
const NOT_FOUND = { status: 404, message: wording("people.error.not_found") };
const checkCalls = () => accounts.asked.filter((call) => call.path === "/relations/checks");

describe("a person's machines on the people tab", () => {
  test("give the platform administrator the bound machine first with its marks, then the person's other records", async () => {
    session = as(ADMIN);

    const read = await asked(machines, of(7));

    expect(read.status).toBe(200);
    expect(read.answer).toEqual([
      { name: "node-u7", label: "Label u7", attached: true, bound: true, kind: "desktop", pending: false, own: true, coOwned: false, default: true },
      { name: "node-co", label: "Label co", attached: false, bound: false, kind: null, pending: false, own: false, coOwned: true, default: false }
    ]);
  });

  test("give a head of the person's company the rows it administers, asked in one call", async () => {
    session = as(HEAD);
    accounts.asked.length = 0;

    const read = await asked(machines, of(7));

    expect((read.answer ?? []).map((row) => row.name)).toEqual(["node-u7", "node-co"]);
    expect(checkCalls()).toHaveLength(1);
    expect(checkCalls()[0]?.body).toEqual({
      checks: [
        { subject: `user:${HEAD}`, relation: "admin", object: "agency/node:node-u7" },
        { subject: `user:${HEAD}`, relation: "admin", object: "agency/node:node-co" }
      ]
    });
  });

  test("give a reader holding admin on none of the person's machines nothing, and the platform administrator all", async () => {
    session = as(HEAD);
    expect((await asked(machines, of(14))).answer).toEqual([]);

    session = as(ADMIN);
    expect((await asked(machines, of(14))).answer).toEqual([
      { name: "node-foreign", label: "Label foreign", attached: true, bound: false, kind: null, pending: false, own: true, coOwned: false, default: true }
    ]);
  });

  test("show a machine two accounts co-own to each of them, as co-owned", async () => {
    session = as(HEAD);

    expect((await asked(machines, of(10))).answer).toEqual([
      { name: "node-u10", label: "Label u10", attached: true, bound: true, kind: "installed", pending: true, own: false, coOwned: false, default: false },
      { name: "node-shared", label: "Label shared", attached: true, bound: false, kind: null, pending: false, own: false, coOwned: true, default: true }
    ]);
    expect((await asked(machines, of(11))).answer?.map((row) => [row.name, row.coOwned])).toEqual([["node-u11", false], ["node-shared", true]]);
  });

  test("stand the bound machine once where the node service lists none and agency's record names it", async () => {
    session = as(ADMIN);

    const read = await asked(machines, of(13));

    expect((read.answer ?? []).map((row) => [row.name, row.bound, row.pending, row.label, row.attached])).toEqual([
      ["u13-unlisted", true, false, null, true],
      ["node-unlisted-extra", false, false, null, false]
    ]);
  });

  test("stand a connection agency holds no record of as one waiting row, by its hub name where unlisted and its node where listed", async () => {
    session = as(ADMIN);

    expect((await asked(machines, of(8))).answer).toEqual([
      { name: "u8-new", label: null, attached: false, bound: true, kind: null, pending: true, own: false, coOwned: false, default: false }
    ]);
    expect((await asked(machines, of(15))).answer).toEqual([
      { name: "node-u15", label: "Label u15", attached: true, bound: true, kind: "desktop", pending: true, own: false, coOwned: false, default: false }
    ]);
  });

  test("answer a person with no machine an empty list, asking nothing of the relations", async () => {
    session = as(ADMIN);
    accounts.asked.length = 0;

    expect(await asked(machines, of(9))).toMatchObject({ status: 200, answer: [] });
    expect(checkCalls()).toHaveLength(0);
  });

  test("answer a reader who does not look through the person as if nothing stood there", async () => {
    session = as(MEMBER);

    expect(await asked(machines, of(7))).toMatchObject(NOT_FOUND);

    session = as(HEAD);

    expect(await asked(machines, of(99))).toMatchObject(NOT_FOUND);
    expect(await asked(machines, { params: { user: "x" } })).toMatchObject(NOT_FOUND);
  });
});
