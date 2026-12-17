import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { faultAt } from "../../../apps/web/server/utils/pipelines";
import { asked, routeOf, testerAdministers } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { PipelineChoices, PipelineEdge, PipelineList, PipelineNode, PipelineRecord } from "../../../apps/web/shared/agency";

testerAdministers();

// The job pipelines as the console relays them (the agency's docs/api.md, 「Pipelines」): listed, defined, read by
// version, written as the next version, removed and named the default through the agency's own routes, the roles and
// the agents a node may name read from its role routes, and a refused definition answered with the pack's sentence
// and where the agency's sentence points in the draft.

const NAME = "AHAS Dev";

function node(key: string, kind: PipelineNode["kind"] = "work"): PipelineNode {
  return { key, name: key, kind, agent: "", instruction: "", tool: null, repeat: null, commits: false, seat: null, declare: null, aside: false };
}

function edge(from: string, to: string, when: PipelineEdge["when"] = "always"): PipelineEdge {
  return { from, to, when, max: when === "fail" ? 2 : null };
}

const DRAFT = {
  node: ["scout", "implementation", "implementation-review", "verification", "fork-a", "fork-b", "merge"].map((key) => node(key)),
  edge: [
    edge("scout", "implementation"),
    edge("implementation", "implementation-review"),
    edge("implementation-review", "verification", "pass"),
    edge("implementation-review", "implementation", "fail"),
    edge("verification", "implementation", "fail"),
    edge("scout", "fork-a"),
    edge("scout", "fork-b"),
    edge("fork-a", "merge"),
    edge("fork-b", "merge")
  ]
};

const RECORD: PipelineRecord = { name: NAME, version: 2, default: true, ...DRAFT, versions: [{ version: 1, writtenBy: "install", writtenAt: 1 }, { version: 2, writtenBy: "control", writtenAt: 2 }] };
const LIST: PipelineList = { default: NAME, pipelines: [{ name: NAME, version: 2, default: true, writtenBy: "control", writtenAt: 2 }] };
const INVALID = "pipeline AHAS Dev has a fail edge from verification with no most";

const agency = standIn("AGENCY", (call) => {
  if (call.path === "/pipelines" && call.method === "GET") return answer(LIST);
  if (call.path === "/pipelines" && call.method === "POST") {
    if (call.body?.name === "taken") return answer({ code: "pipeline-exists", error: "pipeline taken stands" }, 409);
    if (call.body?.name === "broken") return answer({ code: "pipeline-invalid", error: INVALID }, 400);

    return answer({ ...RECORD, name: call.body?.name, version: 1, default: false }, 201);
  }
  if (call.path === "/pipelines/AHAS%20Dev" || call.path === "/pipelines/AHAS%20Dev?version=1") {
    if (call.method === "GET") return answer(call.path.endsWith("version=1") ? { ...RECORD, version: 1 } : RECORD);
    if (call.method === "PUT") return answer({ ...RECORD, version: 3 });
    if (call.method === "DELETE") return answer({ code: "default-pipeline", error: "pipeline AHAS Dev is the default" }, 409);
  }
  if (call.path === "/pipelines/broken" && call.method === "PUT") return answer({ code: "pipeline-invalid", error: INVALID }, 400);
  if (call.path === "/pipelines/busy" && call.method === "DELETE") return answer({ code: "pipeline-in-use", error: "pipeline busy has a job" }, 409);
  if (call.path === "/pipelines/spare" && call.method === "DELETE") return new Response(null, { status: 204 });
  if (call.path === "/pipelines/gone") return answer({ code: "no-pipeline", error: "no pipeline gone stands" }, 404);
  if (call.path === "/pipeline-default" && call.method === "PUT") return call.body?.name === "gone" ? answer({ code: "no-pipeline", error: "no pipeline gone stands" }, 404) : answer({ name: call.body?.name });
  if (call.path === "/roles") return answer({ roles: [{ name: "coder", label: "Coder" }, { name: "scout", label: "Scout" }], bundles: [], skills: [], lines: [] });
  if (call.path === "/role-agents") return answer({ items: [{ name: "coder-01", label: null }, { name: "scout-01", label: "Scout one" }] });

  return answer({ code: "not-found", error: "nothing here" }, 404);
});
const calls = agency.asked;

const list = await routeOf<PipelineList>(import("../../../apps/web/server/api/pipelines.get"));
const create = await routeOf<PipelineRecord>(import("../../../apps/web/server/api/pipelines.post"));
const read = await routeOf<PipelineRecord>(import("../../../apps/web/server/api/pipelines/[name].get"));
const put = await routeOf<PipelineRecord>(import("../../../apps/web/server/api/pipelines/[name].put"));
const remove = await routeOf<null>(import("../../../apps/web/server/api/pipelines/[name].delete"));
const makeDefault = await routeOf<{ name: string }>(import("../../../apps/web/server/api/pipeline-default.put"));
const choices = await routeOf<PipelineChoices>(import("../../../apps/web/server/api/pipeline-choices.get"));

