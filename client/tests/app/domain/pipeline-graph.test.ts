import { describe, expect, test } from "bun:test";

import {
  DEFAULT_MAX,
  INPUT_PORT,
  NODE_HEIGHT,
  NODE_WIDTH,
  edgeId,
  keyFault,
  layout,
  portsOf,
  positionsOf,
  renameKey,
  toDefinition,
  toFlow,
  uniqueKey,
  withChange,
  withKind,
  withMax,
  withNode,
  withRewire,
  withWire,
  withoutNode,
  withoutWire
} from "../../../apps/web/app/domain/pipeline-graph";

import type { Point, PipelineDraft } from "../../../apps/web/app/domain/pipeline-graph";
import type { PipelineDefinition } from "../../../apps/web/shared/agency";
import ahasDev from "../../fixtures/app/domain/ahas-dev-pipeline.json";

// The pipeline screen's graph (docs/web.md, 「Pipeline screen」): the ports, a definition as the canvas draws it and
// back, the places nodes stand, and the nodes and wires a person adds.

const definition = ahasDev as PipelineDefinition;
const draft = (): PipelineDraft => toFlow(definition, {});
const overlaps = (one: Point, other: Point): boolean => Math.abs(one.x - other.x) < NODE_WIDTH && Math.abs(one.y - other.y) < NODE_HEIGHT;

describe("the ports a node offers", () => {
  test("are a pass and a fail for a check and a review, and one always for the rest", () => {
    expect(portsOf("check")).toEqual(["pass", "fail"]);
    expect(portsOf("review")).toEqual(["pass", "fail"]);

    for (const kind of ["work", "instruction", "tool", "join"] as const) expect(portsOf(kind)).toEqual(["always"]);
  });
});

describe("a definition drawn and read back", () => {
  test("AHAS Dev comes back from the canvas as it went in", () => {
    expect(toDefinition(draft())).toEqual(definition);
    expect(definition.edge).toHaveLength(9);
  });

  test("an edited draft keeps no part of the definition it was drawn from", () => {
    const flow = draft();

    flow.nodes[0]!.data.name = "written over";
    flow.edges[0]!.data.max = 99;

    expect(definition.node[0]!.name).toBe("Investigation");
    expect(definition.edge[0]!.max).toBeNull();
  });

  test("a wire is named by its ends and its condition and leaves the port of that condition", () => {
    const flow = draft();
    const back = flow.edges.find((edge) => edge.id === "implementation-review>fail>implementation")!;
    const forward = flow.edges.find((edge) => edge.id === "investigation>always>investigation-review")!;

    expect(back).toMatchObject({ source: "implementation-review", target: "implementation", sourceHandle: "fail", targetHandle: INPUT_PORT, data: { when: "fail", max: 10 } });
    expect(forward.sourceHandle).toBe("always");
    expect(edgeId({ from: "a", to: "b", when: "pass" })).toBe("a>pass>b");
  });

  test("a wire whose condition its node offers no port for leaves the first port and keeps its condition", () => {
    const odd: PipelineDefinition = {
      node: [definition.node[0]!, { ...definition.node[1]!, key: "next" }],
      edge: [{ from: "investigation", to: "next", when: "fail", max: 2 }]
    };
    const flow = toFlow(odd, {});

    expect(flow.edges[0]).toMatchObject({ sourceHandle: "always", data: { when: "fail", max: 2 } });
    expect(toDefinition(flow)).toEqual(odd);
  });

  test("a kept place wins over the layout, and the places read back are whole pixels", () => {
    const flow = toFlow(definition, { investigation: { x: 10.4, y: 20.6 } });

    expect(flow.nodes[0]!.position).toEqual({ x: 10.4, y: 20.6 });
    expect(flow.nodes.find((node) => node.id === "investigation-review")!.position).toEqual(layout(definition)["investigation-review"]!);
    expect(positionsOf(flow).investigation).toEqual({ x: 10, y: 21 });
  });
});

