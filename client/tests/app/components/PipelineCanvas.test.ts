import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { computed, defineComponent, h, nextTick, ref, useId, useTemplateRef } from "vue";

import "../../support/render-page";
import { createApp } from "../document-app";

import type { App, Component } from "vue";
import type { PipelineDefinition } from "../../../apps/web/shared/agency";
import type { PipelineDraft, PipelineSelection } from "../../../apps/web/app/domain/pipeline-graph";

// The pipeline canvas (docs/web.md, 「Pipeline screen」): what it draws of a draft, the gestures it tells the screen of
// and the palette that adds a node. The graph library is stood in for by a component that draws the slots it is given
// and speaks as the library does, so what is checked is the canvas's own part.

type Emitted = [event: string, ...values: unknown[]];

const narrow = ref(false);
const connectionClickStartHandle = ref<unknown>(null);
let flow: { props: Record<string, unknown>; say: (event: string, ...values: unknown[]) => void };

const VueFlow = defineComponent({
  props: ["nodes", "edges", "nodesDraggable", "nodesConnectable", "edgesUpdatable", "connectOnClick"],
  emits: ["connect", "edgeUpdate", "nodeDragStop", "edgeClick", "paneClick"],
  setup: (props, { slots, emit }) => {
    flow = { props, say: (event, ...values) => (emit as (event: string, ...values: unknown[]) => void)(event, ...values) };

    return () =>
      h("div", [
        ...props.nodes.map((node: { id: string; type: string; data: unknown }) => h("div", { key: node.id }, slots[`node-${node.type}`]?.({ id: node.id, data: node.data }))),
        ...props.edges.map((edge: Record<string, unknown>) => h("div", { key: edge.id as string }, slots["edge-wire"]?.({ ...edge, sourceX: 0, sourceY: 0, targetX: 10, targetY: 10, sourcePosition: "right", targetPosition: "left" })))
      ]);
  }
});

const Handle = defineComponent({
  props: ["type", "id", "position", "connectableStart"],
  setup: (props, { attrs }) => () => h("span", { ...attrs, "data-handle": props.type, "data-handle-id": props.id })
});

const BaseEdge = defineComponent({
  props: ["id", "path", "label", "labelX", "labelY", "markerEnd", "interactionWidth"],
  setup: (props, { attrs }) => () => h("path", { ...attrs, "data-wire": props.id, "data-label": props.label })
});

mock.module("@vue-flow/core", () => ({
  BaseEdge,
  Handle,
  MarkerType: { ArrowClosed: "arrowclosed" },
  Position: { Left: "left", Right: "right" },
  VueFlow,
  getBezierPath: () => ["M0,0", 5, 5],
  useVueFlow: () => ({
    connectionStartHandle: ref(null),
    connectionClickStartHandle,
    viewport: ref({ zoom: 1 }),
    fitView: async () => true,
    setCenter: async () => true,
    screenToFlowCoordinate: (point: { x: number; y: number }) => ({ x: point.x, y: point.y }),
    onNodesInitialized: () => undefined
  })
}));
mock.module("@vue-flow/core/dist/style.css", () => ({}));
mock.module("bmo-ui/app/domain/screen", () => ({ useNarrow: () => narrow }));

const Canvas = ((await import(new URL("../../../apps/web/app/components/PipelineCanvas.vue", import.meta.url).pathname)) as { default: Component }).default;
const Palette = ((await import(new URL("../../../apps/web/app/components/PipelinePalette.vue", import.meta.url).pathname)) as { default: Component }).default;
const { toFlow } = await import("../../../apps/web/app/domain/pipeline-graph");

const DEFINITION: PipelineDefinition = {
  node: [
    { key: "scout", name: "Scout", kind: "work", agent: "scout", instruction: "look", tool: null, repeat: null, commits: false, seat: null, declare: null, aside: false },
    { key: "check-one", name: "Check one", kind: "check", agent: "verifier", instruction: "check", tool: null, repeat: null, commits: false, seat: null, declare: null, aside: false },
    { key: "review-one", name: "Review one", kind: "review", agent: "", instruction: "judge", tool: null, repeat: null, commits: false, seat: null, declare: null, aside: false }
  ],
  edge: [
    { from: "scout", to: "check-one", when: "always", max: null },
    { from: "check-one", to: "review-one", when: "pass", max: null },
    { from: "check-one", to: "scout", when: "fail", max: 3 }
  ]
};

beforeAll(() => {
  GlobalRegistrator.register();
  Object.assign(globalThis, {
    computed,
    ref,
    useId,
    useTemplateRef,
    useI18n: () => ({ t: translate as never })
  });
});

afterAll(async () => {
  await GlobalRegistrator.unregister();
});

const translate = (key: string, params?: Record<string, unknown>): string => (params === undefined ? key : `${key}${JSON.stringify(params)}`);

