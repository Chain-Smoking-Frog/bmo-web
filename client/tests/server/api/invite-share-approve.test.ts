import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn, standInSlot } from "../../support/units";

import type { ShareAnswer } from "../../../packages/server-client/src/index";

// An ask to share a machine approved (docs/accounts.md, 「A machine shared at an invitation's ask」): agency is asked
// first, in the decider's name, to set every holder's record of the machine co-owned, and only once it accepts is the
// share bound in the account service; agency lets the machine's holder alone do so, and its refusal reaches the
// decider in the pack's words with nothing bound.

globalsRestoredAfter(["requireUserSession", "signedInUser"]);

const globals = globalThis as Record<string, unknown>;

function signedAs(id: number): void {
  globals.signedInUser = async () => ({ id, name: `member-${id}`, administrator: false });
  globals.requireUserSession = async () => ({ sid: `session-${id}`, user: { id, name: `member-${id}` }, administrator: false });
}

const service = standIn("WEB_SERVER", (call) => {
  if (call.method === "GET" && call.path === "/machine-shares") {
    return answer({ asks: [{ user: "8", login: "newcomer", fullName: "", unit: { id: 3, name: "team" }, company: { id: 1, name: "company" }, machine: "pc-a", holders: [{ user: "5", login: "holder-a", fullName: "" }], askedAt: 1 }] });
  }
  if (call.path === "/machine-shares/8/approve") return answer({ machine: "pc-a", state: "bound", holders: ["5"] });

  return answer({ code: "not-found", error: "no route" }, 404);
});

// The node service lists the machine under a node name of its own, which agency's records name it by.
standInSlot("agency/machines", (call) =>
  call.method === "GET" && call.path.startsWith("/nodes")
    ? answer({ items: [{ name: "node-pc-a", label: "PC A", kind: "hub", agentName: "pc-a", state: "connected" }], more: false })
    : answer({ code: "no-route", error: "no route" }, 404)
);

// Agency holds the holder's record of the machine and lets the holder alone make it co-owned.
const RECORD = { ownerAccount: "5", node: "node-pc-a", coOwned: false, own: true, default: true, setAt: 1 };
const agency = standIn(
  "AGENCY",
  (call) => {
    if (call.method === "GET") return answer({ items: [RECORD], more: false });

    return call.headers?.["owner-key"] === "5" ? answer({ ownerAccount: "5", node: "node-pc-a" }) : answer({ code: "forbidden", error: "not the owner" }, 403);
  },
  { headers: true }
);

process.env.WEB_SERVER_TOKEN = "the token";

const approve = await routeOf<ShareAnswer>(import("../../../apps/web/server/api/invites/shares/[user]/approve.post"));

describe("an ask to share a machine approved", () => {
  test("by a decider agency refuses binds nothing and says who may", async () => {
    signedAs(9);
    service.asked.length = 0;

    const refused = await asked(approve, { params: { user: "8" } });

    expect([refused.status, refused.message]).toEqual([403, wording("invites.error.share_holder_only")]);
    expect(service.asked.some((call) => call.path === "/machine-shares/8/approve")).toBe(false);
  });

  test("by the machine's holder sets its record co-owned in their name, then binds the share", async () => {
    signedAs(5);
    service.asked.length = 0;
    agency.asked.length = 0;

    expect((await asked(approve, { params: { user: "8" } })).answer).toEqual({ machine: "pc-a", state: "bound", holders: ["5"] });
    expect(agency.asked.filter((call) => call.method === "PUT").map((call) => [call.path, call.body, call.headers?.["owner-key"]])).toEqual([["/person-nodes/5", { node: "node-pc-a", coOwned: true, default: true }, "5"]]);
    expect(service.asked.map((call) => call.path).at(-1)).toBe("/machine-shares/8/approve");
  });
});
