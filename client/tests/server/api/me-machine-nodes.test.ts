import { afterAll, describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { standInAccountService } from "../../support/account-service";
import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn, standInSlot } from "../../support/units";

import type { MachineFacts } from "../../../apps/web/shared/hardware";
import type { PersonMachine } from "../../../apps/web/server/utils/person-node";

// The reader's nodes on the settings' machine list (docs/web.md, 「Settings」, the machine section): the PCs that are
// their own, personal to their account in the node service, are given another name and taken off the list with the
// machine told to leave; a shared node or another account's PC is neither renamed nor taken from its owner, and a
// designation onto one is only taken away. A default taken away passes to another record. What each node's last
// reading says of its PC is read apart from the list. The routes name no user, so they reach the reader's own alone.

const globals: Record<string, unknown> = globalThis;

globalsRestoredAfter(["signedInUser"]);

const service = standInAccountService({
  users: [
    { id: 1, name: "boss", administrator: true },
    { id: 2, name: "member-a", node: { agent: "u2-a", attached: true, kind: "desktop", provenAt: 1 } }
  ],
  hub: ["u2-a", "u2-b", "u2-c"]
});

process.env.WEB_SERVER_ADDRESS = service.address;
process.env.WEB_SERVER_TOKEN = service.token;

afterAll(() => {
  service.stop();
  delete process.env.WEB_SERVER_ADDRESS;
});

// The node service's nodes: three personal PCs of account 2 (its bound one and two added), a shared node and another
// account's PC.
const labels = new Map<string, string>([
  ["node-u2-a", "u2-a"],
  ["node-u2-b", "u2-b"],
  ["node-u2-c", "u2-c"],
  ["salaryman", "salaryman"],
  ["node-u9-x", "u9-x"]
]);
const nodes = (): Record<string, unknown>[] => [
  { name: "node-u2-a", kind: "hub", agentName: "u2-a", state: "connected", ownership: "personal", account: "2" },
  { name: "node-u2-b", kind: "hub", agentName: "u2-b", state: "connected", ownership: "personal", account: "2" },
  { name: "node-u2-c", kind: "hub", agentName: "u2-c", state: "connected", ownership: "personal", account: "2" },
  { name: "salaryman", kind: "ssh", state: "connected", ownership: "shared" },
  { name: "node-u9-x", kind: "hub", agentName: "u9-x", state: "connected", ownership: "personal", account: "9" }
].map((node) => ({ ...node, label: labels.get(node.name as string) }));

const readings = [
  { name: "node-u2-a", label: "u2-a", kind: "hub", tracking: true, hardware: { host: "desk-host", os: "Ubuntu 24.04", cpu: { model: "Chip 9", threadCount: 16 }, memory: { totalKb: 33554432 } } },
  { name: "node-u2-b", label: "u2-b", kind: "hub", tracking: true, hardware: null },
  { name: "salaryman", label: "salaryman", kind: "ssh", tracking: true, hardware: { host: "salary-host", os: null, cpu: { model: null, threadCount: 0 }, memory: { totalKb: null } } },
  { name: "node-u9-x", label: "u9-x", kind: "hub", tracking: true, hardware: { host: "other-host", os: "Windows 11", cpu: { model: "Chip 1", threadCount: 4 }, memory: { totalKb: 1048576 } } }
];

const patches: { node: string; label: string }[] = [];

standInSlot("agency/machines", (call) => {
  const named = /^\/nodes\/([^/?]+)$/.exec(call.path);

  if (call.method === "PATCH" && named !== null) {
    const label = (call.body as { label: string }).label;

    if (label === "Taken") return answer({ code: "label-taken", error: "label taken" }, 409);
    patches.push({ node: decodeURIComponent(named[1]!), label });
    labels.set(decodeURIComponent(named[1]!), label);

    return answer({ name: decodeURIComponent(named[1]!), label, kind: "hub" });
  }
  if (call.method === "GET" && call.path.startsWith("/nodes")) return answer({ items: nodes(), more: false });
  if (call.method === "GET" && call.path === "/machines") return answer({ items: readings.map((one) => ({ ...one, readAt: 1_000 })), more: false });

  return answer({ code: "no-route", error: "no route" }, 404);
});

