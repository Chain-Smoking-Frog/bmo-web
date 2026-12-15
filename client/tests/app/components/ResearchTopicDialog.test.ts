import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { computed, createRenderer, defineComponent, h, nextTick, ref, watch } from "vue";

import "../../support/render-page";

import type { App, Component, PropType } from "vue";
import type { ResearchCategoryView } from "../../../apps/web/shared/research";

// The node preset a topic's form chooses (docs/web.md, 「Research screen」, the topics tab): none or one of the unit's,
// read as the form opens, sent with a registration where one is chosen and with a change where it differs. The
// component is mounted with the library's controls stood in for, by a renderer over the test's document: the
// library's own takes the document there was when it was first imported, which under one test run is none.

interface Sent {
  path: string;
  method: string;
  body: Record<string, unknown> | undefined;
}

const sent: Sent[] = [];
let unreadable = false;

Object.assign(globalThis, {
  computed,
  ref,
  watch,
  useI18n: () => ({ t: (key: string) => key }),
  $fetch: async (path: string, options?: { method?: string; body?: Record<string, unknown> }) => {
    sent.push({ path, method: options?.method ?? "GET", body: options?.body });
    if (path !== "/api/research/presets") return { state: "running", changedAt: null, categories: [], holds: [] };
    if (unreadable) throw new Error("unread");

    return [{ name: "default" }, { name: "preset-a" }];
  }
});

const Dialog = ((await import(new URL("../../../apps/web/app/components/ResearchTopicDialog.vue", import.meta.url).pathname)) as { default: Component }).default;

const TOPIC: ResearchCategoryView = {
  name: "topic-a", purpose: "a purpose", shape: "topic", cadenceMinutes: 60, gatherMinutes: 1440, provider: null, model: null,
  instruction: "Gather.", calendar: null, preset: "preset-a", state: "running", stateAt: null, waitingCount: 0, runningCount: 0, stuckCount: 0
};

const field = defineComponent({
  props: { error: { type: [String, Boolean], default: undefined } },
  setup: (props, { slots }) => () => h("div", [slots.default?.(), typeof props.error === "string" ? h("p", { "data-error": "" }, props.error) : null])
});
const input = defineComponent({
  props: { modelValue: { type: [String, Number], default: "" } },
  emits: ["update:modelValue"],
  setup: (props, { emit }) => () => h("input", { value: props.modelValue, onInput: (event: Event) => emit("update:modelValue", (event.target as HTMLInputElement).value) })
});
const select = defineComponent({
  props: { modelValue: { type: String, default: "" }, items: { type: Array as PropType<{ value: string; label: string }[]>, required: true } },
  emits: ["update:modelValue"],
  setup: (props, { emit }) => () =>
    h(
      "select",
      { "data-chosen": props.modelValue, onChange: (event: Event) => emit("update:modelValue", (event.target as HTMLSelectElement).value) },
      props.items.map((item) => h("option", { value: item.value }, item.label))
    )
});

const { createApp } = createRenderer<Node, Element>({
  createElement: (tag) => document.createElement(tag),
  createText: (text) => document.createTextNode(text),
  createComment: (text) => document.createComment(text),
  setText: (node, text) => {
    node.nodeValue = text;
  },
  setElementText: (element, text) => {
    element.textContent = text;
  },
  insert: (child, parent, anchor) => {
    parent.insertBefore(child, anchor ?? null);
  },
  remove: (child) => {
    child.parentNode?.removeChild(child);
  },
  parentNode: (node) => node.parentNode as Element | null,
  nextSibling: (node) => node.nextSibling,
  patchProp: (element, key, previous, next) => {
    if (key.startsWith("on")) {
      const event = key.slice(2).toLowerCase();

      if (previous) element.removeEventListener(event, previous as EventListener);
      if (next) element.addEventListener(event, next as EventListener);
    } else if (key === "value") {
      Reflect.set(element, key, next);
    } else if (next === null || next === undefined || next === false) {
      element.removeAttribute(key);
    } else {
      element.setAttribute(key, String(next));
    }
  }
});