describe("the layout", () => {
  test("puts AHAS Dev's scout, coder and verifier in increasing columns, the loop back no part of it", () => {
    const places = layout(definition);

    expect(places.investigation!.x).toBeLessThan(places.implementation!.x);
    expect(places.implementation!.x).toBeLessThan(places.verification!.x);
    expect(places["verification-review"]!.x).toBeGreaterThan(places.verification!.x);
  });

  test("stands a fork's branches in a column, in rows of their own and clear of each other", () => {
    const fork: PipelineDefinition = {
      node: ["a", "b", "c", "d"].map((key) => ({ ...definition.node[0]!, key })),
      edge: [
        { from: "a", to: "b", when: "always", max: null },
        { from: "a", to: "c", when: "always", max: null },
        { from: "b", to: "d", when: "always", max: null },
        { from: "c", to: "d", when: "always", max: null }
      ]
    };
    const places = layout(fork);

    expect(places.b!.x).toBe(places.c!.x);
    expect(places.b!.y).not.toBe(places.c!.y);
    expect(places.d!.x).toBeGreaterThan(places.b!.x);

    const all = Object.values(places);

    for (const [at, one] of all.entries()) expect(all.slice(at + 1).some((other) => overlaps(one, other))).toBe(false);
  });

  test("places every node, one in a circle of wires that are not fail or naming a node that is not there", () => {
    const loose: PipelineDefinition = {
      node: ["a", "b"].map((key) => ({ ...definition.node[0]!, key })),
      edge: [
        { from: "a", to: "b", when: "always", max: null },
        { from: "b", to: "a", when: "always", max: null },
        { from: "a", to: "gone", when: "always", max: null }
      ]
    };

    expect(Object.keys(layout(loose)).sort()).toEqual(["a", "b"]);
  });
});

describe("a node added", () => {
  test("takes its kind's name made unique, holds only what its kind uses and stands where it was put", () => {
    const first = withNode({ nodes: [], edges: [] }, "tool", { x: 10.6, y: 3 });
    const second = withNode(first.draft, "tool", { x: 0, y: 0 }, "Call");

    expect(first.key).toBe("tool");
    expect(second.key).toBe("tool-2");
    expect(first.draft.nodes[0]).toMatchObject({ id: "tool", type: "tool", position: { x: 11, y: 3 }, data: { key: "tool", name: "tool", tool: { namespace: "", name: "", input: {} } } });
    expect(second.draft.nodes[1]!.data.name).toBe("Call");
    expect(withNode({ nodes: [], edges: [] }, "join", { x: 0, y: 0 }).draft.nodes[0]!.data.tool).toBeNull();
  });

  test("makes a key unique among those held", () => {
    expect(uniqueKey("work", ["work", "work-2", "other"])).toBe("work-3");
    expect(uniqueKey("work", [])).toBe("work");
  });

  test("is taken out with every wire to or from it", () => {
    const left = withoutNode(draft(), "implementation");

    expect(left.nodes.map((node) => node.id)).not.toContain("implementation");
    expect(left.edges.some((edge) => edge.source === "implementation" || edge.target === "implementation")).toBe(false);
    expect(left.edges).toHaveLength(5);
  });
});

describe("a key written over", () => {
  test("takes the wires with it, and is refused where its shape is wrong or another node holds it", () => {
    const flow = renameKey(draft(), "implementation", "coding")!;

    expect(flow.nodes.find((node) => node.id === "coding")!.data.key).toBe("coding");
    expect(flow.edges.map((edge) => edge.id)).toContain("verification>fail>coding");
    expect(flow.edges.map((edge) => edge.id)).toContain("coding>always>implementation-review");
    expect(toDefinition(flow).edge.find((edge) => edge.to === "coding" && edge.from === "verification")!.max).toBe(9);
    expect(keyFault(draft(), "implementation", "Bad Key")).toBe("shape");
    expect(keyFault(draft(), "implementation", "")).toBe("shape");
    expect(keyFault(draft(), "implementation", "verification")).toBe("taken");
    expect(keyFault(draft(), "implementation", "implementation")).toBeNull();
    expect(renameKey(draft(), "implementation", "verification")).toBeNull();
    expect(renameKey(draft(), "missing", "fresh")).toBeNull();
  });
});

