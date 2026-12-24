import { beforeAll, describe, expect, test } from "bun:test";
import { useFormSave } from "bmo-ui/app/domain/form-save";
import { defineComponent, h, onMounted } from "vue";

import { globalsRestoredAfter } from "../../support/globals";
import { load, mounted, press, settled, type, useDocument } from "../component-mount";

import type { FormSave } from "bmo-ui/app/domain/form-save";

useDocument();
globalsRestoredAfter(["$fetch", "onMounted"]);

const documents = [
  { name: "opening", text: "the file's opening", source: "file" },
  { name: "manual", text: "the owner's manual", source: "stored" }
];
const sent: { url: string; body: unknown }[] = [];

beforeAll(() => {
  Object.assign(globalThis, {
    onMounted,
    $fetch: async (url: string, options?: { body: unknown }) => {
      if (options === undefined) return { items: documents };

      sent.push({ url, body: options.body });

      return documents.find((one) => url.endsWith(one.name));
    }
  });
});

const ChatDocumentsFields = await load("ChatDocumentsFields");
const GrowingTextarea = defineComponent({
  props: { modelValue: { type: String, default: "" } },
  emits: ["update:modelValue"],
  setup: (props, { emit }) => () => h("textarea", { value: props.modelValue, onInput: (event: Event) => emit("update:modelValue", (event.target as HTMLTextAreaElement).value) })
});

async function opened() {
  sent.length = 0;

  let form!: FormSave;
  const Form = defineComponent({
    setup() {
      form = useFormSave((key) => key);

      return () => h(ChatDocumentsFields);
    }
  });
  const root = mounted(() => h(Form), { GrowingTextarea, SkeletonBar: defineComponent({ setup: () => () => h("div") }) });

  await settled();

  const within = (name: string, selector: string) => root.querySelector(`[data-document="${name}"] ${selector}`);

  return { form, within };
}

describe("the supervisor's prompt documents", () => {
  test("save the typed text of the one changed", async () => {
    const { form, within } = await opened();

    await type(within("opening", "textarea"), "my opening");
    await form.save();

    expect(sent).toEqual([{ url: "/api/chat-documents/opening", body: { action: "save", text: "my opening" } }]);
  });

  test("put back the one asked alone", async () => {
    const { form, within } = await opened();
    const reset = within("manual", "button");

    // The form counts a change from the reader's first press.
    reset!.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    await press(reset);
    await form.save();

    expect(sent).toEqual([{ url: "/api/chat-documents/manual", body: { action: "reset" } }]);
  });
});