beforeAll(() => {
  GlobalRegistrator.register();
});

afterAll(async () => {
  await GlobalRegistrator.unregister();
});

const settled = async (): Promise<void> => {
  for (let turn = 0; turn < 5; turn += 1) await nextTick();
};

async function opened(topic: ResearchCategoryView | null): Promise<{ app: App; root: HTMLElement }> {
  const open = ref(false);
  const app = createApp({ render: () => h(Dialog, { open: open.value, "onUpdate:open": (value: boolean) => (open.value = value), topic, taken: [] }) });
  const root = document.createElement("div");

  app.config.globalProperties.$t = (key: string) => key;
  app.component("SettingsDialog", defineComponent({ setup: (_, { slots }) => () => h("div", slots.default?.()) }));
  app.component("UFormField", field);
  app.component("UInput", input);
  app.component("GrowingTextarea", input);
  app.component("NumberInput", input);
  app.component("ChoiceSelect", select);
  app.component("USwitch", defineComponent({ setup: () => () => h("span") }));
  app.component("UButton", defineComponent({ setup: () => () => h("button") }));
  document.body.replaceChildren(root);
  app.mount(root);
  sent.length = 0;
  open.value = true;
  await settled();

  return { app, root };
}

const presetSelect = (root: HTMLElement): HTMLSelectElement => root.querySelector<HTMLSelectElement>("select[data-topic-preset]")!;
const offered = (root: HTMLElement): string[] => [...presetSelect(root).options].map((option) => option.textContent ?? "");

async function chosen(root: HTMLElement, value: string): Promise<void> {
  presetSelect(root).dispatchEvent(new Event("pointerdown"));
  presetSelect(root).value = value;
  presetSelect(root).dispatchEvent(new Event("change"));
  await settled();
}

async function submitted(root: HTMLElement): Promise<Record<string, unknown> | undefined> {
  root.querySelector("form")!.dispatchEvent(new Event("submit", { cancelable: true }));
  await settled();

  return sent.find((one) => one.method !== "GET")?.body;
}

async function typed(element: Element, value: string): Promise<void> {
  (element as HTMLInputElement).value = value;
  element.dispatchEvent(new Event("input"));
  await settled();
}

async function filled(root: HTMLElement): Promise<void> {
  const [name, purpose, instruction] = root.querySelectorAll("input");

  await typed(name!, "topic-b");
  await typed(purpose!, "a purpose");
  await typed(instruction!, "Gather.");
}

describe("a topic's node preset", () => {
  test("is offered from the unit's presets after none, and a registration names the one chosen", async () => {
    const { app, root } = await opened(null);

    expect(offered(root)).toEqual(["research.label.preset_none", "default", "preset-a"]);
    await filled(root);
    await chosen(root, "preset-a");
    expect((await submitted(root))?.preset).toBe("preset-a");
    app.unmount();
  });

  test("is left out of a registration that chooses none", async () => {
    const { app, root } = await opened(null);

    await filled(root);
    expect(await submitted(root)).not.toHaveProperty("preset");
    app.unmount();
  });

  test("stands on a topic's own, and choosing none sends the empty name alone", async () => {
    const { app, root } = await opened(TOPIC);

    expect(presetSelect(root).getAttribute("data-chosen")).toBe("preset-a");
    await chosen(root, ":none");
    expect(await submitted(root)).toEqual({ preset: "" });
    app.unmount();
  });

  test("keeps the topic's own where the presets cannot be read, and says so", async () => {
    unreadable = true;

    const { app, root } = await opened(TOPIC);

    expect(offered(root)).toEqual(["research.label.preset_none", "preset-a"]);
    expect(root.querySelector("[data-error]")?.textContent).not.toBe("");
    app.unmount();
    unreadable = false;
  });
});
