import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { computed, defineComponent, h, nextTick, ref, useModel, watch } from "vue";

import "../../support/render-page";
import { createApp } from "../document-app";
import { consolePresets } from "../../../apps/web/app/domain/preset-editor";
import { parsePresetFile, presetFileOf } from "../../../apps/web/app/domain/research-preset-file";

import type { App, Component } from "vue";
import type { ResearchPresetMap } from "../../../apps/web/shared/research";

// The dialog a picked preset file is imported through (docs/web.md, 「Research screen」): the name it opens with, when
// nothing is sent, what is sent, and what a refusal shows. It is mounted with the library's controls stood in for.

interface Sent {
  path: string;
  method: string;
  body: unknown;
}

const sent: Sent[] = [];
let refused: string | null = null;

const Dialog = ((await import(new URL("../../../apps/web/app/components/ResearchPresetImportDialog.vue", import.meta.url).pathname)) as { default: Component }).default;

const MAP: ResearchPresetMap = {
  nodes: ["a", "b"].map((key) => ({ key, ko: key, en: key, holds: key, optional: false, x: 1, y: 2 })),
  links: [{ from: "a", to: "b", label: "checks" }]
};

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
    useAppConfig: () => ({ bmoUi: { locale: "en" } }),
    useI18n: () => ({ t: (key: string) => key }),
    $fetch: async (path: string, options?: { method?: string; body?: unknown }) => {
      sent.push({ path, method: options?.method ?? "GET", body: options?.body });
      if (refused !== null) throw { data: { message: refused } };

      return {};
    }
  });
});

afterAll(async () => {
  await GlobalRegistrator.unregister();
});

const settled = async (): Promise<void> => {
  for (let turn = 0; turn < 5; turn += 1) await nextTick();
};

const written = (name: string): string => JSON.stringify(presetFileOf({ name, purpose: "a purpose", map: MAP }));

async function opened(text: string): Promise<{ app: App; root: HTMLElement; open: { value: boolean }; imported: number[] }> {
  const open = ref(false);
  const imported: number[] = [];
  const taken = ref(["preset-a"]);
  const app = createApp({
    render: () =>
      h(Dialog, {
        open: open.value,
        put: consolePresets.put,
        "onUpdate:open": (value: boolean) => (open.value = value),
        picked: { fileName: "shared.bmo-research-preset.json", read: parsePresetFile(text) },
        taken: taken.value,
        onImported: () => {
          imported.push(1);
          taken.value = [...taken.value, "preset-b"];
        }
      })
  });
  const root = document.createElement("div");

  app.config.globalProperties.$t = (key: string) => key;
  app.component("SettingsDialog", defineComponent({ setup: (_, { slots }) => () => h("div", [slots.default?.(), slots.footer?.({ close: () => undefined })]) }));
  app.component("UFormField", field);
  app.component("UInput", input);
  app.component("UButton", button);
  document.body.replaceChildren(root);
  app.mount(root);
  sent.length = 0;
  refused = null;
  open.value = true;
  await settled();

  return { app, root, open, imported };
}

const find = (root: HTMLElement, mark: string): HTMLInputElement | null => root.querySelector<HTMLInputElement>(`[${mark}]`);
const held = (root: HTMLElement): boolean => find(root, "data-import-submit")!.hasAttribute("disabled");
const error = (root: HTMLElement): string | undefined => root.querySelector("[data-error]")?.textContent ?? undefined;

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

describe("the preset import dialog", () => {
  test("opens on the file's name, and puts the purpose and the map under it", async () => {
    const { app, root, open, imported } = await opened(written("preset-b"));

    expect(find(root, "data-import-file")!.textContent).toBe("shared.bmo-research-preset.json");
    expect(find(root, "data-import-purpose")!.textContent).toBe("a purpose");
    expect(find(root, "data-import-name")!.value).toBe("preset-b");
    expect(held(root)).toBe(false);

    await submitted(root);

    expect(sent).toEqual([{ path: "/api/research/presets/preset-b", method: "PUT", body: { purpose: "a purpose", map: MAP } }]);
    expect(imported).toHaveLength(1);
    expect(open.value).toBe(false);
    expect(error(root)).toBeUndefined();
    app.unmount();
  });

  test("sends nothing under a name a preset holds, or one out of shape", async () => {
    const { app, root } = await opened(written("preset-a"));

    expect(error(root)).toBe("research.error.preset_taken");
    expect(held(root)).toBe(true);
    await submitted(root);

    for (const name of ["", "Preset B", "preset/b"]) {
      await typed(root, name);
      expect(error(root)).toBe("research.error.preset_name");
      await submitted(root);
    }

    expect(sent).toEqual([]);

    await typed(root, "preset-c");
    expect(held(root)).toBe(false);
    app.unmount();
  });

  test.each([
    ["{", "research.error.preset_file_json"],
    ["{}", "research.error.preset_file_format"],
    ['{"format":"bmo-research-preset","version":9}', "research.error.preset_file_version"],
    ['{"format":"bmo-research-preset","version":1}', "research.error.preset_file_shape"]
  ])("shows the file and why %s is not read, with nothing to send", async (text, key) => {
    const { app, root } = await opened(text);

    expect(find(root, "data-import-file")!.textContent).toBe("shared.bmo-research-preset.json");
    expect(find(root, "data-import-fault")!.textContent).toBe(key);
    expect(root.querySelector("form")).toBeNull();
    expect(root.querySelector("[data-import-submit]")).toBeNull();
    expect(sent).toEqual([]);
    app.unmount();
  });

  test("stays open with the unit's sentence where it refuses the preset", async () => {
    const { app, root, open, imported } = await opened(written("preset-b"));

    refused = "the unit's sentence";
    await submitted(root);

    expect(find(root, "data-import-refusal")!.textContent).toBe("the unit's sentence");
    expect(open.value).toBe(true);
    expect(imported).toEqual([]);
    app.unmount();
  });
});
