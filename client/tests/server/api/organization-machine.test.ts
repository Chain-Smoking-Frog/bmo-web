import { afterAll, describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { standInAccountService } from "../../support/account-service";
import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn, standInSlot } from "../../support/units";

import { nodeRetry } from "../../../apps/web/server/utils/person-node";

import type { PersonMachine } from "../../../apps/web/server/utils/person-node";
import type { Rebound, UserNode } from "../../../packages/server-client/src/index";

// A person's machine on the organisation screen (docs/accounts.md, 「Invitations and a person's machine」): which
// node an account stands on is agency's record alone, named by the node service's name of the machine the account is
// bound to. The administrator binds an account to another machine or to none, and agency's record follows, set once
// the node service lists the machine and taken away with the binding, its hub agent revoked; a node agency refuses
// leaves the account bound as it was. The bound machine's record is declared co-owned, the account designated onto
// further nodes and one marked its default, each in agency alone, in the name of the person asking. A set at a proof
// is the deployment's own.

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
    { id: 6, name: "member-e" }
  ],
  hub: ["desk-a", "desk-b", "desk-team", "desk-own", "u5"]
});

process.env.WEB_SERVER_ADDRESS = service.address;
process.env.WEB_SERVER_TOKEN = service.token;

// A machine the node service never lists is looked up again on a clock of the file's own, every interval passing at
// once, so no round outlives the file to hold off another file's round for the same account.
const NODE_RETRY = { ...nodeRetry };
let now = 0;

Object.assign(nodeRetry, { now: () => now, wait: async (ms: number) => void (now += ms) });

afterAll(() => {
  Object.assign(nodeRetry, NODE_RETRY);

  service.stop();
  delete process.env.WEB_SERVER_ADDRESS;
});

// The node service lists every machine the hub holds under a node name of its own, but the ones a test holds back.
const unlisted = new Set(["desk-b"]);
const nodeName = (agent: string): string => `node-${agent}`;

standInSlot("agency/machines", (call) => {
  if (call.method === "GET" && call.path.startsWith("/nodes")) {
    const items = [...service.hub].filter((agent) => !unlisted.has(agent)).map((agent) => ({ name: nodeName(agent), label: `Label ${agent}`, kind: "hub", agentName: agent, state: "connected" }));

    return answer({ items, more: false });
  }

  return answer({ code: "no-route", error: "no route" }, 404);
});

// Agency's records as the stand-in holds them, by account and node, each the body it was set with; account 5 owns
// its machine already.
const records = new Map<string, Record<string, unknown>>([["5:node-u5", { node: "node-u5", own: true, default: true }]]);

const agency = standIn("AGENCY", (call) => {
  const [route, query] = call.path.split("?");
  const account = route!.split("/").pop()!;
  const node = String(call.body?.node ?? new URLSearchParams(query ?? "").get("node") ?? "");

  if (call.method === "GET" && route === "/person-nodes") {
    return answer({ items: [...records.entries()].map(([key, body]) => ({ ownerAccount: key.split(":")[0], setAt: 1, ...body })), more: false });
  }
  // Agency judges the administrator as the person they are, who owns nothing on desk-own.
  if (call.method === "PUT" && node === nodeName("desk-own") && call.headers?.["owner-key"] !== undefined) return answer({ code: "forbidden", error: "not an owner" }, 403);
  if (call.method === "PUT") {
    const others = [...records.entries()].filter(([key]) => !key.startsWith(`${account}:`) && key.endsWith(`:${node}`));

    if (others.some(([, body]) => body.coOwned !== true) || (others.length > 0 && call.body?.coOwned !== true)) return answer({ code: "node-taken", error: "another account's node" }, 409);
    if (call.body?.default === true) for (const [key, body] of records) if (key.startsWith(`${account}:`)) records.set(key, { ...body, default: false });
    records.set(`${account}:${node}`, call.body ?? {});

    return answer({ ownerAccount: account, node, setAt: 1 });
  }
  if (call.method === "DELETE") return records.delete(`${account}:${node}`) ? new Response(null, { status: 204 }) : answer({ code: "not-found", error: "no record" }, 404);

  return answer({ code: "no-route", error: "no route" }, 404);
}, { headers: true });

