import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import * as vue from "vue";
import { createMemoryHistory, createRouter } from "vue-router";

import "../../support/render-page";
import { createApp } from "../document-app";

const { defineComponent, h, nextTick, ref, shallowRef } = vue;

import type { App, Component } from "vue";
import type { PipelineEditorApi } from "../../../apps/web/app/domain/pipeline-editor";
import type { PresetEditorApi } from "../../../apps/web/app/domain/preset-editor";

// What the lent editors offer (docs/web.md, 「Lent editors」): an owner's own item is changed and a shared one is not,
// and a reader who may not edit changes nothing. They are mounted with the library's controls stood in for.

// The question asked before a removal stands on Nuxt's own modules, and no test here removes anything.
mock.module(new URL("../../../apps/web/app/domain/confirm.ts", import.meta.url).pathname, () => ({ useConfirm: () => async () => false }));

const Editor = ((await import(new URL("../../../apps/web/app/components/PipelineEditor.vue", import.meta.url).pathname)) as { default: Component }).default;
const Presets = ((await import(new URL("../../../apps/web/app/components/ResearchPresets.vue", import.meta.url).pathname)) as { default: Component }).default;

const node = { key: "a", name: "a", kind: "work" as const, agent: "coder", instruction: "", tool: null, repeat: null, commits: false, seat: null, declare: null, aside: false };
const listed = (name: string) => ({ name, version: 1 });
const preset = (name: string) => ({ name, purpose: name, updatedAt: 0, map: { nodes: [], links: [] } });

const pipelines = (): PipelineEditorApi => ({
  list: async () => ({ default: null, pipelines: [listed("own")], shared: [listed("common")] }),
  read: async (name) => ({ name, version: 1, default: false, shared: name === "common", versions: [{ version: 1, writtenBy: "tester", writtenAt: 0 }], node: [node], edge: [] }),
  create: async () => Promise.reject(new Error("unused")),
  change: async () => Promise.reject(new Error("unused")),
  remove: async () => undefined,
  setDefault: async () => undefined,
  choices: async () => ({ roles: [], agents: [] })
});

const presets = (): PresetEditorApi => ({
  list: async () => ({ default: null, presets: [preset("own")], shared: [preset("common")] }),
  put: async () => undefined,
  remove: async () => undefined
});

beforeAll(() => {
  GlobalRegistrator.register();

  const states = new Map<string, unknown>();

  // What Nuxt imports into a component and the modules it reads.
  Object.assign(globalThis, {
    ...vue,
    useRuntimeConfig: () => ({ app: { baseURL: "/" } }),
    // The live stream the read failure listens on, which says nothing here.
    EventSource: class {
      addEventListener(): void {}
      close(): void {}
    },
    useId: () => "one",
    useState: (key: string, initial: () => unknown) => {
      if (!states.has(key)) states.set(key, ref(initial()));

      return states.get(key);
    },
    useI18n: () => ({ t: (key: string) => key }),
    useFetch: () => ({ data: ref(null), error: ref(null), status: ref("success"), refresh: async () => undefined }),
    useAsyncData: (_: string, read: () => Promise<unknown>) => {
      const data = shallowRef<unknown>(undefined);
      const refresh = async (): Promise<void> => {
        data.value = await read();
      };

      void refresh();

      return { data, error: ref(null), status: ref("success"), refresh };
    },
    $fetch: async () => ({ state: null })
  });
});

afterAll(async () => {
  await GlobalRegistrator.unregister();
});

const settled = async (): Promise<void> => {
  for (let turn = 0; turn < 20; turn += 1) await nextTick();
};

const passed = defineComponent({ setup: (_, { slots }) => () => h("div", slots.default?.()) });
const button = defineComponent({ props: { label: { type: String, default: "" } }, setup: (props) => () => h("button", props.label) });
const nothing = defineComponent({ setup: () => () => null });

async function mounted(component: Component, props: Record<string, unknown>, stubs: Record<string, Component>): Promise<{ app: App; root: HTMLElement }> {
  const app = createApp({ render: () => h(component, props) });
  const root = document.createElement("div");

  app.use(createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: nothing }] }));
  app.config.globalProperties.$t = (key: string) => key;
  app.config.warnHandler = () => undefined;
  for (const [name, stub] of Object.entries(stubs)) app.component(name, stub);
  document.body.replaceChildren(root);
  app.mount(root);
  await settled();

  return { app, root };
}

let canvasEditable: boolean | null = null;
let menu: string[] = [];