describe("a node changed", () => {
  test("has its fields written over without touching its key or its place", () => {
    const flow = withChange(draft(), "investigation", { instruction: "new words", agent: "scout" });

    expect(flow.nodes[0]!.data).toMatchObject({ key: "investigation", instruction: "new words", agent: "scout" });
    expect(flow.nodes[0]!.position).toEqual(draft().nodes[0]!.position);
  });

  test("made another kind drops what only the old kind used and moves its wires to a port the new kind has", () => {
    const asTool = withKind(draft(), "verification", "tool");

    expect(asTool.nodes.find((node) => node.id === "verification")!.data.tool).toEqual({ namespace: "", name: "", input: {} });
    expect(asTool.edges.find((edge) => edge.id === "verification>pass>verification-review")!.sourceHandle).toBe("always");
    expect(asTool.edges.find((edge) => edge.id === "verification>fail>implementation")!.data.when).toBe("fail");

    const asWork = withKind(asTool, "investigation-review", "work");
    const gone = asWork.nodes.find((node) => node.id === "investigation-review")!.data;

    expect(gone).toMatchObject({ kind: "work", tool: null, aside: false });
    expect(asWork.nodes.find((node) => node.id === "investigation-review")!.type).toBe("work");
  });
});

describe("a wire drawn", () => {
  const two = (): PipelineDraft => {
    const one = withNode({ nodes: [], edges: [] }, "instruction", { x: 0, y: 0 });
    const next = withNode(one.draft, "check", { x: 300, y: 0 });

    return next.draft;
  };

  test("runs from a port to another node, a fail wire taking the default most", () => {
    const pass = withWire(two(), "check", "pass", "instruction")!;
    const fail = withWire(pass.draft, "check", "fail", "instruction")!;
    const always = withWire(two(), "instruction", "always", "check")!;

    expect(pass.id).toBe("check>pass>instruction");
    expect(pass.draft.edges[0]!.data).toEqual({ when: "pass", max: null });
    expect(fail.draft.edges[1]!.data).toEqual({ when: "fail", max: DEFAULT_MAX });
    expect(always.draft.edges[0]).toMatchObject({ source: "instruction", sourceHandle: "always", targetHandle: INPUT_PORT });
  });

  test("is the one already running that way, and none from a node to itself, a port it has not or a node it has not", () => {
    const first = withWire(two(), "instruction", "always", "check")!;
    const again = withWire(first.draft, "instruction", "always", "check")!;

    expect(again.draft.edges).toHaveLength(1);
    expect(again.id).toBe(first.id);
    expect(withWire(two(), "check", "pass", "check")).toBeNull();
    expect(withWire(two(), "instruction", "pass", "check")).toBeNull();
    expect(withWire(two(), "instruction", "always", "gone")).toBeNull();
    expect(withWire(two(), "gone", "always", "check")).toBeNull();
  });

  test("leads on to another node or leaves another port, keeping its place and, while it fails, its most", () => {
    const flow = draft();
    const moved = withRewire(flow, "verification>fail>implementation", "verification", "fail", "investigation")!;

    expect(moved.id).toBe("verification>fail>investigation");
    expect(moved.draft.edges.map((edge) => edge.id).indexOf(moved.id)).toBe(flow.edges.map((edge) => edge.id).indexOf("verification>fail>implementation"));
    expect(moved.draft.edges.find((edge) => edge.id === moved.id)!.data).toEqual({ when: "fail", max: 9 });

    const passed = withRewire(flow, "verification>fail>implementation", "verification", "pass", "investigation")!;

    expect(passed.draft.edges.find((edge) => edge.id === passed.id)!.data).toEqual({ when: "pass", max: null });
    expect(withRewire(flow, "verification>fail>implementation", "verification", "pass", "verification-review")).toBeNull();
    expect(withRewire(flow, "missing", "verification", "pass", "investigation")).toBeNull();
    expect(withRewire(flow, "verification>fail>implementation", "verification", "fail", "verification")).toBeNull();
  });

  test("gets a most written over, and is taken out alone", () => {
    const flow = withMax(draft(), "verification>fail>implementation", 4);

    expect(flow.edges.find((edge) => edge.id === "verification>fail>implementation")!.data.max).toBe(4);
    expect(withoutWire(flow, "verification>fail>implementation").edges).toHaveLength(8);
    expect(withoutWire(flow, "verification>fail>implementation").nodes).toHaveLength(6);
  });
});
