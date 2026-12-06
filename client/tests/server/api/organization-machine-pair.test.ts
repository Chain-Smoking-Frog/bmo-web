import { afterAll, describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { standInAccountService } from "../../support/account-service";
import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import { nodeRetry } from "../../../apps/web/server/utils/person-node";

import type { PairingApproved, UserNode } from "../../../packages/server-client/src/index";

// A person's PC connected by the administrator from the machine dialog (docs/web.md, 「Organisation settings」, the
// machine dialog; docs/accounts.md, 「Desktop pairing」): the code the person's desktop app shows, approved for their
// account's machine, a fresh binding where it is bound to none, the administrator's alone; and the machine's proof,
// which makes an account that waited for its machine ready — its own BMO among it — and leaves the rest as they are.

const SESSIONS = {
  administrator: { sid: "session-a", user: { id: 1, name: "boss" }, administrator: true },
  member: { sid: "session-b", user: { id: 2, name: "member-a" }, administrator: false }
};
let session: (typeof SESSIONS)[keyof typeof SESSIONS] = SESSIONS.administrator;

globalsRestoredAfter(["requireUserSession", "signedInUser", "requireAdministrator"]);
(globalThis as Record<string, unknown>).requireUserSession = async () => session;
// The console's own guard, as it answers the session: the administrator through, anyone else refused.
(globalThis as Record<string, unknown>).requireAdministrator = async () => {
  if (!session.administrator) throw Object.assign(new Error("administrator only"), { statusCode: 403 });

  return { id: session.user.id, name: session.user.name, administrator: true };
};

const service = standInAccountService({
  users: [
    { id: 1, name: "boss", administrator: true },
    { id: 2, name: "member-a", node: { agent: "u2", attached: false }, waiting: true },
    { id: 3, name: "member-b" },
    { id: 4, name: "member-c", node: { agent: "u4", attached: true, provenAt: 1 } },
    { id: 5, name: "member-d", node: { agent: "u5", attached: false }, waiting: true }
  ],
  hub: ["u5"]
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

// The agency's calls as the console makes them, kept: a person's node set and read, and a standing account's first
// read, its supervisors.
// The node service lists every machine the hub holds, which agency's records name by the node's name.
standIn("NODE", (call) => {
  const items = [...service.hub].map((agent) => ({ name: agent, label: agent, kind: "hub", agentName: agent, state: "connected" }));

  return call.method === "GET" && call.path.startsWith("/nodes") ? answer({ items, more: false }) : answer({ code: "no-route", error: "no route" }, 404);
});

const agency = standIn("AGENCY", (call) => {
  if (call.path === "/supervisors" || call.path === "/person-nodes") return answer({ items: [], more: false });
  // Agency refuses account 5's node in the name of no one it reads, as a refusal the console says.
  if (call.method === "PUT" && call.path.startsWith("/person-nodes/5")) return answer({ code: "forbidden", error: "refused" }, 403);
  if (call.method === "PUT" && call.path.startsWith("/person-nodes/")) return answer({ ownerAccount: call.path.split("/").pop(), node: call.body?.node, setAt: 1 });

  return answer({ code: "no-route", error: "no route" }, 404);
});

const pair = await routeOf<PairingApproved>("../../apps/web/server/api/organization/users/[user]/node/pair.post");
const proof = await routeOf<UserNode>("../../apps/web/server/api/organization/users/[user]/node/proof.post");

// A pairing the app asks with no sign-in, its code as the app shows it.
async function codeOfApp(): Promise<string> {
  const made = await fetch(`${service.address}/desktop/pairings`, { method: "POST", headers: { authorization: `Bearer ${service.token}`, "x-real-ip": "192.0.2.7" } });

  return ((await made.json()) as { code: string }).code;
}

describe("a person's PC connected from the machine dialog", () => {
  test("approves the app's code for the person's machine, a fresh one where they are bound to none", async () => {
    session = SESSIONS.administrator;

    const bound = await asked(pair, { params: { user: "2" }, body: { code: await codeOfApp() } });
    const fresh = await asked(pair, { params: { user: "3" }, body: { code: (await codeOfApp()).toLowerCase() } });

    expect(bound.answer).toEqual({ machine: "u2" });
    expect(fresh.answer).toEqual({ machine: "u3-fresh" });
  });

  test("is the administrator's alone, and says a missing, unknown or closed code in the pack's words", async () => {
    session = SESSIONS.member;
    expect((await asked(pair, { params: { user: "2" }, body: { code: await codeOfApp() } })).status).toBe(403);

    session = SESSIONS.administrator;

    const code = await codeOfApp();

    await asked(pair, { params: { user: "2" }, body: { code } });

    expect(await asked(pair, { params: { user: "2" }, body: { code: " " } })).toMatchObject({ status: 400, message: wording("join.error.code_empty") });
    expect(await asked(pair, { params: { user: "2" }, body: { code: "ZZZZ-9999" } })).toMatchObject({ status: 404, message: wording("pairing.error.not_found") });
    expect(await asked(pair, { params: { user: "2" }, body: { code } })).toMatchObject({ status: 410, message: wording("pairing.error.closed") });
  });

  test("makes an account that waited for its machine ready once it attaches, and nobody else", async () => {
    session = SESSIONS.administrator;
    agency.asked.length = 0;

    // Proven already and enabled: its proof stands it again, which makes nothing it holds.
    const standing = await asked(proof, { params: { user: "4" } });

    expect(standing.answer).toMatchObject({ attached: true, active: true });
    expect(agency.asked.filter((call) => call.path === "/supervisors").length).toBeGreaterThan(0);

    agency.asked.length = 0;

    // Attached and enabled by its proof while agency refuses its node: the refusal is said, and the account is made
    // ready all the same.
    agency.asked.length = 0;

    const refused = await asked(proof, { params: { user: "5" } });

    expect(refused.status).toBeGreaterThanOrEqual(400);
    expect(agency.asked.filter((call) => call.path === "/supervisors").length).toBeGreaterThan(0);

    agency.asked.length = 0;

    // Not attached yet: nothing is made.
    const waiting = await asked(proof, { params: { user: "2" } });

    expect(waiting.answer).toMatchObject({ attached: false, active: false });
    expect(agency.asked.filter((call) => call.path === "/supervisors")).toEqual([]);
  });
});