describe("the pipelines", () => {
  test("are listed and read as the agency answers them, an older version where the query names one", async () => {
    calls.length = 0;

    expect((await asked(list, {})).answer).toEqual(LIST);
    expect((await asked(read, { params: { name: NAME } })).answer).toEqual(RECORD);
    expect((await asked(read, { params: { name: NAME }, query: { version: "1" } })).answer).toMatchObject({ version: 1 });
    expect(calls.map((one) => [one.method, one.path])).toEqual([["GET", "/pipelines"], ["GET", "/pipelines/AHAS%20Dev"], ["GET", "/pipelines/AHAS%20Dev?version=1"]]);
  });

  test("go no further with a version that is no whole number", async () => {
    calls.length = 0;

    for (const version of ["0", "-1", "1.5", "x"]) expect(await asked(read, { params: { name: NAME }, query: { version } })).toMatchObject({ status: 400 });
    expect(calls).toEqual([]);
  });

  test("are made and changed with the definition alone sent", async () => {
    calls.length = 0;

    expect((await asked(create, { body: { name: "copy", ...DRAFT } })).status).toBe(200);
    expect((await asked(put, { params: { name: NAME }, body: DRAFT })).answer).toMatchObject({ version: 3 });
    expect(calls.map((one) => [one.method, one.path, one.body])).toEqual([
      ["POST", "/pipelines", { name: "copy", ...DRAFT }],
      ["PUT", "/pipelines/AHAS%20Dev", DRAFT]
    ]);
  });

  test("go no further with a body that holds no nodes and edges", async () => {
    calls.length = 0;

    for (const body of [null, {}, { node: [] }, { node: [{}], edge: [] }, { node: [node("a")], edge: [{ from: "a" }] }, { node: "a", edge: [] }]) {
      expect(await asked(put, { params: { name: NAME }, body })).toMatchObject({ status: 400 });
    }
    expect(await asked(create, { body: DRAFT })).toMatchObject({ status: 400 });
    expect(calls).toEqual([]);
  });

  test("are taken away, and made the default, through the agency's routes", async () => {
    calls.length = 0;

    expect((await asked(remove, { params: { name: "spare" } })).status).toBe(200);
    expect((await asked(makeDefault, { body: { name: "spare" } })).answer).toEqual({ name: "spare" });
    expect(calls.map((one) => [one.method, one.path, one.body])).toEqual([["DELETE", "/pipelines/spare", null], ["PUT", "/pipeline-default", { name: "spare" }]]);
    expect(await asked(makeDefault, { body: {} })).toMatchObject({ status: 400 });
  });

  test("say the agency's refusals in the pack's words", async () => {
    expect(await asked(remove, { params: { name: NAME } })).toMatchObject({ status: 409, message: wording("pipelines.error.default_held") });
    expect(await asked(remove, { params: { name: "busy" } })).toMatchObject({ status: 409, message: wording("pipelines.error.in_use") });
    expect(await asked(create, { body: { name: "taken", ...DRAFT } })).toMatchObject({ status: 409, message: wording("pipelines.error.exists") });
    expect(await asked(read, { params: { name: "gone" } })).toMatchObject({ status: 404, message: wording("pipelines.error.missing") });
    expect(await asked(makeDefault, { body: { name: "gone" } })).toMatchObject({ status: 404, message: wording("pipelines.error.missing") });
  });
});

describe("a pipeline the agency refuses as invalid", () => {
  test("is answered 400 with the pack's sentence and the nodes and wires the agency's sentence names", async () => {
    const located = { code: "pipeline-invalid", nodes: ["verification"], edges: ["verification>fail>implementation"] };

    expect(await asked(put, { params: { name: "broken" }, body: DRAFT })).toMatchObject({ status: 400, message: wording("pipelines.error.invalid"), data: located });
    expect(await asked(create, { body: { name: "broken", ...DRAFT } })).toMatchObject({ status: 400, message: wording("pipelines.error.invalid"), data: located });
  });

  test("keeps the agency's own sentence off the screen", async () => {
    expect((await asked(put, { params: { name: "broken" }, body: DRAFT })).message).not.toContain("most");
  });
});

describe("the choices a node is given", () => {
  test("are the agency's roles and agents, each by its key and the name it is shown by", async () => {
    expect((await asked(choices, {})).answer).toEqual({
      roles: [{ name: "coder", label: "Coder" }, { name: "scout", label: "Scout" }],
      agents: [{ name: "coder-01", label: "coder-01" }, { name: "scout-01", label: "Scout one" }]
    });
  });
});

