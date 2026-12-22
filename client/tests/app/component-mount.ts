import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, beforeAll } from "bun:test";
import { computed, defineComponent, h, nextTick, reactive, ref, useSlots, useTemplateRef, watch } from "vue";

import "../support/render-page";
import { createApp } from "./document-app";

import type { Component } from "vue";

// A shared component mounted over the test's document with the library's controls stood in for.

const passed = (tag: string) => defineComponent({ inheritAttrs: false, setup: (_, { attrs, slots }) => () => h(tag, attrs, slots.default?.()) });

const STAND_INS: Record<string, Component> = {
  UInput: defineComponent({
    props: { modelValue: { type: String, default: "" } },
    emits: ["update:modelValue"],
    setup: (props, { emit }) => () => h("input", { value: props.modelValue, onInput: (event: Event) => emit("update:modelValue", (event.target as HTMLInputElement).value) })
  }),
  UButton: defineComponent({ inheritAttrs: false, props: { label: String }, setup: (props, { attrs }) => () => h("button", attrs, props.label) }),
  UBadge: defineComponent({ props: { label: [String, Number] }, setup: (props, { slots }) => () => h("span", { "data-badge": "" }, slots.default?.() ?? [String(props.label)]) }),
  UIcon: passed("i"),
  SearchText: defineComponent({ props: { text: String }, setup: (props) => () => h("span", props.text) }),
  EmptyState: defineComponent({ props: { text: String }, setup: (props) => () => h("p", { "data-empty": "" }, props.text) }),
  ContentSkeleton: passed("div"),
  SkeletonLine: passed("div")
};

export function useDocument(): void {
  beforeAll(() => {
    GlobalRegistrator.register();
    Object.assign(globalThis, { computed, nextTick, reactive, ref, useSlots, useTemplateRef, watch, useI18n: () => ({ t: (key: string) => key }), useAppConfig: () => ({ bmoUi: { locale: "en-US" } }) });
  });
  afterAll(async () => {
    await GlobalRegistrator.unregister();
  });
}

export async function settled(): Promise<void> {
  for (let turn = 0; turn < 3; turn += 1) await nextTick();
}

export function mounted(render: () => ReturnType<typeof h>, standIns: Record<string, Component> = {}): HTMLElement {
  const app = createApp({ render });
  const root = document.createElement("div");

  app.config.globalProperties.$t = (key: string, values?: unknown) => (typeof values === "object" && values !== null ? `${key} ${Object.values(values).join("/")}` : key);
  for (const [name, component] of Object.entries({ ...STAND_INS, ...standIns })) app.component(name, component);
  document.body.replaceChildren(root);
  app.mount(root);

  return root;
}

export async function load(name: string): Promise<Component> {
  return ((await import(new URL(`../../apps/web/app/components/${name}.vue`, import.meta.url).pathname)) as { default: Component }).default;
}

export async function press(element: Element | null): Promise<void> {
  element!.dispatchEvent(new Event("click", { bubbles: true }));
  await settled();
}

export async function type(input: Element | null, words: string): Promise<void> {
  (input as HTMLInputElement).value = words;
  input!.dispatchEvent(new Event("input", { bubbles: true }));
  await settled();
}
