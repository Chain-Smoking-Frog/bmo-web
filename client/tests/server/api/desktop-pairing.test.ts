import { afterAll, beforeEach, describe, expect, test } from "bun:test";

import { ownerKeyOf } from "../../../apps/web/server/utils/owner-key";
import { wording } from "../../../apps/web/shared/wording";
import { globalsRestoredAfter } from "../../support/globals";
import { standInAccountService } from "../../support/account-service";
import { asked, routeOf } from "../../support/nitro";
import { signInWith } from "../../../apps/web/server/utils/account-security";
import { desktopWatch, settleDesktopMachines } from "../../../apps/web/server/utils/desktop-machines";
import { sealSignIn } from "../../../apps/web/server/utils/sign-in";
import { answer, standIn, standInSlot } from "../../support/units";

import type { RouteEvent } from "../../support/nitro";
import type { PairingApproved, PairingCredential, UserNode } from "../../../packages/server-client/src/index";

// The desktop app's pairing as the console hands it on (docs/web.md, 「Access」 and 「The desktop app's window」): the
// app's two calls with no sign-in, the proxy's address and the PC the app names handed on; the read handed on as the
// service answers it, its credential under no-store; the code approved for the signed-in reader; a sign-in on the app
// approving the app's pairing and let in before the PC attaches; each paired PC set in agency once it attaches, shown
// by its computer name; and the reader's machine proven and set in agency once it attaches. What the service decides
// of a pairing is its own tests'.

const service = standInAccountService({
  users: [
    { id: 2, name: "member-a", node: { agent: "u2", attached: false } },
    { id: 3, name: "member-b" },
    { id: 4, name: "member-c", node: { agent: "u4", attached: true, kind: "desktop", boundAt: 1_700_000_000_000 } },
    { id: 5, name: "member-d" },
    { id: 6, name: "member-e", password: "fixture-password-6", node: { agent: "u6", attached: false } }
  ]
});

process.env.WEB_SERVER_ADDRESS = service.address;
process.env.WEB_SERVER_TOKEN = service.token;

afterAll(() => {
  // An approval here starts a watch that would go on asking the next file's account service.
  desktopWatch.now = () => Number.POSITIVE_INFINITY;
  service.stop();
  delete process.env.WEB_SERVER_ADDRESS;
});

// Agency's records of the accounts' nodes, as its list answers them.
let records: { ownerAccount: string; node: string; coOwned: boolean; own: boolean; default: boolean; setAt: number }[] = [];

// The labels nodes were given since they were listed, by node name; a node given none shows its machine name.
const labels = new Map<string, string>();

// The node service lists every machine the hub holds, and u4, under a node name of its own, which agency's records
// name it by; a node is labelled anew where no other node reads alike.
standInSlot("agency/machines", (call) => {
  const items = [...new Set([...service.hub, "u4"])].map((agent) => ({ name: `node-${agent}`, label: labels.get(`node-${agent}`) ?? agent, kind: "hub", agentName: agent, state: "connected" }));
  const labelled = /^\/nodes\/([^/]+)$/.exec(call.path);

  if (call.method === "PATCH" && labelled !== null) {
    const label = String(call.body?.label);

    if ([...labels.values()].includes(label)) return answer({ code: "label-taken", error: "another node reads alike" }, 409);
    labels.set(decodeURIComponent(labelled[1]!), label);

    return answer({ name: labelled[1], label });
  }

  return call.method === "GET" && call.path.startsWith("/nodes") ? answer({ items, more: false }) : answer({ code: "no-route", error: "no route" }, 404);
});

const agency = standIn("AGENCY", (call) => {
  if (call.method === "GET" && call.path === "/person-nodes") return answer({ items: records, more: false });
  if (call.method === "GET" && call.path.startsWith("/supervisors")) return answer({ items: [], more: false });

  return answer({ ownerAccount: call.path.split("/").pop(), node: call.body?.node, setAt: 1 });
});

globalsRestoredAfter(["browserAddress", "ownerKeyOf", "signedInUser", "setResponseStatus", "setResponseHeader", "setUserSession"]);

// What the routes set on their answer, and the console's settings they read, as each test sets them.
let status = 200;
let headers: Record<string, string> = {};
let reader = 2;

const globals = globalThis as Record<string, unknown>;

// The address the proxy names, as the console's own helper reads it off `X-Real-IP`.
globals.browserAddress = (event: RouteEvent) => event.headers?.["x-real-ip"] ?? "127.0.0.1";
globals.ownerKeyOf = ownerKeyOf;
globals.signedInUser = async () => ({ id: reader, name: `member-${reader}`, administrator: false });
globals.setResponseStatus = (_event: unknown, code: number) => {
  status = code;
};
globals.setResponseHeader = (_event: unknown, name: string, value: string) => {
  headers[name] = value;
};
// The session a sign-in sealed, as the console's seal would hold it.
let sealed: Record<string, unknown> | null = null;

globals.setUserSession = async (_event: unknown, data: Record<string, unknown>) => {
  sealed = data;
};

