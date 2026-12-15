import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { computed, defineComponent, h, nextTick, ref, watch } from "vue";

import "../../support/render-page";
import { createApp } from "../document-app";

import type { Component } from "vue";
import type { FlowEdge, FlowNode } from "../../../apps/web/app/domain/pipeline-graph";
import type { PipelineChoices, PipelineNode, PipelineNodeKind } from "../../../apps/web/shared/agency";
import type { ProviderModelsView, ProviderView } from "../../../apps/web/shared/axes";

// The node panel and the wire panel of the pipeline screen (docs/web.md, 「Pipeline screen」): which fields a kind of
// node shows, what each change is told to the screen as, and what a field refuses to tell it. The library's controls
// are stood in for by plain elements.

type Emitted = [event: string, ...values: unknown[]];

const NodePanel = ((await import(new URL("../../../apps/web/app/components/PipelineNodePanel.vue", import.meta.url).pathname)) as { default: Component }).default;
const EdgePanel = ((await import(new URL("../../../apps/web/app/components/PipelineEdgePanel.vue", import.meta.url).pathname)) as { default: Component }).default;
const { newNode, withNode } = await import("../../../apps/web/app/domain/pipeline-graph");

const translate = (key: string, params?: Record<string, unknown>): string => (params === undefined ? key : `${key}${JSON.stringify(params)}`);

const CHOICES: PipelineChoices = {
  roles: [
    { name: "scout", label: "Scout" },
    { name: "coder", label: "Coder" }
  ],
  agents: [
    { name: "agent-one", label: "Agent one" },
    { name: "agent-two", label: "Agent two" }
  ]
};

const provider = (name: string, registered = false): ProviderView => ({ name, label: name.toUpperCase(), registered }) as ProviderView;
const PROVIDERS = [provider("alpha"), provider("beta")];
const MODELS: ProviderModelsView = {
  provider: "alpha",
  models: [
    { id: "m-1", efforts: ["low", "high"], inService: true, thinking: null, answerTokens: null },
    { id: "m-2", efforts: [], inService: true, thinking: null, answerTokens: null }
  ]
} as ProviderModelsView;

const field = defineComponent({
  props: { error: { type: String, default: undefined } },
  setup: (props, { slots }) => () => h("div", [slots.default?.(), props.error === undefined ? null : h("p", { "data-error": "" }, props.error)])
});
const input = (tag: "input" | "textarea") =>
  defineComponent({
    props: { modelValue: { type: [String, Number], default: "" }, disabled: { type: Boolean, default: false } },
    emits: ["update:modelValue"],
    // As the library's input does, a field of type number hands on a number wherever what is written reads as one.
    setup: (props, { emit, attrs }) => () =>
      h(tag, {
        value: props.modelValue,
        disabled: props.disabled || undefined,
        onInput: (event: Event) => {
          const text = (event.target as HTMLInputElement).value;
          const number = Number.parseFloat(text);

          emit("update:modelValue", attrs.type === "number" && !Number.isNaN(number) ? number : text);
        }
      })
  });
const select = defineComponent({
  props: { modelValue: { type: String, default: "" }, items: { type: Array, default: () => [] }, disabled: { type: Boolean, default: false } },
  emits: ["update:modelValue"],
  setup: (props, { emit }) => () =>
    h(
      "select",
      { value: props.modelValue, disabled: props.disabled || undefined, onChange: (event: Event) => emit("update:modelValue", (event.target as HTMLSelectElement).value) },
      (props.items as { value: string; label: string }[]).map((one) => h("option", { value: one.value }, one.label))
    )
});
const toggle = defineComponent({
  props: { modelValue: { type: Boolean, default: false }, disabled: { type: Boolean, default: false } },
  emits: ["update:modelValue"],
  setup: (props, { emit }) => () => h("input", { type: "checkbox", checked: props.modelValue, disabled: props.disabled || undefined, onChange: (event: Event) => emit("update:modelValue", (event.target as HTMLInputElement).checked) })
});
const button = defineComponent({ props: { label: { type: String, default: "" } }, setup: (props) => () => h("button", { type: "button" }, props.label) });

beforeAll(() => {
  GlobalRegistrator.register();
  Object.assign(globalThis, { computed, ref, watch, useI18n: () => ({ t: translate as never }) });
});

afterAll(async () => {
  await GlobalRegistrator.unregister();
});

const settled = async (): Promise<void> => {
  for (let turn = 0; turn < 5; turn += 1) await nextTick();
};