const read = await routeOf<PersonMachine>(import("../../../apps/web/server/api/organization/users/[user]/node.get"));
const rebind = await routeOf<Rebound>(import("../../../apps/web/server/api/organization/users/[user]/node.put"));
const unbind = await routeOf<void>(import("../../../apps/web/server/api/organization/users/[user]/node.delete"));
const prove = await routeOf<UserNode>(import("../../../apps/web/server/api/organization/users/[user]/node/proof.post"));

const coOwn = await routeOf<PersonMachine>(import("../../../apps/web/server/api/organization/users/[user]/node/co-owned.put"));
const designate = await routeOf<PersonMachine>(import("../../../apps/web/server/api/organization/users/[user]/nodes/[node].put"));
const undesignate = await routeOf<void>(import("../../../apps/web/server/api/organization/users/[user]/nodes/[node].delete"));
const markDefault = await routeOf<PersonMachine>(import("../../../apps/web/server/api/organization/users/[user]/nodes/[node]/default.put"));
const coOwnMine = await routeOf<PersonMachine>(import("../../../apps/web/server/api/me/machine/co-owned.put"));

const setCalls = () => agency.asked.filter((call) => call.method === "PUT").map((call) => [call.path, call.body]);
// Whose name each set was made in: the person's key, or none for the deployment's own.
const setOwners = () => agency.asked.filter((call) => call.method === "PUT").map((call) => call.headers?.["owner-key"] ?? null);