const editorStubs: Record<string, Component> = {
  ChoiceSidebar: defineComponent({
    props: { entries: { type: Array, default: null } },
    emits: ["choose"],
    setup: (props, { slots, emit }) => () =>
      h("div", [
        ...((props.entries ?? []) as { value: string }[]).map((one) => h("button", { "data-entry": one.value, onClick: () => emit("choose", one.value) })),
        slots.default?.({ opener: "span" })
      ])
  }),
  PipelineCanvas: defineComponent({
    props: { editable: { type: Boolean, default: false } },
    setup: (props) => () => {
      canvasEditable = props.editable;

      return h("div");
    }
  }),
  UDropdownMenu: defineComponent({
    props: { items: { type: Array, default: () => [] } },
    setup: (props) => () => {
      menu = (props.items as { label: string }[][]).flat().map((one) => one.label);

      return h("div");
    }
  }),
  IconButton: button,
  ChoiceSelect: nothing,
  UBadge: nothing,
  ReadFailure: nothing,
  SkeletonStatus: passed,
  SkeletonBar: nothing,
  EmptyState: nothing,
  UDrawer: nothing,
  PipelineCloneDialog: nothing,
  PipelineImportDialog: nothing
};

const CLONE = "pipelines.action.clone";
const DEFAULT = "pipelines.action.make_default";
const DELETE = "common.action.delete";
const saves = (root: HTMLElement): number => root.querySelectorAll("[data-pipeline-save]").length;

describe("the lent pipeline editor", () => {
  test("changes an owner's own pipeline, and only clones and makes default a shared one", async () => {
    const { app, root } = await mounted(Editor, { api: pipelines(), editable: true }, editorStubs);

    expect(saves(root)).toBe(1);
    expect(canvasEditable).toBe(true);
    expect(menu).toEqual(expect.arrayContaining([CLONE, DEFAULT, DELETE]));

    root.querySelector<HTMLButtonElement>('[data-entry="common"]')!.click();
    await settled();

    expect(saves(root)).toBe(0);
    expect(root.querySelector("[data-pipeline-unlock]")).toBeNull();
    expect(canvasEditable).toBe(false);
    expect(menu).toEqual(expect.arrayContaining([CLONE, DEFAULT]));
    expect(menu).not.toContain(DELETE);
    app.unmount();
  });

  test("offers a reader who may not edit the export alone", async () => {
    const { app, root } = await mounted(Editor, { api: pipelines(), editable: false }, editorStubs);

    expect(saves(root)).toBe(0);
    expect(canvasEditable).toBe(false);
    expect(menu).toEqual(["common.action.export"]);
    app.unmount();
  });
});

const tableStubs: Record<string, Component> = {
  DataTable: defineComponent({
    props: { data: { type: Array, required: true } },
    setup: (props, { slots }) => () => h("div", (props.data as { name: string }[]).map((original) => h("div", { "data-row": original.name }, slots["actions-cell"]?.({ row: { original } }))))
  }),
  UTooltip: passed,
  UButton: defineComponent({
    inheritAttrs: false,
    props: { label: { type: String, default: "" }, icon: { type: String, default: "" } },
    setup: (props, { attrs }) => () => h("button", { ...attrs, "data-icon": props.icon }, props.label)
  }),
  UBadge: nothing,
  ReadFailure: nothing,
  DataTableSkeleton: nothing,
  EmptyState: nothing,
  ResearchPresetDialog: nothing,
  ResearchPresetImportDialog: nothing
};

const acts = (root: HTMLElement, name: string): string[] =>
  [...root.querySelectorAll(`[data-row="${name}"] button`)].map((one) => one.getAttribute("data-icon")!.replace("i-material-symbols-", ""));

describe("the lent preset list", () => {
  test("changes an owner's own preset and copies a shared one, with no default to choose where none is handed", async () => {
    const { app, root } = await mounted(Presets, { api: presets(), editable: true }, tableStubs);

    expect(acts(root, "own")).toEqual(["download", "edit-outline", "delete-outline"]);
    expect(acts(root, "common")).toEqual(["content-copy-outline", "download"]);
    expect(root.querySelector("[data-preset-add]")).not.toBeNull();
    app.unmount();
  });

  test("leaves the add to a host that holds it, and offers the default where it can be chosen", async () => {
    const { app, root } = await mounted(Presets, { api: { ...presets(), setDefault: async () => undefined }, editable: true, hostAdds: true }, tableStubs);

    expect(acts(root, "common")).toContain("star-outline");
    expect(root.querySelector("[data-preset-add]")).toBeNull();
    app.unmount();
  });
});