async function mounted(options: { draft?: PipelineDraft; editable?: boolean; selected?: PipelineSelection | null; faults?: { nodes: string[]; edges: string[] } } = {}): Promise<{ app: App; root: HTMLElement; told: Emitted[] }> {
  const told: Emitted[] = [];
  const root = document.createElement("div");
  const app = createApp({
    render: () =>
      h(Canvas, {
        draft: options.draft ?? toFlow(DEFINITION, {}),
        editable: options.editable ?? true,
        selected: options.selected ?? null,
        faults: options.faults ?? { nodes: [], edges: [] },
        onSelect: (...values: unknown[]) => told.push(["select", ...values]),
        onAdd: (...values: unknown[]) => told.push(["add", ...values]),
        onMove: (...values: unknown[]) => told.push(["move", ...values]),
        onConnect: (...values: unknown[]) => told.push(["connect", ...values]),
        onRewire: (...values: unknown[]) => told.push(["rewire", ...values])
      })
  });

  app.config.globalProperties.$t = translate as never;
  app.component("PipelinePalette", Palette);
  app.component("UIcon", defineComponent({ props: ["name"], setup: (props) => () => h("i", { "data-icon": props.name }) }));
  app.component("UButton", defineComponent({ props: ["label"], setup: (props) => () => h("button", { type: "button" }, props.label) }));
  app.component(
    "UDrawer",
    defineComponent({ props: ["open"], emits: ["update:open"], setup: (props, { slots }) => () => (props.open ? h("div", { "data-drawer": "" }, slots.body?.()) : null) })
  );
  document.body.replaceChildren(root);
  app.mount(root);
  await settled();

  return { app, root, told };
}

const settled = async (): Promise<void> => {
  for (let turn = 0; turn < 5; turn += 1) await nextTick();
};

const card = (root: HTMLElement, key: string): HTMLElement => root.querySelector<HTMLElement>(`[data-pipeline-node="${key}"]`)!;
const wire = (root: HTMLElement, id: string): HTMLElement => root.querySelector<HTMLElement>(`[data-wire="${id}"]`)!;
const outputs = (root: HTMLElement, key: string): string[] => [...card(root, key).querySelectorAll("[data-handle=source]")].map((one) => one.getAttribute("data-handle-id")!);

