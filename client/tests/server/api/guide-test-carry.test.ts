import { describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { GuideTest } from "../../../apps/web/shared/guide";

// The start guide's test step (docs/web.md, 「The start guide」): a member's source that answered on a provider's road
// carries their own BMO onto that provider where it stands on another, its first model at medium effort with no
// advisor, so the road they chose is the one it answers on; a failed test, the administrator's own test and a BMO
// already on that provider move nothing.

const MEMBER = 9;
const OWN = "u9";

let held = "deepseek";
let tested = true;

const agency = standIn("AGENCY", (one) => {
  if (one.method === "POST" && one.path === "/supply-test") return answer({ ok: tested, reasonCode: tested ? null : "login-needed" });
  if (one.method === "GET" && one.path.split("?")[0] === "/supervisors") return answer({ items: [{ name: OWN, label: "Dear", ownerAccount: MEMBER }], more: false });
  if (one.method === "GET" && one.path === `/supervisors/${OWN}`) {
    return answer({ name: OWN, ownerAccount: MEMBER, provider: held, model: held === "deepseek" ? "deepseek-flash" : "claude-opus-5-5" });
  }
  if (one.method === "GET" && one.path === "/provider-models/claude-code") {
    return answer({ provider: "claude-code", models: [{ id: "claude-opus-5-5", efforts: ["low", "medium", "high"] }, { id: "claude-sonnet-5-5", efforts: ["low", "medium", "high"] }], staleReadAt: null });
  }
  if (one.method === "PATCH" && one.path === `/supervisors/${OWN}`) return answer({ name: OWN, provider: one.body?.provider, model: one.body?.model });

  return answer({ code: "not-found", error: "none" }, 404);
});

// The member's console sections, none of agent management, as a new member holds none: the carry reaches their BMO as
// a row filed under their own account (docs/web.md, 「Access」).
standIn("WEB_SERVER", (one) => (/^\/users\/[^/]+\/sections/.test(one.path) ? answer({ sections: [{ section: "account", read: true, write: true }] }) : answer({ code: "not-found", error: "none" }, 404)));

const globals: Record<string, unknown> = globalThis;
let reader = { name: "member-a", id: MEMBER as number | null, administrator: false };

// The reader as the route reads them, and as the agency's calls carry them: a member's session, or the administrator's.
globalsRestoredAfter(["signedInUser", "requireUserSession"]);
globals.signedInUser = async () => reader;
globals.requireUserSession = async () => ({ sid: `session-${reader.name}`, user: { id: reader.id ?? undefined, name: reader.name }, administrator: reader.administrator });

const route = await routeOf<GuideTest>(import("../../../apps/web/server/api/me/guide/test.post"));
const patches = () => agency.asked.filter((one) => one.method === "PATCH").map((one) => [one.path, one.body]);

describe("the start guide's test step", () => {
  test("carries a member's own BMO onto the provider their source answered on", async () => {
    agency.asked.length = 0;
    held = "deepseek";
    tested = true;
    reader = { name: "member-a", id: MEMBER, administrator: false };

    const answered = await asked(route, { body: { road: "claude-code" } });

    expect(answered.answer).toEqual({ ok: true, reasonCode: null });
    expect(patches()).toEqual([[`/supervisors/${OWN}`, { provider: "claude-code", model: "claude-opus-5-5", advisor: null, effort: "medium" }]]);
  });

  test("moves nothing on a failed test, for the administrator, or for a BMO on that provider already", async () => {
    agency.asked.length = 0;
    held = "deepseek";
    tested = false;
    reader = { name: "member-a", id: MEMBER, administrator: false };
    await asked(route, { body: { road: "claude-code" } });

    tested = true;
    reader = { name: "boss", id: 1, administrator: true };
    await asked(route, { body: { road: "claude-code" } });

    held = "claude-code";
    reader = { name: "member-a", id: MEMBER, administrator: false };
    await asked(route, { body: { road: "claude-code" } });

    expect(patches()).toEqual([]);
  });
});
