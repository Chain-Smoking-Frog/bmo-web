import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { computed, defineComponent, h, nextTick, ref, useModel, watch } from "vue";

import "../../support/render-page";
import { createApp } from "../document-app";
import { consolePipelines } from "../../../apps/web/app/domain/pipeline-editor";
import { parsePipelineFile, pipelineFileOf } from "../../../apps/web/app/domain/pipeline-file";

import type { App, Component } from "vue";
import type { PipelineDefinition } from "../../../apps/web/shared/agency";

// The dialog a picked pipeline file is imported through (docs/web.md, 「Pipeline screen」): the name it opens with, when
// nothing is sent, what is sent, and what a refusal shows. It is mounted with the library's controls stood in for.

interface Sent {
  path: string;
  method: string;
  body: unknown;
}

const sent: Sent[] = [];
let refused: Record<string, unknown> | null = null;

const Dialog = ((await import(new URL("../../../apps/web/app/components/PipelineImportDialog.vue", import.meta.url).pathname)) as { default: Component }).default;

const DEFINITION: PipelineDefinition = {
  node: ["a", "b"].map((key) => ({ key, name: key, kind: "work", agent: "coder", instruction: "", tool: null, repeat: null, commits: false, seat: null, declare: null, aside: false })),
  edge: [{ from: "a", to: "b", when: "always", max: null }]
};
const LAYOUT = { a: { x: 1, y: 2 } };
const RECORD = { name: "pipeline-b", version: 1 };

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
    useModel,
    useI18n: () => ({ t: (key: string) => key }),
    $fetch: async (path: string, options?: { method?: string; body?: unknown }) => {
      sent.push({ path, method: options?.method ?? "GET", body: options?.body });
      if (refused !== null) throw { data: { message: "refused", data: refused } };

      return RECORD;
    }
  });
});

afterAll(async () => {
  await GlobalRegistrator.unregister();
});

const settled = async (): Promise<void> => {
  for (let turn = 0; turn < 5; turn += 1) await nextTick();
};

const written = (name: string): string => JSON.stringify(pipelineFileOf(name, DEFINITION, LAYOUT));

async function opened(text: string): Promise<{ app: App; root: HTMLElement; imported: unknown[][] }> {
  const open = ref(false);
  const imported: unknown[][] = [];
  const taken = ref(["pipeline-a"]);
  const app = createApp({
    render: () =>
      h(Dialog, {
        open: open.value,
        create: consolePipelines.create,
        "onUpdate:open": (value: boolean) => (open.value = value),
        picked: { fileName: "shared.bmo-pipeline.json", read: parsePipelineFile(text) },
        taken: taken.value,
        onImported: (...values: unknown[]) => {
          imported.push(values);
          taken.value = [...taken.value, "pipeline-b"];
        }
      })
  });
  const root = document.createElement("div");

  app.config.globalProperties.$t = (key: string) => key;
  app.component("SettingsDialog", defineComponent({ setup: (_, { slots }) => () => h("div", [slots.default?.(), slots.footer?.({ close: () => undefined })]) }));
  app.component("UFormField", field);
  app.component("UInput", input);
  app.component("UButton", button);
  app.component("UBadge", defineComponent({ props: { label: { type: String, default: "" } }, setup: (props) => () => h("span", { "data-badge": "" }, props.label) }));
  document.body.replaceChildren(root);
  app.mount(root);
  sent.length = 0;
  refused = null;
  open.value = true;
  await settled();

  return { app, root, imported };
}

const find = (root: HTMLElement, mark: string): HTMLInputElement | null => root.querySelector<HTMLInputElement>(`[${mark}]`);
const held = (root: HTMLElement): boolean => find(root, "data-import-submit")!.hasAttribute("disabled");

async function typed(root: HTMLElement, value: string): Promise<void> {
  const element = find(root, "data-import-name")!;

  element.value = value;
  element.dispatchEvent(new Event("input"));
  await settled();
}

async function submitted(root: HTMLElement): Promise<void> {
  root.querySelector("form")!.dispatchEvent(new Event("submit", { cancelable: true }));
  await settled();
}

describe("the pipeline import dialog", () => {
  test("opens on the file's name, and sends the name, the nodes and the wires alone", async () => {
    const { app, root, imported } = await opened(written("pipeline-b"));

    expect(find(root, "data-import-file")!.textContent).toBe("shared.bmo-pipeline.json");
    expect(find(root, "data-import-name")!.value).toBe("pipeline-b");
    expect(held(root)).toBe(false);

    await submitted(root);

    expect(sent).toEqual([{ path: "/api/pipelines", method: "POST", body: { name: "pipeline-b", ...DEFINITION } }]);
    expect(imported).toEqual([[RECORD, LAYOUT]]);
    expect(root.querySelector("[data-error]")).toBeNull();
    app.unmount();
  });

  test("sends nothing under a name a pipeline holds, or under none", async () => {
    const { app, root } = await opened(written("pipeline-a"));
    const error = (): string | undefined => root.querySelector("[data-error]")?.textContent ?? undefined;

    expect(error()).toBe("pipelines.error.exists");
    expect(held(root)).toBe(true);
    await submitted(root);

    await typed(root, "  ");
    expect(error()).toBe("pipelines.error.name_empty");
    await submitted(root);
    expect(sent).toEqual([]);

    await typed(root, "pipeline-c");
    expect(held(root)).toBe(false);
    app.unmount();
  });

  test.each([
    ["{", "pipelines.error.file_json"],
    ["{}", "pipelines.error.file_format"],
    ['{"format":"bmo-pipeline","version":9}', "pipelines.error.file_version"],
    ['{"format":"bmo-pipeline","version":1}', "pipelines.error.file_shape"]
  ])("shows the file and why %s is not read, with nothing to send", async (text, key) => {
    const { app, root } = await opened(text);

    expect(find(root, "data-import-file")!.textContent).toBe("shared.bmo-pipeline.json");
    expect(find(root, "data-import-fault")!.textContent).toBe(key);
    expect(root.querySelector("form")).toBeNull();
    expect(find(root, "data-import-submit")).toBeNull();
    expect(sent).toEqual([]);
    app.unmount();
  });

  test("says a name taken meanwhile under the name, until it is changed", async () => {
    const { app, root, imported } = await opened(written("pipeline-b"));

    refused = { code: "pipeline-exists" };
    await submitted(root);

    expect(root.querySelector("[data-error]")?.textContent).toBe("pipelines.error.exists");
    expect(find(root, "data-import-refusal")).toBeNull();
    expect(imported).toEqual([]);

    await typed(root, "pipeline-c");
    expect(held(root)).toBe(false);
    app.unmount();
  });

  test("says why a definition is refused and lists the nodes and wires named", async () => {
    const { app, root, imported } = await opened(written("pipeline-b"));

    refused = { code: "pipeline-invalid", nodes: ["b"], edges: ["a>always>b"] };
    await submitted(root);

    expect(find(root, "data-import-refusal")!.textContent).toBe("refused");
    expect([...root.querySelectorAll("[data-badge]")].map((one) => one.textContent)).toEqual(["b", "pipelines.label.edge_ends"]);
    expect(imported).toEqual([]);
    app.unmount();
  });
});
