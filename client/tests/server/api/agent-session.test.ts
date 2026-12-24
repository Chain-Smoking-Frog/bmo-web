import { describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

// Who may hand over or reset a supervisor's session (docs/web.md, 「A supervisor's session handed over or reset」): a
// supervisor that is not the reader's answers as if it did not stand, and no unit is asked to act on it.

const globals: Record<string, unknown> = globalThis;

Object.assign(globals, await import("../../../apps/web/server/utils/agent-sessions"));
globalsRestoredAfter(["requireUserSession"]);
globals.requireUserSession = async () => ({ user: { id: 7, name: "member" }, sid: "bmo.sid=member" });

const supervisor = (name: string, ownerAccount: number) => ({ name, ownerAccount, sessionScope: "agent" });
const agency = standIn("AGENCY", (call) => {
  if (call.path.split("?")[0] === "/supervisors") return answer({ items: [supervisor("agent-a", 1), supervisor("agent-b", 7)], more: false });

  return answer({ code: "bad-request", error: "no such session", field: "session" }, 400);
});
standIn("WEB_SERVER", () => answer({ code: "not-found", error: "no such person" }, 404));

const handOver = await routeOf<{ outcome: string }>(import("../../../apps/web/server/api/agents/[name]/session-handoff.post"));
const reset = await routeOf<{ outcome: string }>(import("../../../apps/web/server/api/agents/[name]/session-reset.post"));
const writes = () => agency.asked.filter((call) => call.method !== "GET");

describe("a supervisor's session", () => {
  test("of another person's supervisor is answered as if it did not stand", async () => {
    expect((await asked(handOver, { params: { name: "agent-a" }, body: { reason: "a clean start" } })).status).toBe(404);
    expect((await asked(reset, { params: { name: "agent-a" }, body: {} })).status).toBe(404);
    expect(writes()).toEqual([]);
  });

  test("of the reader's own that holds none says so", async () => {
    expect((await asked(reset, { params: { name: "agent-b" }, body: {} })).answer).toEqual({ outcome: "none" });
    expect(writes().map((call) => call.path)).toEqual(["/session-reset"]);
  });

  test("is not handed over without a reason", async () => {
    expect((await asked(handOver, { params: { name: "agent-b" }, body: { reason: " " } })).status).toBe(400);
  });
});