function mount(panel: Component, props: Record<string, unknown>): { root: HTMLElement; told: Emitted[] } {
  const told: Emitted[] = [];
  const root = document.createElement("div");
  const listeners = Object.fromEntries(
    ["change", "kind", "rename", "remove", "models", "max", "target"].map((event) => [`on${event[0]!.toUpperCase()}${event.slice(1)}`, (...values: unknown[]) => told.push([event, ...values])])
  );
  const app = createApp({ render: () => h(panel, { ...props, ...listeners }) });

  app.config.globalProperties.$t = translate as never;
  app.component("UFormField", field);
  app.component("UInput", input("input"));
  app.component("GrowingTextarea", input("textarea"));
  app.component("ChoiceSelect", select);
  app.component("USwitch", toggle);
  app.component("UButton", button);
  document.body.replaceChildren(root);
  app.mount(root);

  return { root, told };
}

const nodeProps = (node: PipelineNode, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  node,
  editable: true,
  choices: CHOICES,
  providers: PROVIDERS,
  models: null,
  modelsReading: false,
  keyFault: (key: string) => (key === "taken" ? "taken" : /^[a-z0-9-]+$/.test(key) ? null : "shape"),
  ...extra
});

const marked = <T extends HTMLElement>(root: HTMLElement, mark: string): T | null => root.querySelector<T>(`[${mark}]`);

async function written(root: HTMLElement, mark: string, value: string): Promise<void> {
  const element = marked<HTMLInputElement>(root, mark)!;

  element.value = value;
  element.dispatchEvent(new Event("input"));
  await settled();
}

async function chosen(root: HTMLElement, mark: string, value: string): Promise<void> {
  const element = marked<HTMLSelectElement>(root, mark)!;

  element.value = value;
  element.dispatchEvent(new Event("change"));
  await settled();
}

async function switched(root: HTMLElement, mark: string, value: boolean): Promise<void> {
  const element = marked<HTMLInputElement>(root, mark)!;

  element.checked = value;
  element.dispatchEvent(new Event("change"));
  await settled();
}

const nodeOf = (kind: PipelineNodeKind, change: Partial<PipelineNode> = {}): PipelineNode => ({ ...newNode(kind, kind), ...change });
const present = (root: HTMLElement): string[] =>
  ["name", "kind", "key", "instruction", "role", "source", "seat", "tool-namespace", "tool-name", "tool-input", "repeat", "commits", "aside", "delete"].filter((mark) => {
    const marks: Record<string, string> = { "tool-namespace": "data-tool-namespace", "tool-name": "data-tool-name", "tool-input": "data-tool-input" };

    return marked(root, marks[mark] ?? `data-node-${mark}`) !== null;
  });

