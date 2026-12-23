import { describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";
import { wording } from "../../../apps/web/shared/wording";

// The change of a reader's own agent's settings as the console passes it to the agency (the agency's docs/api.md,
// 「own-agents」).

Object.assign(globalThis, await import("../../../apps/web/server/utils/own-agents"));

// An agent named by a refusal's code is refused with it.
const agency = standIn("AGENCY", (call) => {
  const agent = call.path.split("/").pop();

  return agent === "worker-u1" ? answer({}) : answer({ code: agent, error: "refused" }, 403);
});

const change = await routeOf<unknown>(import("../../../apps/web/server/api/account/own-agents/[name].patch"));

const globals: Record<string, unknown> = globalThis;

globalsRestoredAfter(["signedInUser"]);
globals.signedInUser = async () => ({ id: 1, name: "tester", administrator: false });

const send = async (name: string, body: Record<string, unknown>) => await asked(change, { params: { name }, body });

describe("an own agent's change", () => {
  test("passes the settings on as given, a null and an empty text among them", async () => {
    const body = {
      prompt: null,
      providerPrompts: { "provider-a": "", "provider-b": "text", "provider-c": null },
      bundles: [],
      skills: null,
      followsAsker: null,
      mcpOff: ["extension-a"],
      sessions: "fresh",
      keepsCache: false,
      foldRatio: null
    };

    agency.asked.length = 0;
    expect((await send("worker-u1", body)).status).toBe(200);
    expect(agency.asked.map(({ method, path, body }) => ({ method, path, body }))).toEqual([{ method: "PATCH", path: "/own-agents/1/worker-u1", body }]);
  });

  test("sends nothing where a field has another shape, a good one beside it or not", async () => {
    const malformed = [{ prompt: 1 }, { providerPrompts: null }, { providerPrompts: { "provider-a": 1 } }, { bundles: "a" }, { sessions: null }, { keepsCache: null }, { foldRatio: "0.5" }, { mcpOff: [1] }];

    agency.asked.length = 0;
    for (const field of malformed) expect((await send("worker-u1", { enabled: true, ...field })).status).toBe(400);
    expect((await send("worker-u1", {})).status).toBe(400);
    expect(agency.asked).toEqual([]);
  });

  test("answers each refusal by its sentence", async () => {
    for (const [code, key] of [
      ["own-roles-withheld", "own_agents.error.prompts_withheld"],
      ["agent-extensions-withheld", "attachments.error.withheld"],
      ["road-choice-withheld", "own_agents.error.road_withheld"],
      ["declared-fixed", "own_agents.error.fixed"]
    ] as const) {
      expect(await send(code, { prompt: "text" })).toMatchObject({ status: 403, message: wording(key) });
    }
  });
});