describe("a person's machine", () => {
  test("bound to a fresh machine is set in agency by its node's name only once it attaches", async () => {
    agency.asked.length = 0;

    expect((await asked(rebind, { params: { user: "2" }, body: {} })).answer).toMatchObject({ agent: "u2-fresh", attached: false });
    expect((await asked(prove, { params: { user: "2" } })).answer).toMatchObject({ agent: "u2-fresh", attached: false });
    expect(setCalls()).toEqual([]);

    service.hub.add("u2-fresh");

    expect((await asked(prove, { params: { user: "2" } })).answer).toMatchObject({ agent: "u2-fresh", attached: true });
    expect(setCalls()).toEqual([["/person-nodes/2", { node: "node-u2-fresh", own: true, default: true }]]);
    expect(setOwners()).toEqual([null]);
  });

  test("bound to a machine the node service lists already is set in agency at once, in the administrator's name", async () => {
    agency.asked.length = 0;

    expect((await asked(rebind, { params: { user: "3" }, body: { agent: "desk-a" } })).answer).toMatchObject({ agent: "desk-a", attached: true });
    expect(setCalls()).toEqual([["/person-nodes/3", { node: "node-desk-a", own: true, default: true }]]);
    expect(setOwners()).toEqual(["1"]);
  });

  test("a second account bound to a machine another owns alone is refused by agency and left as it was", async () => {
    const refused = await asked(rebind, { params: { user: "4" }, body: { agent: "desk-a" } });

    expect(refused.message).toBe(wording("organization.error.agency_node_taken"));
    expect(service.users.find((user) => user.id === 4)?.node).toBeUndefined();
  });

  test("bound as co-owned, or onto a node another account co-owns, the record is set co-owned", async () => {
    service.hub.add("desk-team-a");
    agency.asked.length = 0;

    expect((await asked(rebind, { params: { user: "2" }, body: { agent: "desk-team-a", coOwned: true } })).status).toBe(200);
    expect((await asked(rebind, { params: { user: "6" }, body: { agent: "desk-team-a" } })).status).toBe(200);
    expect(setCalls()).toEqual([
      ["/person-nodes/2", { node: "node-desk-team-a", coOwned: true, default: true }],
      ["/person-nodes/6", { node: "node-desk-team-a", coOwned: true, default: true }]
    ]);
    // The machine account 2 was bound to before leaves agency's records with the binding.
    expect(records.has("2:node-u2-fresh")).toBe(false);
  });

  test("a machine the node service does not list yet is bound and set nowhere", async () => {
    agency.asked.length = 0;

    expect((await asked(rebind, { params: { user: "4" }, body: { agent: "desk-b" } })).answer).toMatchObject({ agent: "desk-b", attached: true });
    expect(setCalls()).toEqual([]);
    expect((await asked(read, { params: { user: "4" } })).answer).toMatchObject({ agent: "desk-b", node: null, nodeSettled: false, designations: [] });
  });

  test("taken away, agency's record goes with it and the machine's hub agent is revoked", async () => {
    agency.asked.length = 0;
    service.revoked.length = 0;

    expect((await asked(unbind, { params: { user: "3" } })).status).toBe(200);
    expect(agency.asked.filter((call) => call.method === "DELETE").map((call) => call.path)).toEqual(["/person-nodes/3?node=node-desk-a"]);
    expect(service.users.find((user) => user.id === 3)?.node).toBeUndefined();
    expect(service.revoked).toEqual(["desk-a"]);
  });

  test("the bound machine's record is declared co-owned in agency alone; one with no record yet is refused", async () => {
    agency.asked.length = 0;

    expect((await asked(coOwn, { params: { user: "5" }, body: { coOwned: true } })).answer).toMatchObject({ agent: "u5", node: "node-u5", coOwned: true, default: true, nodeSettled: true });
    expect(setCalls()).toEqual([["/person-nodes/5", { node: "node-u5", coOwned: true, default: true }]]);
    expect(setOwners()).toEqual(["1"]);
    expect((await asked(coOwn, { params: { user: "4" }, body: { coOwned: true } })).message).toBe(wording("organization.error.machine_not_settled"));
  });

  test("designated onto a further node, the account stands there co-owned, read by its label, and taken off there alone", async () => {
    agency.asked.length = 0;

    const designated = await asked(designate, { params: { user: "5", node: "node-desk-team" } });

    expect(designated.answer).toMatchObject({ node: "node-u5", designations: [{ node: "node-desk-team", label: "Label desk-team", attached: true, coOwned: true, own: false }] });
    expect(setCalls()).toEqual([["/person-nodes/5", { node: "node-desk-team", coOwned: true }]]);
    expect((await asked(designate, { params: { user: "5", node: "node-u5" } })).message).toBe(wording("organization.error.designation_bound"));

    expect((await asked(undesignate, { params: { user: "5", node: "node-u5" } })).message).toBe(wording("organization.error.designation_is_binding"));
    expect((await asked(undesignate, { params: { user: "5", node: "node-gone" } })).message).toBe(wording("organization.error.node_record_none"));
    expect((await asked(undesignate, { params: { user: "5", node: "node-desk-team" } })).status).toBe(200);
    expect(agency.asked.filter((call) => call.method === "DELETE").map((call) => [call.path, call.headers?.["owner-key"]])).toEqual([["/person-nodes/5?node=node-desk-team", "1"]]);
    expect(records.has("5:node-desk-team")).toBe(false);
  });

  test("one node marked the default is set in agency with its marks, and agency's refusal says who may", async () => {
    expect((await asked(designate, { params: { user: "5", node: "node-desk-team" } })).status).toBe(200);
    agency.asked.length = 0;

    const marked = await asked(markDefault, { params: { user: "5", node: "node-desk-team" } });

    expect(marked.answer).toMatchObject({ node: "node-u5", default: false, designations: [{ node: "node-desk-team", default: true }] });
    expect(setCalls()).toEqual([["/person-nodes/5", { node: "node-desk-team", coOwned: true, default: true }]]);
    expect((await asked(markDefault, { params: { user: "5", node: "node-gone" } })).message).toBe(wording("organization.error.node_record_none"));
    expect((await asked(designate, { params: { user: "5", node: "node-desk-own" } })).message).toBe(wording("organization.error.node_forbidden"));
  });

  test("the reader's own machine is declared co-owned from the settings in their name", async () => {
    const globals = globalThis as Record<string, unknown>;

    globals.signedInUser = async () => ({ id: 2, name: "member-a", administrator: false });
    globals.requireUserSession = async () => ({ sid: "session-c", user: { id: 2, name: "member-a" }, administrator: false });
    agency.asked.length = 0;

    // Account 6 co-owns the node, so taking co-owning back is refused in the pack's words.
    expect((await asked(coOwnMine, { body: { coOwned: false } })).message).toBe(wording("organization.error.co_owned_in_use"));
    expect(setCalls()).toEqual([["/person-nodes/2", { node: "node-desk-team-a", own: true, default: true }]]);
    expect(setOwners()).toEqual(["2"]);
  });
});