describe("the node panel", () => {
  test("shows a kind of node the fields it uses and no others", async () => {
    const shown = (kind: PipelineNodeKind): string[] => present(mount(NodePanel, nodeProps(nodeOf(kind))).root);

    expect(shown("work")).toEqual(["name", "kind", "key", "instruction", "role", "source", "repeat", "commits", "delete"]);
    expect(shown("instruction")).toEqual(["name", "kind", "key", "instruction", "role", "source", "repeat", "commits", "delete"]);
    expect(shown("check")).toEqual(["name", "kind", "key", "instruction", "role", "source", "repeat", "delete"]);
    expect(shown("review")).toEqual(["name", "kind", "key", "instruction", "aside", "delete"]);
    expect(shown("tool")).toEqual(["name", "kind", "key", "tool-namespace", "tool-name", "tool-input", "repeat", "delete"]);
    expect(shown("join")).toEqual(["name", "kind", "key", "delete"]);
  });

  test("tells a name, a kind, the words, the role and the switches as they are changed", async () => {
    const { root, told } = mount(NodePanel, nodeProps(nodeOf("work")));

    await written(root, "data-node-name", "Scout work");
    await chosen(root, "data-node-kind", "check");
    await written(root, "data-node-instruction", "look about");
    await chosen(root, "data-node-role", "coder");
    await chosen(root, "data-node-role", ":none");
    await switched(root, "data-node-repeat", true);
    await switched(root, "data-node-commits", true);

    expect(told).toEqual([
      ["change", { name: "Scout work" }],
      ["kind", "check"],
      ["change", { instruction: "look about" }],
      ["change", { agent: "coder" }],
      ["change", { agent: "" }],
      ["change", { repeat: "parts" }],
      ["change", { commits: true }]
    ]);
  });

  test("tells a key written over only once it can stand, and says why it cannot", async () => {
    const { root, told } = mount(NodePanel, nodeProps(nodeOf("work", { key: "first" })));

    await written(root, "data-node-key", "Bad Key");
    expect(root.querySelector("[data-error]")!.textContent).toBe("pipelines.error.key_shape");

    await written(root, "data-node-key", "taken");
    expect(root.querySelector("[data-error]")!.textContent).toBe("pipelines.error.key_taken");

    await written(root, "data-node-key", "second");
    expect(root.querySelector("[data-error]")).toBeNull();
    expect(told).toEqual([["rename", "second"]]);
  });

  test("makes the agent a seat or one declared in the node, never both", async () => {
    const { root, told } = mount(NodePanel, nodeProps(nodeOf("work")));

    await chosen(root, "data-node-source", "seat");
    await chosen(root, "data-node-source", "declare");
    await chosen(root, "data-node-source", "none");

    expect(told).toEqual([
      ["change", { seat: "agent-one", declare: null }],
      ["change", { seat: null, declare: { prompt: "", provider: "", model: "", effort: null } }],
      ["change", { seat: null, declare: null }]
    ]);
  });

  test("offers the agents of the deployment for a seat and tells the one chosen", async () => {
    const { root, told } = mount(NodePanel, nodeProps(nodeOf("work", { seat: "agent-one" })));

    expect([...marked(root, "data-node-seat")!.querySelectorAll("option")].map((one) => one.getAttribute("value"))).toEqual(["agent-one", "agent-two"]);
    expect(marked(root, "data-declare-prompt")).toBeNull();

    await chosen(root, "data-node-seat", "agent-two");

    expect(told).toEqual([["change", { seat: "agent-two" }]]);
  });

  test("declares an agent: its words, a provider whose models are then asked for, a model and an effort the model takes", async () => {
    const declare = { prompt: "be brief", provider: "alpha", model: "m-1", effort: null };
    const { root, told } = mount(NodePanel, nodeProps(nodeOf("work", { declare }), { models: MODELS }));

    expect(told).toEqual([["models", "alpha"]]);
    expect([...marked(root, "data-declare-model")!.querySelectorAll("option")].map((one) => one.getAttribute("value"))).toEqual(["m-1", "m-2"]);
    expect([...marked(root, "data-declare-effort")!.querySelectorAll("option")].map((one) => one.getAttribute("value"))).toEqual([":none", "low", "high"]);

    told.length = 0;
    await written(root, "data-declare-prompt", "be long");
    await chosen(root, "data-declare-model", "m-2");
    await chosen(root, "data-declare-effort", "high");
    await chosen(root, "data-declare-effort", ":none");
    await chosen(root, "data-declare-provider", "beta");

    expect(told).toEqual([
      ["change", { declare: { ...declare, prompt: "be long" } }],
      ["change", { declare: { ...declare, model: "m-2" } }],
      ["change", { declare: { ...declare, effort: "high" } }],
      ["change", { declare: { ...declare, effort: null } }],
      ["change", { declare: { ...declare, provider: "beta", model: "", effort: null } }],
      ["models", "beta"]
    ]);
  });

  test("shows no effort where the model names none, and no model before a provider is chosen", async () => {
    const declare = { prompt: "", provider: "alpha", model: "m-2", effort: null };

    expect(marked(mount(NodePanel, nodeProps(nodeOf("work", { declare }), { models: MODELS })).root, "data-declare-effort")).toBeNull();

    const { root } = mount(NodePanel, nodeProps(nodeOf("work", { declare: { ...declare, provider: "", model: "" } })));

    expect(marked(root, "data-declare-model")!.hasAttribute("disabled")).toBe(true);
  });

  test("tells a tool node's namespace and name, and its input once it reads as a JSON object", async () => {
    const tool = { namespace: "bmo", name: "check", input: { a: 1 } };
    const { root, told } = mount(NodePanel, nodeProps(nodeOf("tool", { tool })));

    expect(marked<HTMLTextAreaElement>(root, "data-tool-input")!.value).toBe(JSON.stringify({ a: 1 }, null, 2));

    await written(root, "data-tool-namespace", "other");
    await written(root, "data-tool-name", "run");
    await written(root, "data-tool-input", "{ broken");
    expect(root.querySelector("[data-error]")!.textContent).toBe("pipelines.error.input_json");

    await written(root, "data-tool-input", "[1]");
    expect(root.querySelector("[data-error]")!.textContent).toBe("pipelines.error.input_json");

    await written(root, "data-tool-input", '{"b": [2]}');
    expect(root.querySelector("[data-error]")).toBeNull();

    expect(told).toEqual([
      ["change", { tool: { ...tool, namespace: "other" } }],
      ["change", { tool: { ...tool, name: "run" } }],
      ["change", { tool: { ...tool, input: { b: [2] } } }]
    ]);
  });

  test("changes nothing of a pipeline that is only read", async () => {
    const { root } = mount(NodePanel, nodeProps(nodeOf("work"), { editable: false }));

    for (const mark of ["data-node-name", "data-node-kind", "data-node-key", "data-node-instruction", "data-node-role", "data-node-source", "data-node-repeat", "data-node-commits"]) {
      expect(marked(root, mark)!.hasAttribute("disabled")).toBe(true);
    }

    expect(marked(root, "data-node-delete")).toBeNull();
  });

  test("tells a node's removal", async () => {
    const { root, told } = mount(NodePanel, nodeProps(nodeOf("join")));

    marked(root, "data-node-delete")!.dispatchEvent(new Event("click"));

    expect(told).toEqual([["remove"]]);
  });
});

