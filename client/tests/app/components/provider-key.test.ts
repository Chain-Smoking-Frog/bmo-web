import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { computed, defineComponent, h, nextTick, ref, watch } from "vue";

import { globalsRestoredAfter } from "../../support/globals";
import "../../support/render-page";
import { createApp } from "../document-app";

import type { App, Component } from "vue";

// Saving a provider's key and workspace in its settings (docs/web.md, 「System and organisation」, the providers tab):
// what each save sends, the key's field emptied, and what the component tells its holder. The library's controls are
// stood in for.

interface Sent {
  path: string;
  method: string | undefined;
  body: unknown;
}

const sent: Sent[] = [];
const ANSWERED = { name: "engine-x" };

const component = async (name: string): Promise<Component> => ((await import(new URL(`../../../apps/web/app/components/${name}.vue`, import.meta.url).pathname)) as { default: Component }).default;

const ProviderKey = await component("ProviderKey");
const ProviderWorkspace = await component("ProviderWorkspace");

const field = defineComponent({ setup: (_, { slots }) => () => h("div", [slots.hint?.(), slots.default?.()]) });
const input = defineComponent({
  props: { modelValue: { type: String, default: "" } },
  emits: ["update:modelValue"],
  setup: (props, { emit }) => () => h("input", { value: props.modelValue, onInput: (event: Event) => emit("update:modelValue", (event.target as HTMLInputElement).value) })
});
const button = defineComponent({
  props: { label: { type: String, default: "" }, disabled: { type: Boolean, default: false } },
  setup: (props) => () => h("button", { disabled: props.disabled || undefined }, props.label)
});
const radios = defineComponent({
  props: { items: { type: Array, default: () => [] } },
  emits: ["update:modelValue"],
  setup: (props, { emit }) => () =>
    h("div", (props.items as { value: string }[]).map((item) => h("button", { type: "button", "data-choice": item.value, onClick: () => emit("update:modelValue", item.value) })))
});

globalsRestoredAfter(["computed", "ref", "watch", "useI18n", "useFetch", "$fetch"]);

beforeAll(() => {
  GlobalRegistrator.register();
  Object.assign(globalThis, {
    computed,
    ref,
    watch,
    useI18n: () => ({ t: (key: string) => key }),
    useFetch: () => ({ data: ref({ secrets: [] }), refresh: async () => undefined }),
    $fetch: async (path: string, options?: { method?: string; body?: unknown }) => {
      sent.push({ path, method: options?.method, body: options?.body });

      return ANSWERED;
    }
  });
});

beforeEach(() => {
  sent.length = 0;
});

afterAll(async () => {
  await GlobalRegistrator.unregister();
});

const settled = async (): Promise<void> => {
  for (let turn = 0; turn < 5; turn += 1) await nextTick();
};

function mounted(of: Component, props: Record<string, unknown>): { app: App; root: HTMLElement } {
  const app = createApp({ render: () => h(of, props) });
  const root = document.createElement("div");

  app.config.globalProperties.$t = (key: string) => key;
  app.component("UFormField", field);
  app.component("UInput", input);
  app.component("UButton", button);
  app.component("URadioGroup", radios);
  document.body.replaceChildren(root);
  app.mount(root);

  return { app, root };
}

const find = (root: HTMLElement, mark: string): HTMLInputElement => root.querySelector<HTMLInputElement>(`[${mark}]`)!;

async function typed(root: HTMLElement, mark: string, value: string): Promise<void> {
  const element = find(root, mark);

  element.value = value;
  element.dispatchEvent(new Event("input"));
  await settled();
}

async function chosen(root: HTMLElement, value: string): Promise<void> {
  root.querySelector<HTMLElement>(`[data-choice="${value}"]`)!.click();
  await settled();
}

async function submitted(root: HTMLElement, save: string): Promise<void> {
  expect(find(root, save).hasAttribute("disabled")).toBe(false);
  root.querySelector("form")!.dispatchEvent(new Event("submit", { cancelable: true }));
  await settled();
}

describe("a provider's key", () => {
  test("is sent to the secret vault under the provider's key file, and the field empties", async () => {
    let saved = 0;
    const { app, root } = mounted(ProviderKey, { provider: { name: "engine-x", keyFile: "engine-x.key" }, onSaved: () => (saved += 1) });

    await typed(root, "data-provider-key-input", "key-example");
    await submitted(root, "data-provider-key-save");

    expect(sent).toEqual([{ path: "/api/secrets", method: "POST", body: { name: "engine-x.key", value: "key-example", replace: true } }]);
    expect(find(root, "data-provider-key-input").value).toBe("");
    expect(saved).toBe(1);
    app.unmount();
  });
});

describe("a provider's workspace", () => {
  const view = (workspace: string | null) => ({ name: "engine-x", workspace });

  test("chosen as an id is sent to the agency, and its answer handed on", async () => {
    const changed: unknown[] = [];
    const { app, root } = mounted(ProviderWorkspace, { provider: view(null), onChanged: (provider: unknown) => changed.push(provider) });

    await chosen(root, "id");
    await typed(root, "data-provider-workspace-id", "workspace-a");
    await submitted(root, "data-provider-workspace-save");

    expect(sent).toEqual([{ path: "/api/providers/engine-x", method: "PATCH", body: { workspace: "workspace-a" } }]);
    expect(changed).toEqual([ANSWERED]);
    app.unmount();
  });

  test("set back to the default is sent as none", async () => {
    const { app, root } = mounted(ProviderWorkspace, { provider: view("workspace-a") });

    await chosen(root, "default");
    await submitted(root, "data-provider-workspace-save");

    expect(sent).toEqual([{ path: "/api/providers/engine-x", method: "PATCH", body: { workspace: null } }]);
    app.unmount();
  });
});
