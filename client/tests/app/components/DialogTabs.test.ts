import { describe, expect, test } from "bun:test";
import { defineComponent, h, ref } from "vue";

import { load, mounted, press, settled, useDocument } from "../component-mount";

import type { PropType } from "vue";

// A dialog's body in tabs (docs/web.md, 「Settings screens」), the library's tab row stood in for.

useDocument();

const DialogTabs = await load("DialogTabs");

interface Tab {
  value: string;
  label: string;
  fields?: string[];
}

const UTabs = defineComponent({
  props: { modelValue: String, items: { type: Array as PropType<Tab[]>, required: true } },
  emits: ["update:modelValue"],
  setup: (props, { slots, emit }) => () =>
    h("nav", props.items.map((item) => h("button", { "data-tab": item.value, onClick: () => emit("update:modelValue", item.value) }, slots.trailing?.({ item }))))
});

const TABS: Tab[] = [
  { value: "first", label: "first", fields: ["name"] },
  { value: "second", label: "second", fields: ["address", "port"] }
];

function opened(props: { tabs?: Tab[]; reading?: boolean } = {}) {
  const tab = ref("first");
  const refused = ref<string[]>([]);
  const root = mounted(
    () => h(DialogTabs, { tabs: props.tabs ?? TABS, reading: props.reading, modelValue: tab.value, "onUpdate:modelValue": (next: string) => (tab.value = next), refused: refused.value }, {
      first: () => h("input", { "data-field": "name" }),
      second: () => h("input", { "data-field": "address" })
    }),
    { UTabs }
  );
  const classes = (value: string) => root.querySelector(`[data-dialog-panel=${value}]`)!.className.split(" ");
  const marked = () => [...root.querySelectorAll("[data-tab]")].filter((one) => one.querySelector("[data-tab-refused]") !== null).map((one) => one.getAttribute("data-tab"));
  const refuse = async (names: string[]) => {
    refused.value = names;
    await settled();
  };

  return { root, tab, classes, marked, refuse };
}

describe("a dialog's tabs", () => {
  test("keep every panel mounted in one place, the hidden ones taking their room unseen", async () => {
    const tabs = opened();
    const field = tabs.root.querySelector("[data-field=name]");

    expect(tabs.classes("first")).not.toContain("invisible");
    expect(tabs.classes("second")).toContain("invisible");
    expect(tabs.classes("second")).toContain("row-start-1");
    await press(tabs.root.querySelector("[data-tab=second]"));
    expect(tabs.classes("first")).toContain("invisible");
    expect(tabs.root.querySelector("[data-field=name]")).toBe(field);
  });

  test("open and mark the tab holding a refused field, again on a second refusal", async () => {
    const tabs = opened();

    await tabs.refuse(["port"]);
    expect(tabs.tab.value).toBe("second");
    expect(tabs.marked()).toEqual(["second"]);

    await press(tabs.root.querySelector("[data-tab=first]"));
    await tabs.refuse([]);
    expect(tabs.marked()).toEqual([]);
    await tabs.refuse(["port"]);
    expect(tabs.tab.value).toBe("second");
  });

  test("leave the reader where they are on a refusal that stands or names no field of theirs", async () => {
    const tabs = opened();

    await tabs.refuse(["port"]);
    await press(tabs.root.querySelector("[data-tab=first]"));
    await tabs.refuse(["port", "elsewhere"]);
    expect(tabs.tab.value).toBe("first");
  });

  test("open the tab holding a control the browser finds invalid", async () => {
    const tabs = opened();
    const address = tabs.root.querySelector<HTMLInputElement>("[data-field=address]")!;

    address.required = true;
    address.dispatchEvent(new Event("invalid", { bubbles: true }));
    await settled();
    expect(tabs.tab.value).toBe("second");
  });

  test("stand no row for a single tab", () => {
    expect(opened({ tabs: [TABS[0]!] }).root.querySelector("nav")).toBeNull();
  });

  test("draw a read dialog's panel once its tab is opened", async () => {
    const tabs = opened({ reading: true });

    expect(tabs.root.querySelector("[data-dialog-panel=second]")).toBeNull();
    await press(tabs.root.querySelector("[data-tab=second]"));
    expect(tabs.classes("first")).toContain("hidden");
  });
});
