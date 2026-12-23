import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { computed, defineComponent, h, nextTick, ref, shallowRef, useModel, watch } from "vue";

import { globalsRestoredAfter } from "../../support/globals";
import "../../support/render-page";
import { createApp } from "../document-app";

import type { App, Component } from "vue";

// A key typed in a provider's form (docs/web.md, 「System and organisation」, the providers tab): the first save writes
// it without replacing, so a name the vault holds is refused, and only the key this dialog wrote is ever replaced. The
// library's controls are stood in for.

interface Sent {
  path: string;
  body: unknown;
}

const sent: Sent[] = [];
let vaultTaken = false;

const Dialog = ((await import(new URL("../../../apps/web/app/components/ProviderFormDialog.vue", import.meta.url).pathname)) as { default: Component }).default;

const passed = defineComponent({ setup: (_, { slots }) => () => h("div", [slots.basic?.(), slots.default?.(), slots.footer?.({ close: () => undefined })]) });
const input = defineComponent({
  inheritAttrs: false,
  props: { modelValue: { type: String, default: "" } },
  emits: ["update:modelValue"],
  setup: (props, { emit, attrs }) => () => h("input", { ...attrs, value: props.modelValue, onInput: (event: Event) => emit("update:modelValue", (event.target as HTMLInputElement).value) })
});
const choice = defineComponent({
  inheritAttrs: false,
  emits: ["update:modelValue"],
  setup: (_, { emit, attrs }) => () => h("button", { type: "button", "data-choice": attrs["aria-label"], onClick: () => emit("update:modelValue", "__new__") })
});
const empty = defineComponent({ setup: () => () => null });

globalsRestoredAfter(["computed", "ref", "watch", "nextTick", "useModel", "useI18n", "useAppConfig", "useFetch", "refreshNuxtData", "$fetch"]);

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
    useFetch: () => ({ data: shallowRef(undefined), execute: async () => undefined }),
    refreshNuxtData: async () => undefined,
    $fetch: async (path: string, options?: { body?: unknown }) => {
      sent.push({ path, body: options?.body });
      if (path === "/api/secrets") {
        if (vaultTaken) throw { statusCode: 409 };

        return {};
      }

      // The provider is refused, so the dialog stays open for the next save.
      throw { data: { data: { field: "name" } } };
    }
  });
});

afterAll(async () => {
  await GlobalRegistrator.unregister();
});

const settled = async (): Promise<void> => {
  for (let turn = 0; turn < 10; turn += 1) await nextTick();
};

async function opened(): Promise<{ app: App; root: HTMLElement }> {
  const dialog = ref<{ openAdd: () => void } | null>(null);
  const app = createApp({ render: () => h(Dialog, { ref: dialog }) });
  const root = document.createElement("div");

  app.config.globalProperties.$t = (key: string) => key;
  for (const name of ["SettingsDialog", "DialogTabs", "UFormField", "UTooltip"]) app.component(name, passed);
  app.component("UInput", input);
  app.component("ChoiceSelect", choice);
  app.component("UButton", empty);
  document.body.replaceChildren(root);
  app.mount(root);
  sent.length = 0;
  vaultTaken = false;
  dialog.value!.openAdd();
  await settled();

  return { app, root };
}

async function typed(root: HTMLElement, selector: string, value: string): Promise<void> {
  const element = root.querySelector<HTMLInputElement>(selector)!;

  element.value = value;
  element.dispatchEvent(new Event("input"));
  await settled();
}

const named = (root: HTMLElement, name: string) => typed(root, '[aria-label="common.label.name"]', name);
const keyed = (root: HTMLElement, key: string) => typed(root, "[data-provider-key-new]", key);

async function submitted(root: HTMLElement): Promise<void> {
  root.querySelector("form")!.dispatchEvent(new Event("submit", { cancelable: true }));
  await settled();
}

async function withNewKey(): Promise<{ app: App; root: HTMLElement }> {
  const dialog = await opened();

  await named(dialog.root, "engine-x");
  dialog.root.querySelector<HTMLElement>('[data-choice="agents.label.provider_key"]')!.click();
  await settled();
  await keyed(dialog.root, "key-one");

  return dialog;
}

const keysSent = () => sent.filter((one) => one.path === "/api/secrets").map((one) => one.body);

describe("a key typed in a provider's form", () => {
  test("is written without replacing first, and replaced by a later save under the same name alone", async () => {
    const { app, root } = await withNewKey();

    await submitted(root);
    await keyed(root, "key-two");
    await submitted(root);
    await named(root, "engine-y");
    await submitted(root);

    expect(keysSent()).toEqual([
      { name: "engine-x.key", value: "key-one", replace: false },
      { name: "engine-x.key", value: "key-two", replace: true },
      { name: "engine-y.key", value: "key-two", replace: false }
    ]);
    app.unmount();
  });

  test("the vault refuses the name of sends no provider and is never replaced", async () => {
    const { app, root } = await withNewKey();

    vaultTaken = true;
    await submitted(root);
    await submitted(root);

    expect(sent.map((one) => one.path)).toEqual(["/api/secrets", "/api/secrets"]);
    expect(keysSent()).toEqual([
      { name: "engine-x.key", value: "key-one", replace: false },
      { name: "engine-x.key", value: "key-one", replace: false }
    ]);
    app.unmount();
  });
});