const ask = await routeOf<{ pairing: string; code: string; pollAfterSeconds: number }>(import("../../../apps/web/server/api/desktop/pairings/index.post"));
const read = await routeOf<PairingCredential | null>(import("../../../apps/web/server/api/desktop/pairings/[pairing].get"));
const approve = await routeOf<PairingApproved>(import("../../../apps/web/server/api/desktop/pair/[code]/approve.post"));
const prove = await routeOf<UserNode>(import("../../../apps/web/server/api/me/machine/proof.post"));
const ownMachine = await routeOf<UserNode>(import("../../../apps/web/server/api/me/machine/index.get"));

beforeEach(() => {
  status = 200;
  headers = {};
  reader = 2;
});

async function paired(address = "192.0.2.1", body?: Record<string, unknown>): Promise<{ pairing: string; code: string; pollAfterSeconds: number }> {
  const made = await asked(ask, { headers: { "x-real-ip": address }, ...(body === undefined ? {} : { body }) });

  expect(made.status).toBe(200);
  expect(status).toBe(201);

  return made.answer!;
}

describe("the desktop app's pairing", () => {
  test("is asked for the proxy's address and the PC the app names, and answers no page to approve it on", async () => {
    const made = await paired("192.0.2.7", { machine: "ab12", computer: "OFFICE-PC", other: 1 });

    expect(service.pairingAddresses.at(-1)).toBe("192.0.2.7");
    expect(made).toEqual({ pairing: made.pairing, code: made.code, pollAfterSeconds: 3 });
    expect(service.pairings.get(made.pairing)?.pc).toEqual({ machine: "ab12", computer: "OFFICE-PC" });

    // An app that names no PC, or names it in no string, asks all the same.
    const bare = await paired("192.0.2.7", { machine: 7 });

    expect(service.pairings.get(bare.pairing)?.pc).toEqual({});
  });

  test("an address past its share is refused in the pack's words", async () => {
    for (let at = service.pairingAddresses.filter((one) => one === "198.51.100.7").length; at < 10; at += 1) await paired("198.51.100.7");

    const refused = await asked(ask, { headers: { "x-real-ip": "198.51.100.7" } });

    expect(refused.status).toBe(429);
    expect(refused.message).toBe(wording("pairing.error.too_many"));
  });

  test("is read as waiting, then once with its credential under no-store, then not at all", async () => {
    const { pairing, code } = await paired();

    expect(await asked(read, { params: { pairing } })).toMatchObject({ status: 200, answer: null });
    expect(status).toBe(202);
    expect(headers["cache-control"]).toBe("no-store");

    expect((await asked(approve, { params: { code } })).answer).toEqual({ machine: "u2" });

    status = 200;
    headers = {};
    const credential = await asked(read, { params: { pairing } });

    expect(credential.answer).toEqual({ user: "2", node: "u2", credential: "u2.credential", hubUrl: "wss://hub.invalid" });
    expect(status).toBe(200);
    expect(headers["cache-control"]).toBe("no-store");

    const again = await asked(read, { params: { pairing } });

    expect(again.status).toBe(404);
    expect(again.message).toBe(wording("pairing.error.not_found"));
  });

  test("is approved once for the signed-in reader, each PC of theirs under a machine of its own", async () => {
    reader = 3;
    const first = await paired("192.0.2.1", { machine: "aa01", computer: "HOME-PC" });

    expect((await asked(approve, { params: { code: first.code } })).answer).toEqual({ machine: "u3" });

    const closed = await asked(approve, { params: { code: first.code } });

    expect(closed.status).toBe(410);
    expect(closed.message).toBe(wording("pairing.error.closed"));

    // A second PC of the account takes a machine of its own; the first PC paired again keeps its own.
    const second = await paired("192.0.2.1", { machine: "bb02", computer: "OFFICE-PC" });
    const again = await paired("192.0.2.1", { machine: "aa01", computer: "HOME-PC" });

    expect((await asked(approve, { params: { code: second.code } })).answer?.machine).not.toBe("u3");
    expect((await asked(approve, { params: { code: again.code } })).answer).toEqual({ machine: "u3" });
  });

  test("proves the reader's own machine and sets it in agency once it attaches", async () => {
    agency.asked.length = 0;

    expect((await asked(prove, {})).answer).toMatchObject({ agent: "u2", attached: false });
    expect(agency.asked).toEqual([]);

    service.hub.add("u2");

    expect((await asked(prove, {})).answer).toMatchObject({ agent: "u2", attached: true });
    expect(agency.asked.filter((call) => call.method === "PUT").map((call) => [call.method, call.path, call.body])).toEqual([["PUT", "/person-nodes/2", { node: "node-u2", own: true, default: true }]]);
  });

  test("reads the reader's own machine as the service answers it, and records no proof", async () => {
    agency.asked.length = 0;
    reader = 4;
    records = [{ ownerAccount: "4", node: "node-u4", coOwned: false, own: true, default: true, setAt: 1 }];

    expect((await asked(ownMachine, {})).answer).toMatchObject({ agent: "u4", attached: true, kind: "desktop", boundAt: 1_700_000_000_000, nodeSettled: true });
    expect(service.users.find((user) => user.id === 4)?.node?.provenAt).toBeUndefined();
    // Agency's record is read, and nothing is written where it names the machine.
    expect(agency.asked.map((call) => [call.method, call.path])).toEqual([["GET", "/person-nodes"]]);

    // Where agency's record does not name it yet, the read says so and asks for it to be set.
    agency.asked.length = 0;
    records = [];
    expect((await asked(ownMachine, {})).answer).toMatchObject({ agent: "u4", nodeSettled: false });
    for (let waited = 0; !agency.asked.some((call) => call.method === "PUT") && waited < 1_000; waited += 5) await new Promise((resolve) => setTimeout(resolve, 5));
    expect(agency.asked.filter((call) => call.method === "PUT").map((call) => [call.path, call.body])).toEqual([["/person-nodes/4", { node: "node-u4", own: true, default: true }]]);

    // A reader connected to no machine reads none.
    reader = 5;
    expect((await asked(ownMachine, {})).answer?.agent ?? null).toBeNull();
  });
});