describe("the wire panel", () => {
  const draft = withNode(withNode({ nodes: [], edges: [] }, "check", { x: 0, y: 0 }, "Check one").draft, "work", { x: 0, y: 100 }, "Work one").draft;
  const edge = (when: "pass" | "fail" | "always", max: number | null): FlowEdge => ({
    id: `check>${when}>work`,
    source: "check",
    target: "work",
    sourceHandle: when,
    targetHandle: "in",
    data: { when, max }
  });
  const panel = (wire: FlowEdge, editable = true, nodes: readonly FlowNode[] = draft.nodes) => mount(EdgePanel, { edge: wire, nodes, editable });

  test("tells where a wire leaves and leads and the condition it is taken on", async () => {
    const { root } = panel(edge("pass", null));

    expect(marked(root, "data-edge-ends")!.textContent).toBe(`pipelines.label.edge_ends${JSON.stringify({ from: "Check one", to: "Work one" })}`);
    expect(marked(root, "data-edge-condition")!.textContent).toBe("pipelines.label.port_pass");
    expect(marked(root, "data-edge-max")).toBeNull();
  });

  test("asks the most times a fail wire is taken, and tells a whole number of one or more alone", async () => {
    const { root, told } = panel(edge("fail", 3));

    expect(marked<HTMLInputElement>(root, "data-edge-max")!.value).toBe("3");

    for (const bad of ["", "0", "-2", "1.5", "many"]) {
      await written(root, "data-edge-max", bad);
      expect(root.querySelector("[data-error]")!.textContent).toBe("pipelines.error.max_whole");
    }

    expect(told).toEqual([]);

    await written(root, "data-edge-max", "7");

    expect(root.querySelector("[data-error]")).toBeNull();
    expect(told).toEqual([["max", 7]]);
  });

  test("offers every node but the one it leaves to lead to, and tells the one chosen", async () => {
    const more = withNode(draft, "join", { x: 0, y: 200 }, "Join one").draft;
    const { root, told } = panel(edge("pass", null), true, more.nodes);

    expect([...marked(root, "data-edge-target")!.querySelectorAll("option")].map((one) => one.getAttribute("value"))).toEqual(["work", "join"]);

    await chosen(root, "data-edge-target", "join");

    expect(told).toEqual([["target", "join"]]);
  });

  test("names a review's failing wire as sending back, and tells its removal", async () => {
    const nodes = withNode(withNode({ nodes: [], edges: [] }, "review", { x: 0, y: 0 }).draft, "work", { x: 0, y: 100 }).draft.nodes;
    const { root, told } = panel({ id: "review>fail>work", source: "review", target: "work", sourceHandle: "fail", targetHandle: "in", data: { when: "fail", max: 10 } }, true, nodes);

    expect(marked(root, "data-edge-condition")!.textContent).toBe("pipelines.label.port_send_back");

    marked(root, "data-edge-delete")!.dispatchEvent(new Event("click"));

    expect(told).toEqual([["remove"]]);
  });

  test("changes nothing of a pipeline that is only read", async () => {
    const { root } = panel(edge("fail", 3), false);

    expect(marked(root, "data-edge-max")!.hasAttribute("disabled")).toBe(true);
    expect(marked(root, "data-edge-target")!.hasAttribute("disabled")).toBe(true);
    expect(marked(root, "data-edge-delete")).toBeNull();
  });
});
