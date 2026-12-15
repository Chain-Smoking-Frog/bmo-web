import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { ResearchPreset, ResearchRunMap } from "../../../apps/web/shared/research";

// The research unit's node presets and a run's mind map as the console's routes relay them (docs/web.md, 「Research
// screen」): read, made or replaced whole and taken away through the unit's preset routes, a body of another shape
// never sent, and each refusal said in the pack's words (bmo-research's docs/api.md, 「presets」 and 「research runs」).

const NODE = { key: "node-a", ko: "name a", en: "Node A", holds: "what it holds", optional: false, x: 1.5, y: -2 };
const PRESET = { name: "default", purpose: "", map: { nodes: [NODE, { key: "node-b", ko: "name b", en: "Node B", holds: "more", optional: true }], links: [{ from: "node-b", to: "node-a", label: "checks" }] }, updatedAt: 5 };
const MAP = { subject: "subject a", nodes: [{ key: "node-a", name: "Node A", parent: null, required: true, stands: false }], links: [] };

const research = standIn("RESEARCH", (call) => {
  if (call.path === "/presets") return answer({ items: [PRESET], more: false });
  if (call.path === "/presets/default" && call.method === "GET") return answer(PRESET);
  if (call.path === "/presets/default" && call.method === "DELETE") return answer({ code: "conflict", error: "default is never removed" }, 409);
  if (call.path === "/presets/preset-a" && call.method === "DELETE") return new Response(null, { status: 204 });
  if (call.path === "/presets/empty") return answer({ code: "bad-request", error: "a preset needs a node" }, 400);
  if (call.path === "/presets/closed") return answer({ code: "forbidden", error: "no editor relation" }, 403);
  if (call.path === "/presets/preset-a" && call.method === "PUT") return answer({ name: "preset-a", ...call.body, updatedAt: 6 });
  if (call.path === "/research-runs/7/map") return answer(MAP);

  return answer({ code: "not-found", error: "nothing here" }, 404);
}, { headers: true });

const list = await routeOf<ResearchPreset[]>(import("../../../apps/web/server/api/research/presets.get"));
const read = await routeOf<ResearchPreset>(import("../../../apps/web/server/api/research/presets/[name].get"));
const put = await routeOf<ResearchPreset>(import("../../../apps/web/server/api/research/presets/[name].put"));
const remove = await routeOf<null>(import("../../../apps/web/server/api/research/presets/[name].delete"));
const map = await routeOf<ResearchRunMap>(import("../../../apps/web/server/api/research/runs/[runId]/map.get"));

describe("the node presets", () => {
  test("are read as the unit keeps them, under the login's owner headers", async () => {
    expect((await asked(list, {})).answer).toEqual([PRESET]);
    expect((await asked(read, { params: { name: "default" } })).answer).toEqual(PRESET);
    expect(research.asked.at(-1)?.headers?.["owner-key"]).toBe("1");
    expect(await asked(read, { params: { name: "nothing" } })).toMatchObject({ status: 404, message: wording("research.error.no_preset") });
  });

  test("are made or replaced whole, the fields of a preset alone sent", async () => {
    research.asked.length = 0;

    const got = await asked(put, { params: { name: "preset-a" }, body: { map: { nodes: [{ ...NODE, x: null, extra: "dropped" }] } } });

    expect(got.status).toBe(200);
    expect(research.asked.map((one) => [one.method, one.path, one.body])).toEqual([
      ["PUT", "/presets/preset-a", { purpose: "", map: { nodes: [{ key: "node-a", ko: "name a", en: "Node A", holds: "what it holds", optional: false, y: -2 }], links: [] } }]
    ]);
  });

  test("go no further with a name or a body of another shape", async () => {
    research.asked.length = 0;

    for (const body of [null, {}, { map: {} }, { map: { nodes: [{ key: "node-a" }] } }, { map: { nodes: [{ ...NODE, x: "1" }] } }, { map: { nodes: [NODE], links: [{ from: "node-a" }] } }, { purpose: 1, map: { nodes: [NODE] } }]) {
      expect(await asked(put, { params: { name: "preset-a" }, body })).toMatchObject({ status: 400 });
    }
    for (const name of ["..", "Preset", "a/b", ""]) {
      expect(await asked(remove, { params: { name } })).toMatchObject({ status: 400 });
    }
    expect(research.asked).toEqual([]);
  });

  test("say the unit's refusals in the pack's words", async () => {
    expect(await asked(put, { params: { name: "empty" }, body: { map: { nodes: [] } } })).toMatchObject({ status: 400, message: wording("research.error.preset_refused") });
    expect(await asked(put, { params: { name: "closed" }, body: { map: { nodes: [NODE] } } })).toMatchObject({ status: 403, message: wording("research.error.forbidden") });
    expect(await asked(remove, { params: { name: "default" } })).toMatchObject({ status: 409, message: wording("research.error.preset_held") });
    expect((await asked(remove, { params: { name: "preset-a" } })).status).toBe(200);
  });
});

describe("a run's mind map", () => {
  test("is read as the unit answers it, and a run with none says so", async () => {
    expect((await asked(map, { params: { runId: "7" } })).answer).toEqual(MAP);
    expect(await asked(map, { params: { runId: "8" } })).toMatchObject({ status: 404, message: wording("research.error.no_map") });
    expect(await asked(map, { params: { runId: "x" } })).toMatchObject({ status: 400 });
  });
});
