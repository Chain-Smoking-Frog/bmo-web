import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { computed, defineComponent, h, nextTick, ref, useTemplateRef, watch } from "vue";

import "../../support/render-page";
import { createApp } from "../document-app";
import { consolePresets } from "../../../apps/web/app/domain/preset-editor";

import type { App, Component, PropType } from "vue";
import type { MapEdge, MapNode } from "../../../apps/web/app/domain/research-map";
import type { ResearchPreset } from "../../../apps/web/shared/research";

// The preset editor's dialog (docs/web.md, 「Research screen」, the presets tab): what it opens with, what the map's
// gestures and the fields beside it change, and the one save. It is mounted with the library's controls and the map's
// canvas stood in for.

interface Sent {
  path: string;
  method: string;
  body: ResearchPreset | undefined;
}

const sent: Sent[] = [];
let refused: string | null = null;

const Dialog = ((await import(new URL("../../../apps/web/app/components/ResearchPresetDialog.vue", import.meta.url).pathname)) as { default: Component }).default;

const PRESET: ResearchPreset = {
  name: "preset-a",
  purpose: "a purpose",
  updatedAt: 0,
  map: {
    nodes: [
      { key: "a", ko: "first", en: "first", holds: "one", optional: false },
      { key: "b", ko: "second", en: "second", holds: "two", optional: true }
    ],
    links: [{ from: "b", to: "a", label: "backs" }]
  }
};

// What the canvas was handed, and how the test speaks as it.
let canvas: { nodes: readonly MapNode[]; edges: readonly MapEdge[] };
let gesture: (event: "select" | "connect" | "move", ...values: unknown[]) => void;

const Canvas = defineComponent({
  props: { nodes: { type: Array as PropType<MapNode[]>, required: true }, edges: { type: Array as PropType<MapEdge[]>, required: true } },
  emits: ["select", "connect", "move"],
  setup: (props, { emit }) => {
    canvas = props;
    gesture = (event, ...values) => (emit as (event: string, ...values: unknown[]) => void)(event, ...values);

    return () => h("div");
  }
});
const field = defineComponent({
  props: { error: { type: String, default: undefined } },
  setup: (props, { slots }) => () => h("div", [slots.default?.(), props.error === undefined ? null : h("p", { "data-error": "" }, props.error)])
});
const input = defineComponent({
  props: { modelValue: { type: String, default: "" } },
  emits: ["update:modelValue"],
  setup: (props, { emit }) => () => h("input", { value: props.modelValue, onInput: (event: Event) => emit("update:modelValue", (event.target as HTMLInputElement).value) })
});
const button = defineComponent({
  props: { label: { type: String, default: "" }, disabled: { type: Boolean, default: false } },
  setup: (props) => () => h("button", { disabled: props.disabled || undefined }, props.label)
});

beforeAll(() => {
  GlobalRegistrator.register();
  Object.assign(globalThis, {
    computed,
    ref,
    watch,
    nextTick,
    useTemplateRef,
    useI18n: () => ({ t: (key: string) => key }),
    $fetch: async (path: string, options?: { method?: string; body?: ResearchPreset }) => {
      sent.push({ path, method: options?.method ?? "GET", body: options?.body });
      if (refused !== null) throw { data: { message: refused } };

      return PRESET;
    }
  });
});

afterAll(async () => {
  await GlobalRegistrator.unregister();
});

const settled = async (): Promise<void> => {
  for (let turn = 0; turn < 5; turn += 1) await nextTick();
};

async function opened(preset: ResearchPreset | null): Promise<{ app: App; root: HTMLElement }> {
  const open = ref(false);
  const app = createApp({
    render: () => h(Dialog, { open: open.value, put: consolePresets.put,
        "onUpdate:open": (value: boolean) => (open.value = value), preset, start: PRESET.map, taken: ["preset-a"] })
  });
  const root = document.createElement("div");

  app.config.globalProperties.$t = (key: string) => key;
  app.component("SettingsDialog", defineComponent({ setup: (_, { slots }) => () => h("div", [slots.default?.(), slots.footer?.({ close: () => undefined })]) }));
  app.component("DialogTabs", defineComponent({ setup: (_, { slots }) => () => h("div", [slots.basic?.(), slots.structure?.()]) }));
  app.component("UFormField", field);
  app.component("UInput", input);
  app.component("GrowingTextarea", input);
  app.component("USwitch", defineComponent({ setup: () => () => h("span") }));
  app.component("EmptyState", defineComponent({ setup: () => () => h("p") }));
  app.component("UButton", button);
  app.component("ResearchMapCanvas", Canvas);
  document.body.replaceChildren(root);
  app.mount(root);
  sent.length = 0;
  open.value = true;
  await settled();
  // The reader's first press, past which a change is theirs rather than the form being filled.
  root.dispatchEvent(new Event("pointerdown", { bubbles: true }));

  return { app, root };
}