// Agency's records of account 2 and of the other account.
const records = [
  { ownerAccount: "2", node: "node-u2-a", coOwned: false, own: true, default: true, setAt: 1 },
  { ownerAccount: "2", node: "node-u2-b", coOwned: false, own: false, default: false, setAt: 1 },
  { ownerAccount: "2", node: "node-u2-c", coOwned: true, own: false, default: false, setAt: 1 },
  { ownerAccount: "2", node: "salaryman", coOwned: true, own: false, default: false, setAt: 1 },
  { ownerAccount: "2", node: "node-u9-x", coOwned: true, own: false, default: false, setAt: 1 },
  { ownerAccount: "9", node: "node-u2-c", coOwned: true, own: false, default: true, setAt: 1 }
];

const agency = standIn("AGENCY", (call) => {
  const [route, query] = call.path.split("?");
  const account = route!.split("/").pop()!;
  const node = String(call.body?.node ?? new URLSearchParams(query ?? "").get("node") ?? "");

  if (call.method === "GET") return answer({ items: records, more: false });
  if (call.method === "PUT") {
    const held = records.findIndex((one) => one.ownerAccount === account && one.node === node);
    const set = { ownerAccount: account, node, coOwned: call.body?.coOwned === true, own: call.body?.own === true, default: call.body?.default === true, setAt: 1 };

    if (set.default) for (const one of records) if (one.ownerAccount === account) one.default = false;
    if (held < 0) records.push(set);
    else records[held] = set;

    return answer({ ownerAccount: account, node, setAt: 1 });
  }
  if (call.method === "DELETE") {
    const held = records.findIndex((one) => one.ownerAccount === account && one.node === node);

    if (held < 0) return answer({ code: "not-found", error: "no record" }, 404);
    records.splice(held, 1);

    return new Response(null, { status: 204 });
  }

  return answer({ code: "no-route", error: "no route" }, 404);
});

const renameRoute = await routeOf<PersonMachine>(import("../../../apps/web/server/api/me/machine/nodes/[node]/label.put"));
const disconnectRoute = await routeOf<PersonMachine>(import("../../../apps/web/server/api/me/machine/nodes/[node]/index.delete"));
const defaultRoute = await routeOf<PersonMachine>(import("../../../apps/web/server/api/me/machine/nodes/[node]/default.put"));
const factsRoute = await routeOf<Record<string, MachineFacts>>(import("../../../apps/web/server/api/me/machine/facts.get"));

function asReader(id: number): void {
  globals.signedInUser = async () => ({ id, name: `member-${id}`, administrator: false });
}

const rename = async (node: string, label: unknown) => await asked(renameRoute, { params: { node }, body: { label } });
const disconnect = async (node: string) => await asked(disconnectRoute, { params: { node } });

describe("the reader's own PCs renamed", () => {
  test("shows the bound PC and an added one by the name given, and marks each as the reader's own", async () => {
    asReader(2);

    const bound = await rename("node-u2-a", "  Desk PC  ");

    expect(bound.status).toBe(200);
    expect(bound.answer).toMatchObject({ node: "node-u2-a", label: "Desk PC", mine: true });
    expect(bound.answer!.designations.find((one) => one.node === "node-u2-b")).toMatchObject({ mine: true });

    const added = await rename("node-u2-b", "Laptop");

    expect(added.answer!.designations.find((one) => one.node === "node-u2-b")).toMatchObject({ label: "Laptop", mine: true });
    expect(patches).toEqual([
      { node: "node-u2-a", label: "Desk PC" },
      { node: "node-u2-b", label: "Laptop" }
    ]);
  });

  test("leaves a shared node and another account's PC as they are", async () => {
    patches.length = 0;

    const shared = await rename("salaryman", "Mine now");
    const other = await rename("node-u9-x", "Mine now");

    expect([shared.status, other.status]).toEqual([403, 403]);
    expect(shared.message).toBe(wording("machines.error.node_not_yours"));
    expect((await rename("node-none", "Name")).status).toBe(404);
    expect(patches).toEqual([]);
  });

  test("refuses a name that is no one line of 1 to 48 characters, and says a name another node holds is taken", async () => {
    const most = await rename("node-u2-b", "x".repeat(49));

    expect(most.status).toBe(400);
    expect(most.message).toBe(wording("machines.error.node_name", { most: "48" }));
    expect((await rename("node-u2-b", "two\nlines")).status).toBe(400);
    expect((await rename("node-u2-b", "   ")).status).toBe(400);
    expect((await rename("node-u2-b", "x".repeat(48))).status).toBe(200);
    // Counted in UTF-16 units, as the node service counts a label: 24 characters of two units fit, 25 do not.
    expect((await rename("node-u2-b", "😀".repeat(25))).status).toBe(400);
    expect((await rename("node-u2-b", "😀".repeat(24))).status).toBe(200);

    const taken = await rename("node-u2-b", "Taken");

    expect(taken.status).toBe(409);
    expect(taken.message).toBe(wording("machines.error.node_name_taken"));
  });
});