describe("the pipeline canvas", () => {
  test("draws a card to each node by its kind, with the one input port and the output ports its kind offers", async () => {
    const { root } = await mounted();

    expect(card(root, "scout").getAttribute("data-kind")).toBe("work");
    expect(card(root, "scout").textContent).toContain("Scout");
    expect(card(root, "scout").querySelector("[data-icon]")!.getAttribute("data-icon")).toBe("i-material-symbols-smart-toy-outline");

    for (const key of ["scout", "check-one", "review-one"]) {
      const inputs = [...card(root, key).querySelectorAll("[data-handle=target]")];

      expect(inputs.map((one) => one.getAttribute("data-handle-id"))).toEqual(["in"]);
    }

    expect(outputs(root, "scout")).toEqual(["always"]);
    expect(outputs(root, "check-one")).toEqual(["pass", "fail"]);
    expect(outputs(root, "review-one")).toEqual(["pass", "fail"]);
  });

  test("names the ports of a check and a review, and a review's failing one as sending back", async () => {
    const { root } = await mounted();
    const words = (key: string): string[] => [...card(root, key).querySelectorAll("[data-pipeline-port-label]")].map((one) => one.textContent!.trim());

    expect(words("scout")).toEqual([]);
    expect(words("check-one")).toEqual(["pipelines.label.port_pass", "pipelines.label.port_fail"]);
    expect(words("review-one")).toEqual(["pipelines.label.port_pass", "pipelines.label.port_send_back"]);
  });

  test("draws the wires as the draft holds them, a fail wire telling its most and a plain one nothing", async () => {
    const { root } = await mounted();
    const edges = flow.props.edges as { id: string; source: string; target: string; sourceHandle: string; targetHandle: string }[];

    expect(edges.map((edge) => [edge.id, edge.sourceHandle, edge.targetHandle])).toEqual([
      ["scout>always>check-one", "always", "in"],
      ["check-one>pass>review-one", "pass", "in"],
      ["check-one>fail>scout", "fail", "in"]
    ]);
    expect(wire(root, "scout>always>check-one").getAttribute("data-label")).toBe("");
    expect(wire(root, "check-one>pass>review-one").getAttribute("data-label")).toBe("pipelines.label.port_pass");
    expect(wire(root, "check-one>fail>scout").getAttribute("data-label")).toBe(`pipelines.label.wire_max${JSON.stringify({ when: "pipelines.label.port_fail", max: 3 })}`);
  });

  test("marks the nodes and the wires a refusal named, and the one chosen", async () => {
    const { root } = await mounted({
      faults: { nodes: ["check-one"], edges: ["check-one>fail>scout"] },
      selected: { kind: "edge", id: "scout>always>check-one" }
    });

    expect(card(root, "check-one").hasAttribute("data-fault")).toBe(true);
    expect(card(root, "check-one").querySelector("[data-pipeline-fault]")).not.toBeNull();
    expect(card(root, "scout").hasAttribute("data-fault")).toBe(false);
    expect(wire(root, "check-one>fail>scout").classList.contains("wire-fault")).toBe(true);
    expect(wire(root, "scout>always>check-one").classList.contains("wire-chosen")).toBe(true);
    expect(wire(root, "scout>always>check-one").classList.contains("wire-fault")).toBe(false);
  });

  test("tells the screen of a card pressed, a wire pressed and the empty canvas pressed", async () => {
    const { root, told } = await mounted({ selected: { kind: "node", id: "scout" } });

    expect(card(root, "scout").querySelector("[data-pipeline-card]")!.getAttribute("aria-pressed")).toBe("true");
    expect(card(root, "check-one").querySelector("[data-pipeline-card]")!.getAttribute("aria-pressed")).not.toBe("true");

    card(root, "check-one").querySelector("[data-pipeline-card]")!.dispatchEvent(new Event("click"));
    flow.say("edgeClick", { edge: { id: "check-one>fail>scout" } });

    connectionClickStartHandle.value = { nodeId: "scout" };
    flow.say("paneClick");
    await settled();

    expect(told).toEqual([
      ["select", { kind: "node", id: "check-one" }],
      ["select", { kind: "edge", id: "check-one>fail>scout" }],
      ["select", null]
    ]);
    expect(connectionClickStartHandle.value).toBeNull();
  });

  test("tells the screen of a wire drawn from a port, of a wire's end put elsewhere and of a node moved", async () => {
    const { told } = await mounted();

    flow.say("connect", { source: "scout", sourceHandle: "always", target: "review-one", targetHandle: "in" });
    flow.say("edgeUpdate", { edge: { id: "check-one>pass>review-one" }, connection: { source: "check-one", sourceHandle: "pass", target: "scout", targetHandle: "in" } });
    flow.say("nodeDragStop", { node: { id: "scout", position: { x: 10.4, y: 20.6 } } });
    await settled();

    expect(told).toEqual([
      ["connect", "scout", "always", "review-one"],
      ["rewire", "check-one>pass>review-one", "check-one", "pass", "scout"],
      ["move", "scout", 10, 21]
    ]);
  });

  test("adds a node from the palette at the middle of what is in view, past one already standing there", async () => {
    const draft = toFlow(DEFINITION, { scout: { x: 0, y: 0 }, "check-one": { x: 200, y: 114 }, "review-one": { x: 900, y: 900 } });
    const { root, told } = await mounted({ draft });
    const original = HTMLElement.prototype.getBoundingClientRect;

    HTMLElement.prototype.getBoundingClientRect = () => ({ left: 100, top: 50, width: 400, height: 200, right: 500, bottom: 250, x: 100, y: 50, toJSON: () => ({}) });

    try {
      root.querySelector<HTMLElement>('[data-palette-kind="instruction"]')!.dispatchEvent(new Event("click"));
      await settled();
    } finally {
      HTMLElement.prototype.getBoundingClientRect = original;
    }

    // The view's middle is (300, 150) and a card is 200 by 72, so its place is (200, 114), which a card holds.
    expect(told).toEqual([["add", "instruction", { x: 224, y: 138 }]]);
  });

  test("lists every kind of node in the palette", async () => {
    const { root } = await mounted();

    expect([...root.querySelectorAll("[data-palette-kind]")].map((one) => one.getAttribute("data-palette-kind"))).toEqual(["work", "instruction", "tool", "review", "check", "join"]);
  });

  test("adds the node a palette entry is dropped with, where it is dropped", async () => {
    const { root, told } = await mounted();
    const stage = root.querySelector<HTMLElement>(".pipeline-canvas")!;
    const drop = (kind: string): void => {
      const event = new Event("drop", { cancelable: true });

      Object.assign(event, { clientX: 500, clientY: 400, dataTransfer: { getData: () => kind } });
      stage.dispatchEvent(event);
    };

    drop("join");
    drop("nothing");
    await settled();

    expect(told).toEqual([["add", "join", { x: 400, y: 364 }]]);
  });

  test("gives a pipeline that is only read no palette, no drawing and no moving", async () => {
    const { root } = await mounted({ editable: false });

    expect(root.querySelector("[data-pipeline-palette-list]")).toBeNull();
    expect(flow.props.nodesDraggable).toBe(false);
    expect(flow.props.nodesConnectable).toBe(false);
    expect(flow.props.edgesUpdatable).toBe(false);
    expect(flow.props.connectOnClick).toBe(false);
  });

  test("keeps the palette in a drawer on a narrow screen, opened by one button and closed once a node is added", async () => {
    narrow.value = true;

    try {
      const { root, told } = await mounted();

      expect(root.querySelector("[data-pipeline-palette-list]")).toBeNull();

      root.querySelector<HTMLElement>("[data-pipeline-palette-open]")!.dispatchEvent(new Event("click"));
      await settled();
      expect(root.querySelector("[data-drawer] [data-pipeline-palette-list]")).not.toBeNull();

      root.querySelector<HTMLElement>('[data-palette-kind="tool"]')!.dispatchEvent(new Event("click"));
      await settled();

      expect(told.map((one) => [one[0], one[1]])).toEqual([["add", "tool"]]);
      expect(root.querySelector("[data-drawer]")).toBeNull();
    } finally {
      narrow.value = false;
    }
  });
});