const marked = (root: HTMLElement, mark: string): HTMLInputElement => root.querySelector<HTMLInputElement>(`[${mark}]`)!;
const held = (root: HTMLElement): boolean => root.querySelector("button[type=submit]")!.hasAttribute("disabled");

async function typed(root: HTMLElement, mark: string, value: string): Promise<void> {
  const element = marked(root, mark);

  element.value = value;
  element.dispatchEvent(new Event("input"));
  await settled();
}

async function gestured(event: "select" | "connect" | "move", ...values: unknown[]): Promise<void> {
  gesture(event, ...values);
  await settled();
}

async function pressed(root: HTMLElement, mark: string): Promise<void> {
  marked(root, mark).dispatchEvent(new Event("click"));
  await settled();
}

async function submitted(root: HTMLElement): Promise<Sent | undefined> {
  root.querySelector("form")!.dispatchEvent(new Event("submit", { cancelable: true }));
  await settled();

  return sent.at(-1);
}

const idOf = (title: string): string => canvas.nodes.find((one) => one.title === title)!.id;
const links = () => canvas.edges.filter((one) => one.kind === "link");

describe("the preset editor", () => {
  test("opens a preset on its map and saves nothing until something changes", async () => {
    const { app, root } = await opened(PRESET);

    expect(canvas.nodes.map((one) => one.title)).toEqual(["first", "second"]);
    expect(links().map((one) => one.label)).toEqual(["backs"]);
    expect(held(root)).toBe(true);
    expect(await submitted(root)).toBeUndefined();
    app.unmount();
  });

  test("saves a node's key, its place and a link drawn, all in one call", async () => {
    const { app, root } = await opened(PRESET);
    const first = idOf("first");

    await gestured("select", first);
    await typed(root, "data-node-key", "renamed");
    await gestured("move", first, 12, 34);
    await gestured("connect", first, idOf("second"));
    await typed(root, "data-link-label", "answers");

    const call = await submitted(root);

    expect(call).toMatchObject({ path: "/api/research/presets/preset-a", method: "PUT" });
    expect(call!.body!.map.nodes[0]).toMatchObject({ key: "renamed", x: 12, y: 34 });
    expect(call!.body!.map.links).toEqual([{ from: "b", to: "renamed", label: "backs" }, { from: "renamed", to: "b", label: "answers" }]);
    expect(sent).toHaveLength(1);
    app.unmount();
  });

  test("takes a node out with its links", async () => {
    const { app, root } = await opened(PRESET);

    await gestured("select", idOf("second"));
    await pressed(root, "data-node-delete");

    expect((await submitted(root))!.body!.map).toMatchObject({ nodes: [{ key: "a" }], links: [] });
    app.unmount();
  });

  test("holds the save while a node added is not filled, and says why a key cannot stand", async () => {
    const { app, root } = await opened(PRESET);

    await pressed(root, "data-node-add");
    expect(canvas.nodes.at(-1)!.tone).toBe("faulty");
    expect(held(root)).toBe(true);

    await typed(root, "data-node-key", "a");
    expect(root.querySelector("[data-error]")?.textContent).toBe("research.error.node_key_taken");
    app.unmount();
  });

  test("opens a new preset with the map it is handed, and takes no name already held", async () => {
    const { app, root } = await opened(null);

    expect(canvas.nodes.map((one) => one.title)).toEqual(["first", "second"]);
    await typed(root, "data-preset-name", "preset-a");
    expect(held(root)).toBe(true);

    await typed(root, "data-preset-name", "preset-b");
    expect(await submitted(root)).toMatchObject({ path: "/api/research/presets/preset-b", method: "PUT" });
    app.unmount();
  });

  test("keeps what was written where the unit refuses, and says its sentence", async () => {
    refused = "the unit's sentence";

    const { app, root } = await opened(null);

    await typed(root, "data-preset-name", "preset-b");
    await submitted(root);
    expect(root.querySelector("[role=alert]")?.textContent).toBe("the unit's sentence");
    expect(marked(root, "data-preset-name").value).toBe("preset-b");
    app.unmount();
    refused = null;
  });
});