describe("the reader's nodes taken off their list", () => {
  test("takes a designation onto a shared node away, the node itself left alone", async () => {
    const result = await disconnect("salaryman");

    expect(result.status).toBe(200);
    expect(result.answer!.designations.map((one) => one.node)).not.toContain("salaryman");
    expect(service.revoked).toEqual([]);
  });

  test("takes another account's PC off the list without telling it to leave", async () => {
    expect((await disconnect("node-u9-x")).status).toBe(200);
    expect(service.revoked).toEqual([]);
    expect(records.some((one) => one.ownerAccount === "9" && one.node === "node-u2-c")).toBe(true);
  });

  test("tells a PC of the reader's own to leave, and not one another account stands on too", async () => {
    expect((await disconnect("node-u2-c")).status).toBe(200);
    expect(service.revoked).toEqual([]);

    const own = await disconnect("node-u2-b");

    expect(own.status).toBe(200);
    expect(own.answer!.designations).toEqual([]);
    expect(service.revoked).toEqual(["u2-b"]);
    expect(agency.asked.filter((call) => call.method === "DELETE").map((call) => call.path)).toContain("/person-nodes/2?node=node-u2-b");
  });

  test("passes the default to the bound machine when the default one goes", async () => {
    asReader(2);
    service.revoked.length = 0;
    records.push({ ownerAccount: "2", node: "node-u2-b", coOwned: false, own: false, default: false, setAt: 1 });
    await asked(defaultRoute, { params: { node: "node-u2-b" } });

    expect(records.find((one) => one.ownerAccount === "2" && one.default)?.node).toBe("node-u2-b");
    expect((await disconnect("node-u2-b")).status).toBe(200);
    expect(records.find((one) => one.ownerAccount === "2" && one.default)?.node).toBe("node-u2-a");
  });

  test("leaves the bound machine to the route that takes it away", async () => {
    const result = await disconnect("node-u2-a");

    expect(result.status).toBe(409);
    expect(result.message).toBe(wording("organization.error.designation_is_binding"));
    expect((await disconnect("node-none")).status).toBe(404);
  });
});

describe("what the readings say of the reader's machines", () => {
  test("names the host, the system, the chip and the memory of the nodes the reader stands on alone", async () => {
    asReader(2);
    records.push({ ownerAccount: "2", node: "node-u2-b", coOwned: false, own: false, default: false, setAt: 1 }, { ownerAccount: "2", node: "node-u9-x", coOwned: true, own: false, default: false, setAt: 1 });

    const read = await asked(factsRoute, {});

    expect(read.status).toBe(200);
    expect(read.answer).toEqual({
      "node-u2-a": { host: "desk-host", os: "Ubuntu 24.04", cpu: "Chip 9", threads: 16, memoryKb: 33554432 },
      "node-u9-x": { host: "other-host", os: "Windows 11", cpu: "Chip 1", threads: 4, memoryKb: 1048576 }
    });
  });
});
