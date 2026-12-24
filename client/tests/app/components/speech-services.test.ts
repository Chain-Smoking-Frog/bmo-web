import { beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { useFormSave } from "bmo-ui/app/domain/form-save";
import { defineComponent, h, onBeforeUnmount, onMounted, ref, watch } from "vue";

import { globalsRestoredAfter } from "../../support/globals";
import { load, mounted, press, settled, type, useDocument } from "../component-mount";

import type { FormSave } from "bmo-ui/app/domain/form-save";
import type { Component } from "vue";

// The screens of a live talk's speech services: what a save carries, that a saved key is never shown, whose rows may
// be changed, and what a supervisor's live talk tab keeps and clears.

mock.module(new URL("../../../apps/web/app/domain/confirm.ts", import.meta.url).pathname, () => ({ useConfirm: () => async () => confirmed }));

useDocument();
globalsRestoredAfter(["$fetch", "useI18n", "onMounted", "onBeforeUnmount", "useRoute", "useFetch"]);

const saved = { id: 9, kind: "hearing", provider: "custom", label: "test ear", model: "model-a", address: "https://ear.example", mine: true, keyName: "voice-service-9.key", keyHeld: true };
const shared = { ...saved, id: 4, label: "shared ear", mine: false, address: undefined };
const providers = [{ key: "custom", name: "Custom", offers: [{ kind: "hearing", model: null }], address: null, keyNeeded: false }];
const settings = {
  liveOn: true,
  liveAnswer: "working",
  liveRoad: null,
  liveExchange: true,
  liveHearing: 77,
  liveVoice: null,
  liveSilenceMs: 500,
  livePatienceMs: null,
  liveWaits: { liveSilenceMs: { min: 300, max: 3000, default: 300 }, livePatienceMs: { min: 600, max: 10000, default: 1200 } }
};
const sent: { url: string; method: string; body: unknown }[] = [];
let confirmed = false;

beforeAll(() => {
  Object.assign(globalThis, {
    onMounted,
    onBeforeUnmount,
    useRoute: () => ({ query: {} }),
    useI18n: () => ({ t: (key: string) => key, locale: ref("ko-KR") }),
    useFetch: (url: string | (() => string)) => {
      const address = typeof url === "string" ? url : url();

      return { data: ref(address.endsWith("/providers") ? providers : [saved]), status: ref("success") };
    },
    $fetch: async (url: string, options?: { method?: string; body?: unknown }) => {
      if (options?.method !== undefined) sent.push({ url, method: options.method, body: options.body });
      if (url.endsWith("/tests")) throw Object.assign(new Error("refused"), { data: { message: "test voice: said no" } });
      if (url.endsWith("/settings")) return settings;
      if (url.endsWith("/providers")) return providers;

      return [saved, shared];
    }
  });
});

beforeEach(() => {
  sent.length = 0;
  confirmed = false;
});

const slotted = (tag: string) => defineComponent({ inheritAttrs: false, setup: (_, { slots }) => () => h(tag, slots.default?.()) });

const STAND_INS: Record<string, Component> = {
  UInput: defineComponent({
    inheritAttrs: false,
    props: { modelValue: { type: String, default: "" } },
    emits: ["update:modelValue"],
    setup: (props, { attrs, emit }) => () => h("input", { ...attrs, value: props.modelValue, onInput: (event: Event) => emit("update:modelValue", (event.target as HTMLInputElement).value) })
  }),
  UInputNumber: defineComponent({
    props: { modelValue: { type: Number, default: null } },
    emits: ["update:modelValue"],
    setup: (props, { emit }) => () =>
      h("input", {
        value: props.modelValue ?? "",
        onInput: (event: Event) => {
          const words = (event.target as HTMLInputElement).value;

          emit("update:modelValue", words === "" ? undefined : Number(words));
        }
      })
  }),
  UForm: defineComponent({ emits: ["submit"], setup: (_, { slots, emit }) => () => h("form", { onSubmit: (event: Event) => (event.preventDefault(), emit("submit")) }, slots.default?.()) }),
  UFormField: defineComponent({ props: { name: String, description: String }, setup: (props, { slots }) => () => h("div", { "data-field": props.name }, [props.description, slots.default?.()]) }),
  SettingsDialog: slotted("section"),
  SettingsRow: slotted("div"),
  ChoiceSelect: defineComponent({ props: { items: { type: Array, default: () => [] } }, setup: (props) => () => h("ul", (props.items as { label: string }[]).map((one) => h("li", one.label))) }),
  USwitch: slotted("span"),
  PickList: slotted("div"),
  UAlert: slotted("div"),
  IconButton: defineComponent({ props: { label: String }, setup: (props) => () => h("button", { "data-action": props.label }) }),
  SettingsList: defineComponent({
    props: { rows: { type: Array, default: null } },
    setup: (props, { slots }) => () => h("ul", ((props.rows ?? []) as { id: number }[]).map((row) => h("li", { "data-row": row.id }, slots.actions?.({ row }))))
  }),
  SpeechServiceDialog: slotted("div")
};

describe("a speech service's dialog", () => {
  async function edited(registration: typeof saved | null = saved) {
    const Dialog = await load("SpeechServiceDialog");
    const open = ref(false);
    const root = mounted(() => h(Dialog, { scope: "me", saved: registration, providers, open: open.value }), STAND_INS);

    open.value = true;
    await settled();

    const field = (name: string) => root.querySelector(`[data-field="${name}"] input`) as HTMLInputElement;
    const submit = async () => {
      root.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      await settled();
    };

    return { field, submit };
  }

  test("opens with the key field empty and saves no key and no access that was not typed", async () => {
    const { field, submit } = await edited();

    expect(field("key").value).toBe("");

    await type(field("label"), "another ear");
    await submit();

    expect(sent).toEqual([{ url: "/api/speech-services/9", method: "PATCH", body: { label: "another ear", provider: "custom", address: "https://ear.example", model: "model-a" } }]);
  });

  test("adds a registration of the reader's own with its kind and no access", async () => {
    const { field, submit } = await edited(null);

    await type(field("label"), "new ear");
    await type(field("address"), "https://ear.example");
    await type(field("model"), "model-b");
    await submit();

    expect(sent).toEqual([{ url: "/api/speech-services", method: "POST", body: { kind: "hearing", label: "new ear", provider: "custom", address: "https://ear.example", model: "model-b" } }]);
  });

  test("sends a typed key with the save", async () => {
    const { field, submit } = await edited();

    await type(field("key"), "new-key");
    await submit();

    expect(sent.map((one) => (one.body as { key?: string }).key)).toEqual(["new-key"]);
  });

  test("says why a voice's trial failed, sending the registration it tries", async () => {
    await edited({ ...saved, kind: "speech", voice: "nova" } as typeof saved);

    await press(document.querySelector("[data-speech-try]"));
    await settled();

    expect(sent.map((one) => [one.url, (one.body as { id?: number }).id])).toEqual([["/api/speech-services/tests", 9]]);
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("test voice: said no");
  });
});

describe("the reader's speech services", () => {
  test("delete a registration only once that is confirmed", async () => {
    const List = await load("SpeechServices");
    const root = mounted(() => h(List), STAND_INS);
    const remove = () => root.querySelector('[data-row="9"] [data-action="common.action.delete"]');

    await settled();
    await settled();
    await press(remove());

    expect(sent).toEqual([]);

    confirmed = true;
    await press(remove());

    expect(sent.map((one) => [one.method, one.url])).toEqual([["DELETE", "/api/speech-services/9"]]);
  });

  test("leave a platform registration with nothing to change or delete it by", async () => {
    const List = await load("SpeechServices");
    const root = mounted(() => h(List), STAND_INS);

    await settled();
    await settled();

    expect(root.querySelectorAll('[data-row="9"] button')).toHaveLength(2);
    expect(root.querySelectorAll('[data-row="4"] button')).toHaveLength(0);
  });
});

describe("a supervisor's live talk", () => {
  async function opened() {
    const Fields = await load("SupervisorLiveFields");
    let form!: FormSave;
    const Form = defineComponent({
      setup() {
        form = useFormSave((key) => key);

        return () => h(Fields, { name: "helper", runsAsOwner: false });
      }
    });
    const root = mounted(() => h(Form), STAND_INS);

    await settled();
    await settled();

    return { root, form };
  }

  test("keeps a chosen service that is gone in the choices", async () => {
    const { root } = await opened();
    const choices = [...root.querySelectorAll('[data-field="liveHearing"] li')].map((one) => one.textContent);

    expect(choices).toEqual(["speech.label.use_default", "test ear", "speech.label.deleted"]);
  });

  test("saves a cleared wait as the default and a typed one in milliseconds", async () => {
    const { root, form } = await opened();
    const input = (name: string) => root.querySelector(`[data-field="${name}"] input`);

    await type(input("liveSilenceMs"), "");
    await type(input("livePatienceMs"), "2.5");
    await form.save();

    expect(sent).toEqual([{ url: "/api/supervisors/helper/settings", method: "PATCH", body: { liveSilenceMs: null, livePatienceMs: 2500 } }]);
  });
});