// The sentences bmo-pipeline's graph and store checks say (its `pipeline_graph.rs`, `check` and what it calls, and
// `pipeline_store.rs`), with the keys of the draft in them.
describe("where a sentence of the agency points in a draft", () => {
  const ghost = { node: DRAFT.node, edge: [...DRAFT.edge, edge("fork-b", "ghost")] };
  const SAID: [string, { nodes: string[]; edges: string[] }][] = [
    ["pipeline AHAS Dev has 2 nodes it could start at, not one: scout, fork-b", { nodes: ["scout", "fork-b"], edges: [] }],
    ["pipeline AHAS Dev has a fail edge from verification with no most", { nodes: ["verification"], edges: ["verification>fail>implementation"] }],
    ["pipeline AHAS Dev has more than one fail edge from implementation-review", { nodes: ["implementation-review"], edges: ["implementation-review>fail>implementation"] }],
    ["pipeline AHAS Dev has a loop with no most along edge fork-a -> merge: only a fail edge, which has a most, may lead back", { nodes: ["fork-a", "merge"], edges: ["fork-a>always>merge"] }],
    ["pipeline AHAS Dev starts at node scout, which is no work node", { nodes: ["scout"], edges: [] }],
    ["pipeline AHAS Dev has node verification calling no tool", { nodes: ["verification"], edges: [] }],
    ["pipeline AHAS Dev has instruction node fork-a, which no node before it gives a seat", { nodes: ["fork-a"], edges: [] }],
    ["pipeline AHAS Dev has review implementation-review, which not one edge leads into", { nodes: ["implementation-review"], edges: [] }],
    ["pipeline AHAS Dev has review implementation-review with no fail edge back to node implementation, the one it reviews", { nodes: ["implementation", "implementation-review"], edges: [] }],
    ["pipeline AHAS Dev has review implementation-review standing aside with an edge implementation-review -> verification that is no pass edge, the only kind that leaves it", { nodes: ["implementation-review", "verification"], edges: ["implementation-review>pass>verification"] }],
    ["pipeline AHAS Dev has join merge naming an agent, and a join runs no round", { nodes: ["merge"], edges: [] }],
    ["pipeline AHAS Dev has node scout declaring an agent with no model", { nodes: ["scout"], edges: [] }],
    ["pipeline AHAS Dev has branches meeting at node merge, which is no join", { nodes: ["merge"], edges: [] }],
    ["pipeline AHAS Dev forks at node scout straight into join merge", { nodes: ["scout", "merge"], edges: [] }],
    ["pipeline AHAS Dev has a fail edge from verification into a branch or a join", { nodes: ["verification"], edges: ["verification>fail>implementation"] }],
    ["pipeline AHAS Dev forks again at node fork-a, inside a branch", { nodes: ["fork-a"], edges: [] }],
    ["pipeline AHAS Dev has node scout naming the role ghost, which no role is called", { nodes: ["scout"], edges: [] }],
    ["pipeline AHAS Dev has node scout naming the agent nobody, which no agent is called", { nodes: ["scout"], edges: [] }]
  ];

  test.each(SAID)("%s", (said, found) => {
    expect(faultAt(said, DRAFT, NAME)).toEqual(found);
  });

  test("does not take a key for the longer key it begins", () => {
    expect(faultAt("pipeline AHAS Dev has node implementation-review with no instruction", DRAFT, NAME)).toEqual({ nodes: ["implementation-review"], edges: [] });
    expect(faultAt("pipeline AHAS Dev has node implementation with no instruction", DRAFT, NAME)).toEqual({ nodes: ["implementation"], edges: [] });
  });

  test("does not take the pipeline's own name for a node", () => {
    expect(faultAt("pipeline scout has node verification with no agent", DRAFT, "scout")).toEqual({ nodes: ["verification"], edges: [] });
  });

  test("marks the wires that lead to a key no node holds", () => {
    expect(faultAt("pipeline AHAS Dev has an edge naming node ghost, which it does not have", ghost, NAME)).toEqual({ nodes: [], edges: ["fork-b>always>ghost"] });
  });

  test("marks the whole graph where the sentence names no key of it", () => {
    const whole = { nodes: DRAFT.node.map((one) => one.key), edges: DRAFT.edge.map((one) => `${one.from}>${one.when}>${one.to}`) };

    expect(faultAt("pipeline AHAS Dev has no node ghost", DRAFT, NAME)).toEqual(whole);
    expect(faultAt("pipeline AHAS Dev version 3 cannot be read: bad", DRAFT, NAME)).toEqual(whole);
    expect(faultAt(null, DRAFT, NAME)).toEqual(whole);
  });
});
