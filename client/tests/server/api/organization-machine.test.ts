import { afterAll, describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { standInAccountService } from "../../support/account-service";
import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { Rebound, UserNode } from "../../../packages/server-client/src/index";

// A person's machine on the organisation screen (docs/accounts.md, 「Invitations and a person's machine」): the
// administrator binds an account to another machine or to none, and agency's record of the account's node follows,
// set once the new machine is proven and taken away with the binding, the machine's name revoked at the hub; a node
// agency refuses is said in the pack's words and leaves the account bound as it was; the machine already bound is
// declared co-owned where it stands; the account is designated onto further machines beside it, each set in agency
// as a co-owned record and taken off it alone; and one of its machines is marked its default node. A set the
// administrator asks for is made in their name, and a set at a proof as the deployment's own.

// The administrator signed in on a session the account service names, so a set made in their name carries their key.
globalsRestoredAfter(["requireUserSession", "signedInUser"]);
(globalThis as Record<string, unknown>).requireUserSession = async () => ({ sid: "session-a", user: { id: 1, name: "boss" }, administrator: true });

const service = standInAccountService({
  users: [
    { id: 1, name: "boss", administrator: true },
    { id: 2, name: "member-a", node: { agent: "u2", attached: true, provenAt: 1 } },
    { id: 3, name: "member-b", node: { agent: "u3", attached: true, provenAt: 1 } },
    { id: 4, name: "member-c" },
    { id: 5, name: "member-d", node: { agent: "u5", attached: true, provenAt: 1 } },
    { id: 6, name: "member-e" },
    { id: 7, name: "member-f", node: { agent: "desk-e", attached: true, provenAt: 1 } }
  ],
  hub: ["desk-a", "desk-b", "desk-c", "u5"]
});

process.env.WEB_SERVER_ADDRESS = service.address;
process.env.WEB_SERVER_TOKEN = service.token;

afterAll(() => {
  service.stop();
  delete process.env.WEB_SERVER_ADDRESS;
});

// Agency's records as the stand-in holds them, by account and node, each the body it was set with.
const records = new Map<string, Record<string, unknown>>();

const agency = standIn("AGENCY", (call) => {
  const [route, query] = call.path.split("?");
  const account = route!.split("/").pop()!;
  const node = String(call.body?.node ?? new URLSearchParams(query ?? "").get("node") ?? "");

  if (call.method === "GET" && route === "/person-nodes") {
    return answer({ items: [...records.entries()].map(([key, body]) => ({ ownerAccount: key.split(":")[0], setAt: 1, ...body })), more: false });
  }
  // Agency judges the administrator as the person they are, who owns nothing on desk-own.
  if (call.method === "PUT" && node === "desk-own" && call.headers?.["owner-key"] !== undefined) return answer({ code: "forbidden", error: "not an owner" }, 403);
  if (call.method === "PUT" && node === "desk-b") return answer({ code: "not-a-hub-node", error: "no hub node is named desk-b" }, 422);
  // Agency holds another account's record on desk-c, and on desk-e beside account 7's, neither shared.
  if (call.method === "PUT" && (node === "desk-c" || node === "desk-e")) return answer({ code: "node-taken", error: "another account's node" }, 409);
  if (call.method === "DELETE" && call.path === "/person-nodes/7?node=desk-e") return answer({ code: "upstream-failed", error: "the node service did not answer" }, 502);
  if (call.method === "PUT") {
    if (call.body?.default === true) for (const [key, body] of records) if (key.startsWith(`${account}:`)) records.set(key, { ...body, default: false });
    records.set(`${account}:${node}`, call.body ?? {});

    return answer({ ownerAccount: account, node, setAt: 1 });
  }
  if (call.method === "DELETE") return records.delete(`${account}:${node}`) ? new Response(null, { status: 204 }) : answer({ code: "not-found", error: "no record" }, 404);

  return answer({ code: "no-route", error: "no route" }, 404);
}, { headers: true });

const rebind = await routeOf<Rebound>("../../apps/web/server/api/organization/users/[user]/node.put");
const unbind = await routeOf<void>("../../apps/web/server/api/organization/users/[user]/node.delete");
const prove = await routeOf<UserNode>("../../apps/web/server/api/organization/users/[user]/node/proof.post");

const coOwn = await routeOf<UserNode>("../../apps/web/server/api/organization/users/[user]/node/co-owned.put");
const designate = await routeOf<UserNode>("../../apps/web/server/api/organization/users/[user]/nodes/[agent].put");
const undesignate = await routeOf<void>("../../apps/web/server/api/organization/users/[user]/nodes/[agent].delete");
const markDefault = await routeOf<UserNode>("../../apps/web/server/api/organization/users/[user]/nodes/[agent]/default.put");
const coOwnMine = await routeOf<UserNode>("../../apps/web/server/api/me/machine/co-owned.put");

const setCalls = () => agency.asked.filter((call) => call.method === "PUT").map((call) => [call.path, call.body]);
// Whose name each set was made in: the person's key, or none for the deployment's own.
const setOwners = () => agency.asked.filter((call) => call.method === "PUT").map((call) => call.headers?.["owner-key"] ?? null);

describe("a person's machine", () => {
  test("bound to a fresh machine is set in agency only once it attaches", async () => {
    agency.asked.length = 0;

    const rebound = await asked(rebind, { params: { user: "2" }, body: {} });

    expect(rebound.answer).toMatchObject({ agent: "u2-fresh", attached: false, install: { linux: "install u2-fresh" } });
    expect((await asked(prove, { params: { user: "2" } })).answer).toMatchObject({ agent: "u2-fresh", attached: false });
    expect(setCalls()).toEqual([]);

    service.hub.add("u2-fresh");

    expect((await asked(prove, { params: { user: "2" } })).answer).toMatchObject({ agent: "u2-fresh", attached: true });
    expect(setCalls()).toEqual([["/person-nodes/2", { node: "u2-fresh", own: true, default: true }]]);
    expect(setOwners()).toEqual([null]);
  });

  test("bound to a machine the hub holds already is set in agency at once", async () => {
    agency.asked.length = 0;

    expect((await asked(rebind, { params: { user: "3" }, body: { agent: "desk-a" } })).answer).toMatchObject({ agent: "desk-a", attached: true });
    expect(setCalls()).toEqual([["/person-nodes/3", { node: "desk-a", own: true, default: true }]]);
    expect(setOwners()).toEqual(["1"]);
  });

  test("bound as a co-owned machine is set in agency as co-owned", async () => {
    agency.asked.length = 0;
    service.hub.add("desk-team-a");

    expect((await asked(rebind, { params: { user: "2" }, body: { agent: "desk-team-a", coOwned: true } })).answer).toMatchObject({ agent: "desk-team-a", coOwned: true, attached: true });
    expect(setCalls()).toEqual([["/person-nodes/2", { node: "desk-team-a", coOwned: true, default: true }]]);
  });

  test("a node agency refuses, and a machine another account holds, are said in the pack's words", async () => {
    const refused = await asked(rebind, { params: { user: "4" }, body: { agent: "desk-b" } });

    expect(refused.status).toBe(502);
    expect(refused.message).toBe(wording("organization.error.not_a_hub_node"));

    const taken = await asked(rebind, { params: { user: "4" }, body: { agent: "desk-a" } });

    expect(taken.status).toBe(409);
    expect(taken.message).toBe(wording("organization.error.node_taken"));
  });

  test("taken away is taken out of agency too, an account agency holds no record of passing, and the machine's name is revoked", async () => {
    // Bound to a machine that has not attached, the account has no record in agency yet.
    expect((await asked(rebind, { params: { user: "4" }, body: {} })).answer).toMatchObject({ attached: false });
    agency.asked.length = 0;
    service.revoked.length = 0;

    expect((await asked(unbind, { params: { user: "3" } })).status).toBe(200);
    expect((await asked(unbind, { params: { user: "4" } })).status).toBe(200);
    expect(agency.asked.filter((call) => call.method === "DELETE").map((call) => call.path)).toEqual(["/person-nodes/3?node=desk-a", "/person-nodes/4?node=u4-fresh"]);
    expect(service.users.find((user) => user.id === 3)?.node).toBeUndefined();
    expect(service.revoked).toEqual(["desk-a", "u4-fresh"]);
  });

  test("a machine agency refuses leaves the account bound as it was, or bound to none", async () => {
    for (const user of ["5", "6"]) {
      expect((await asked(rebind, { params: { user }, body: { agent: "desk-c" } })).message).toBe(wording("organization.error.agency_node_taken"));
    }

    expect(service.users.find((user) => user.id === 5)?.node).toMatchObject({ agent: "u5", coOwned: false });
    expect(service.users.find((user) => user.id === 5)?.defaultNode).toBeUndefined();
    expect(service.users.find((user) => user.id === 6)?.node).toBeUndefined();
  });

  test("the machine already bound, declared co-owned where it stands, takes a second account in both units", async () => {
    agency.asked.length = 0;

    expect((await asked(coOwn, { params: { user: "5" }, body: { coOwned: true } })).answer).toMatchObject({ agent: "u5", coOwned: true });
    expect((await asked(rebind, { params: { user: "6" }, body: { agent: "u5", coOwned: true } })).answer).toMatchObject({ agent: "u5", coOwned: true });
    expect(setCalls()).toEqual([
      ["/person-nodes/5", { node: "u5", coOwned: true }],
      ["/person-nodes/6", { node: "u5", coOwned: true, default: true }]
    ]);
    expect((await asked(coOwn, { params: { user: "5" }, body: { coOwned: false } })).message).toBe(wording("organization.error.co_owned_in_use"));
    // The record agency took before the account service refused stands again exactly as agency held it.
    expect(records.get("5:u5")).toEqual({ node: "u5", coOwned: true });
  });

  test("a declaration agency refuses never reaches the account service, and a removal it refuses leaves the binding as it was", async () => {
    expect((await asked(coOwn, { params: { user: "7" }, body: { coOwned: true } })).message).toBe(wording("organization.error.agency_node_taken"));
    expect((await asked(unbind, { params: { user: "7" } })).status).toBe(502);
    expect(service.users.find((user) => user.id === 7)?.node).toMatchObject({ agent: "desk-e" });
    expect(service.users.find((user) => user.id === 7)?.node?.coOwned ?? false).toBe(false);
  });

  test("designated onto a further machine, the account stands there in agency as co-owned, and taken off it there alone", async () => {
    agency.asked.length = 0;
    service.hub.add("desk-team");

    const designated = await asked(designate, { params: { user: "5", agent: "desk-team" } });

    expect(designated.answer).toMatchObject({ agent: "u5", designations: [{ agent: "desk-team", attached: true }] });
    expect(setCalls()).toEqual([["/person-nodes/5", { node: "desk-team", coOwned: true }]]);

    expect((await asked(undesignate, { params: { user: "5", agent: "desk-team" } })).status).toBe(200);
    expect(agency.asked.filter((call) => call.method === "DELETE").map((call) => call.path)).toEqual(["/person-nodes/5?node=desk-team"]);
    expect(service.users.find((user) => user.id === 5)?.designations).toEqual([]);
  });

  test("a designation agency refuses is taken back, and one the service refuses is said in the pack's words", async () => {
    service.hub.add("desk-c");

    expect((await asked(designate, { params: { user: "5", agent: "desk-c" } })).message).toBe(wording("organization.error.agency_node_taken"));
    expect(service.users.find((user) => user.id === 5)?.designations).toEqual([]);
    expect((await asked(designate, { params: { user: "5", agent: "desk-gone" } })).message).toBe(wording("organization.error.no_machine"));
    // The record agency set before the account service refused is taken away again, since none stood before.
    expect(records.has("5:desk-gone")).toBe(false);
    expect((await asked(designate, { params: { user: "5", agent: "u5" } })).message).toBe(wording("organization.error.designation_bound"));
  });

  test("one machine marked the default node is set in agency with its marks, and agency's refusal of the administrator says who may", async () => {
    service.hub.add("desk-team");
    service.hub.add("desk-own");
    expect((await asked(designate, { params: { user: "5", agent: "desk-team" } })).status).toBe(200);
    agency.asked.length = 0;

    const marked = await asked(markDefault, { params: { user: "5", agent: "desk-team" } });

    expect(marked.answer).toMatchObject({ agent: "u5", default: false, designations: [{ agent: "desk-team", default: true }] });
    expect(setCalls()).toEqual([["/person-nodes/5", { node: "desk-team", coOwned: true, default: true }]]);
    expect(setOwners()).toEqual(["1"]);

    // Agency refuses the administrator a machine it owns nothing on, saying who may, and the default stands as it was.
    expect((await asked(designate, { params: { user: "5", agent: "desk-own" } })).message).toBe(wording("organization.error.node_forbidden"));
    expect(service.users.find((user) => user.id === 5)?.designations).toEqual(["desk-team"]);
    expect(service.users.find((user) => user.id === 5)?.defaultNode).toBe("desk-team");
  });

  test("a member agency accepts designates and marks the default, the account service following as the deployment's own; one it refuses changes nothing", async () => {
    const globals = globalThis as Record<string, unknown>;

    globals.signedInUser = async () => ({ id: 3, name: "member-b", administrator: false });
    globals.requireUserSession = async () => ({ sid: "session-b", user: { id: 3, name: "member-b" }, administrator: false });
    service.hub.add("desk-team-b");
    agency.asked.length = 0;

    expect((await asked(designate, { params: { user: "4", agent: "desk-team-b" } })).answer).toMatchObject({ designations: [{ agent: "desk-team-b" }] });
    expect((await asked(markDefault, { params: { user: "4", agent: "desk-team-b" } })).answer).toMatchObject({ designations: [{ agent: "desk-team-b", default: true }] });
    expect(setOwners()).toEqual(["3", "3"]);

    expect((await asked(designate, { params: { user: "4", agent: "desk-own" } })).message).toBe(wording("organization.error.node_forbidden"));
    expect(service.users.find((user) => user.id === 4)?.designations).toEqual(["desk-team-b"]);

    // Taken away, agency's record goes first in the member's name, and then the designation.
    agency.asked.length = 0;
    expect((await asked(undesignate, { params: { user: "4", agent: "desk-team-b" } })).status).toBe(200);
    expect(agency.asked.filter((call) => call.method === "DELETE").map((call) => [call.path, call.headers?.["owner-key"]])).toEqual([["/person-nodes/4?node=desk-team-b", "3"]]);
    expect(service.users.find((user) => user.id === 4)?.designations).toEqual([]);
  });

  test("the reader's own machine is declared co-owned from the settings in their name", async () => {
    const globals = globalThis as Record<string, unknown>;

    globals.signedInUser = async () => ({ id: 2, name: "member-a", administrator: false });
    globals.requireUserSession = async () => ({ sid: "session-c", user: { id: 2, name: "member-a" }, administrator: false });
    agency.asked.length = 0;

    expect((await asked(coOwnMine, { body: { coOwned: false } })).answer).toMatchObject({ agent: "desk-team-a", coOwned: false });
    expect(setCalls()).toEqual([["/person-nodes/2", { node: "desk-team-a", own: true, default: true }]]);
    expect(setOwners()).toEqual(["2"]);
  });
});