describe("a sign-in on the desktop app", () => {
  // A request as h3 reads it, from the app's PC.
  const event = { node: { req: { headers: { "x-real-ip": "192.0.2.3", "user-agent": "tester" } } } } as never;
  const browser = { address: "192.0.2.3", userAgent: "tester" };

  test("is let in while its machine is away only where it approves the app's pairing, for the account signed in", async () => {
    sealed = null;

    // With no pairing, an account whose machine the hub does not hold is refused.
    const bare = await signInWith("member-e", "fixture-password-6", null, browser, null);
    const refused = await sealSignIn(event, bare, false, null).catch((error: unknown) => error as Error);

    expect(refused).toBeInstanceOf(Error);
    expect((refused as Error).message).toBe(wording("app.error.machine_gone"));
    expect(sealed).toBeNull();

    // The app's pairing carried with the sign-in is approved for the account, and the person is let in.
    const { pairing, code } = await paired("192.0.2.3", { machine: "ee05", computer: "LAB-PC" });
    const signed = await signInWith("member-e", "fixture-password-6", null, browser, code);

    expect(service.signInPairings.at(-1)).toBe(code);
    await sealSignIn(event, signed, false, code);
    expect(sealed).toMatchObject({ user: { name: "member-e", id: 6 } });
    expect((await asked(read, { params: { pairing } })).answer).toEqual({ user: "6", node: "u6", credential: "u6.credential", hubUrl: "wss://hub.invalid" });

    // The pairing is spent now, so the same code lets nobody past a machine still away.
    sealed = null;
    const again = await signInWith("member-e", "fixture-password-6", null, browser, code);

    expect((await sealSignIn(event, again, false, code).catch((error: unknown) => error as Error))?.message).toBe(wording("app.error.machine_gone"));
    expect(sealed).toBeNull();
  });
});

describe("the paired PCs", () => {
  test("are set as their account's nodes once attached, each shown by its computer name unless renamed", async () => {
    reader = 5;
    const first = await paired("192.0.2.5", { machine: "dd01", computer: "STUDY-PC" });
    const second = await paired("192.0.2.5", { machine: "dd02", computer: "STUDY-PC" });
    const third = await paired("192.0.2.5", { machine: "dd03", computer: "LIVING-PC" });
    const machines: string[] = [];

    for (const one of [first, second, third]) machines.push((await asked(approve, { params: { code: one.code } })).answer!.machine);
    expect(machines[0]).toBe("u5");

    // Nothing is set while the hub holds none of them.
    const early = await settleDesktopMachines();

    expect(early.settled.filter((agent) => machines.includes(agent))).toEqual([]);

    // The third was renamed by somebody since it was listed, so it keeps that name.
    labels.set(`node-${machines[2]}`, "kept-name");
    agency.asked.length = 0;
    for (const agent of machines) service.hub.add(agent);

    const pass = await settleDesktopMachines();

    expect(pass.settled.filter((agent) => machines.includes(agent))).toEqual(machines);
    expect(machines.map((agent) => labels.get(`node-${agent}`))).toEqual(["STUDY-PC", "STUDY-PC (2)", "kept-name"]);
    // Every PC of the account stands in agency as its node: the bound one proven, the others recorded beside it.
    const put = agency.asked.filter((call) => call.method === "PUT" && call.path === "/person-nodes/5").map((call) => call.body?.node);

    expect(new Set(put)).toEqual(new Set(machines.map((agent) => `node-${agent}`)));
    expect(service.desktopMachines.filter((one) => machines.includes(one.agent)).every((one) => typeof one.settledAt === "number")).toBe(true);

    // A settled PC is not set again.
    expect((await settleDesktopMachines()).settled.filter((agent) => machines.includes(agent))).toEqual([]);
  });
});
