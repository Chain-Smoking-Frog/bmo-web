import { afterAll, describe, expect, spyOn, test } from "bun:test";

import { standInAccountService } from "../../support/account-service";
import { globalsRestoredAfter } from "../../support/globals";
import { answer, standIn, standInSlot } from "../../support/units";

import { foldNodes } from "../../../apps/web/server/utils/node-folds";

// The fold of what the console kept of a person's nodes into agency's records (docs/accounts.md, 「Invitations and a
// person's machine」): a record filed under a sender's number is filed again under the account the sender is linked
// to, and each row the account service kept is set in agency by the node service's name where agency holds no record
// of that node for the account, never overturning one it holds; each row is marked with what its fold came to, so a
// second pass finds nothing to do.

// What Nitro would import into the module by itself: a refusal carries the unit's code as its data.
const globals = globalThis as Record<string, unknown>;

globalsRestoredAfter(["createError"]);
globals.createError = (options: { statusCode: number; message: string; data?: unknown }) => Object.assign(new Error(options.message), options);

const service = standInAccountService({
  users: [
    { id: 1, name: "member-a", senders: [700] },
    { id: 2, name: "member-b", senders: [800] },
    { id: 3, name: "member-c" },
    { id: 4, name: "member-d" }
  ],
  folds: [
    // Account 1's machine, kept as its bound default; agency comes to hold another own default for it first.
    { id: 1, user: "1", agent: "agent-a", bound: true, coOwned: false, default: true },
    // A machine the node service lists no longer.
    { id: 2, user: "3", agent: "agent-gone", bound: true, coOwned: false, default: true },
    // A node agency holds for the account already, with other marks.
    { id: 3, user: "2", agent: "agent-b", bound: true, coOwned: true, default: false },
    // A designation onto a node agency will not set.
    { id: 4, user: "4", agent: "agent-c", bound: false, coOwned: true, default: false }
  ]
});

process.env.WEB_SERVER_ADDRESS = service.address;
process.env.WEB_SERVER_TOKEN = service.token;

afterAll(() => {
  service.stop();
  delete process.env.WEB_SERVER_ADDRESS;
});

// The node service names each hub agent's machine by a node name of its own.
standInSlot("agency/machines", (call) => {
  const items = ["agent-a", "agent-b", "agent-c", "agent-d"].map((agent) => ({ name: `node-${agent.slice(-1)}`, label: agent, kind: "hub", agentName: agent, state: "connected" }));

  return call.method === "GET" && call.path.startsWith("/nodes") ? answer({ items, more: false }) : answer({ code: "no-route", error: "no route" }, 404);
});

interface Row {
  ownerAccount: string;
  node: string;
  coOwned: boolean;
  own: boolean;
  default: boolean;
}

// Agency's records, kept as it keeps them; it refuses any record of node-c.
const records: Row[] = [
  // Filed under sender 700, account 1's: its own default machine.
  { ownerAccount: "700", node: "node-d", coOwned: false, own: true, default: true },
  // Filed under sender 800, account 2's, which holds that node already.
  { ownerAccount: "800", node: "node-b", coOwned: false, own: false, default: false },
  { ownerAccount: "2", node: "node-b", coOwned: false, own: true, default: true }
];

const agency = standIn("AGENCY", (call) => {
  const url = new URL(call.path, "http://agency");
  const owner = url.pathname.slice("/person-nodes/".length);

  if (call.method === "GET" && url.pathname === "/person-nodes") return answer({ items: records, more: false });
  if (call.method === "PUT") {
    const body = call.body as { node: string; coOwned?: boolean; own?: boolean; default?: boolean };

    if (body.node === "node-c") return answer({ code: "node-taken", error: "taken" }, 409);
    records.push({ ownerAccount: owner, node: body.node, coOwned: body.coOwned === true, own: body.own === true, default: body.default === true });

    return answer({ ownerAccount: owner, node: body.node, setAt: 1 });
  }
  if (call.method === "DELETE") {
    const at = records.findIndex((one) => one.ownerAccount === owner && one.node === url.searchParams.get("node"));

    if (at < 0) return answer({ code: "not-found", error: "no record" }, 404);
    records.splice(at, 1);

    return new Response(null, { status: 204 });
  }

  return answer({ code: "no-route", error: "no route" }, 404);
});

const held = (owner: string) => records.filter((one) => one.ownerAccount === owner).map(({ ownerAccount: _, ...rest }) => rest);

describe("the fold of the console's kept nodes into agency", () => {
  test("files sender-numbered records under their accounts and sets each kept row agency does not hold", async () => {
    const quiet = [spyOn(console, "info"), spyOn(console, "warn")].map((spy) => spy.mockImplementation(() => {}));

    try {
      expect(await foldNodes()).toEqual({ refiled: 2, folded: 4 });
    } finally {
      quiet.forEach((spy) => spy.mockRestore());
    }

    // Nothing stays under a sender's number; account 1 takes its own default from it, and account 2 keeps its own.
    expect(records.filter((one) => one.ownerAccount === "700" || one.ownerAccount === "800")).toEqual([]);
    // Account 1's kept row is set beside it, neither its own nor its default, since agency marks those already.
    expect(held("1")).toEqual([
      { node: "node-d", coOwned: false, own: true, default: true },
      { node: "node-a", coOwned: false, own: false, default: false }
    ]);
    expect(held("2")).toEqual([{ node: "node-b", coOwned: false, own: true, default: true }]);
    expect(held("3")).toEqual([]);
    expect(held("4")).toEqual([]);
    expect(service.folds.map((one) => [one.id, one.outcome])).toEqual([
      [1, "set:node-a"],
      [2, "not-listed"],
      [3, "agency-holds"],
      [4, "refused:node-taken"]
    ]);
  });

  test("finds nothing to do on a second pass", async () => {
    agency.asked.length = 0;

    expect(await foldNodes()).toEqual({ refiled: 0, folded: 0 });
    expect(agency.asked.filter((call) => call.method !== "GET")).toEqual([]);
  });
});
