import { afterAll, describe, expect, spyOn, test } from "bun:test";

import { standInAccountService } from "../../support/account-service";
import { globalsRestoredAfter } from "../../support/globals";
import { answer, standIn, standInSlot } from "../../support/units";

import { installRound, installView, installWatch, settleInstalls, watchInstalls } from "../../../apps/web/server/utils/node-installs";

// The settling of node installs (docs/accounts.md, 「A node added by an install code」): an install whose machine the
// hub holds and the node service lists is set in agency as its account's node, with the marks a fresh record takes,
// and marked settled; one whose machine is not listed yet, or that agency will not set, stays waiting.

const globals = globalThis as Record<string, unknown>;

globalsRestoredAfter(["createError"]);
globals.createError = (options: { statusCode: number; message: string; data?: unknown }) => Object.assign(new Error(options.message), options);

const DAY = 86_400_000;

const service = standInAccountService({
  users: [
    { id: 1, name: "member-a" },
    { id: 2, name: "member-b" },
    { id: 3, name: "member-c" },
    { id: 4, name: "member-d" }
  ],
  hub: ["u1-a", "u2-b", "u4-d"],
  installs: [
    // Attached and listed: set as account 1's node, named as it asked.
    { user: "1", agent: "u1-a", code: "a".repeat(48), label: "Desk PC", closesAt: Date.now() + DAY },
    // Attached, but the node service lists it not yet.
    { user: "2", agent: "u2-b", code: "b".repeat(48), closesAt: Date.now() + DAY },
    // Not attached yet.
    { user: "3", agent: "u3-c", code: "c".repeat(48), closesAt: Date.now() + DAY },
    // Attached and listed, but agency will not set it.
    { user: "4", agent: "u4-d", code: "d".repeat(48), closesAt: Date.now() + DAY },
    // Its day passed before its machine came.
    { user: "1", agent: "u1-e", code: "e".repeat(48), closesAt: Date.now() - 1 }
  ]
});

process.env.WEB_SERVER_ADDRESS = service.address;
process.env.WEB_SERVER_TOKEN = service.token;

afterAll(() => {
  service.stop();
  delete process.env.WEB_SERVER_ADDRESS;
});

// The machines the node service lists, by their hub agents.
const listed = ["u1-a", "u3-c", "u4-d"];

// The labels the node service keeps, which a name change replaces; the node named "Taken" is held by another node.
const labels = new Map<string, string>();

standInSlot("agency/machines", (call) => {
  const items = listed.map((agent) => ({ name: `node-${agent}`, label: labels.get(`node-${agent}`) ?? agent, kind: "hub", agentName: agent, state: "connected" }));
  const named = /^\/nodes\/([^/?]+)$/.exec(call.path);

  if (call.method === "PATCH" && named !== null) {
    const label = (call.body as { label: string }).label;

    if (label === "Taken") return answer({ code: "label-taken", error: "label taken" }, 409);
    labels.set(decodeURIComponent(named[1]!), label);

    return answer({ ...items[0], label });
  }

  return call.method === "GET" && call.path.startsWith("/nodes") ? answer({ items, more: false }) : answer({ code: "no-route", error: "no route" }, 404);
});

const records: { ownerAccount: string; node: string; coOwned: boolean; own: boolean; default: boolean }[] = [];

standIn("AGENCY", (call) => {
  const url = new URL(call.path, "http://agency");

  if (call.method === "GET" && url.pathname === "/person-nodes") return answer({ items: records, more: false });
  if (call.method === "PUT") {
    const owner = url.pathname.slice("/person-nodes/".length);
    const body = call.body as { node: string; coOwned?: boolean; own?: boolean; default?: boolean };

    if (body.node === "node-u4-d") return answer({ code: "not-a-hub-node", error: "not a hub node" }, 409);
    records.push({ ownerAccount: owner, node: body.node, coOwned: body.coOwned === true, own: body.own === true, default: body.default === true });

    return answer({ ownerAccount: owner, node: body.node, setAt: 1 });
  }

  return answer({ code: "no-route", error: "no route" }, 404);
});

const caller = (user: string) => ({ key: user, role: "member" as const });

describe("the settling of node installs", () => {
  test("sets an attached, listed machine as its account's node and leaves the rest waiting", async () => {
    const quiet = spyOn(console, "info").mockImplementation(() => {});

    try {
      expect(await settleInstalls()).toEqual({ settled: ["u1-a"], waiting: 3 });
    } finally {
      quiet.mockRestore();
    }

    // Account 1 held no node, so its installed one is its own and its default.
    expect(records).toEqual([{ ownerAccount: "1", node: "node-u1-a", coOwned: false, own: true, default: true }]);
    expect(service.installs.map((one) => [one.agent, one.attachedAt !== undefined, one.settledAt !== undefined])).toEqual([
      ["u1-a", true, true],
      ["u2-b", true, false],
      ["u3-c", false, false],
      ["u4-d", true, false],
      ["u1-e", false, false]
    ]);
  });

  test("shows the node by the name its install asked for, once it is set as the account's node", () => {
    expect(labels.get("node-u1-a")).toBe("Desk PC");
    expect(labels.has("node-u3-c")).toBe(false);
  });

  test("reads each install's stage for its own account alone", async () => {
    expect((await installView("1", "u1-a", caller("1"))).stage).toBe("settled");
    expect((await installView("3", "u3-c", caller("3"))).stage).toBe("waiting");
    expect((await installView("1", "u1-e", caller("1"))).stage).toBe("closed");
    await expect(installView("3", "u3-c", caller("1"))).rejects.toThrow();
  });

  test("a watch settles a machine that attaches while it runs, then ends with its span, waiting on no clock", async () => {
    const quiet = spyOn(console, "info").mockImplementation(() => {});
    const saved = { ...installWatch };
    let clock = 0;

    service.hub.add("u3-c");
    Object.assign(installWatch, {
      everyMs: 10,
      forMs: 50,
      now: () => clock,
      wait: async (ms: number) => {
        clock += ms;
      }
    });

    try {
      watchInstalls();
      await installRound();
    } finally {
      Object.assign(installWatch, saved);
      quiet.mockRestore();
    }

    expect(installRound()).toBeNull();
    expect(service.installs.find((one) => one.agent === "u3-c")?.settledAt).toBeNumber();
    expect(records.map((one) => [one.ownerAccount, one.node])).toEqual([
      ["1", "node-u1-a"],
      ["3", "node-u3-c"]
    ]);
  });
});
