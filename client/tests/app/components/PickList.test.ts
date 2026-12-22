import { describe, expect, test } from "bun:test";
import { h, ref } from "vue";

import { load, mounted, press, type, useDocument } from "../component-mount";

// Several chosen from a searched list of one height (docs/web.md, 「Settings screens」).

useDocument();

const PickList = await load("PickList");
const ITEMS = [
  { value: "a", label: "alpha", description: "reads files", badge: "built-in" },
  { value: "b", label: "bravo", disabled: true },
  ...["c", "d", "e", "f", "g", "h"].map((value) => ({ value, label: `item ${value}` }))
];

function opened(start: string[], items = ITEMS, disabled = false) {
  const chosen = ref(start);
  const root = mounted(() => h(PickList, { modelValue: chosen.value, "onUpdate:modelValue": (next: string[]) => (chosen.value = next), items, label: "tools", disabled }));
  const rows = () => [...root.querySelectorAll("[data-pick]")].map((row) => row.getAttribute("data-pick"));
  const row = (value: string) => root.querySelector(`[data-pick="${value}"]`);
  const count = () => root.querySelector("[data-pick-count]")?.textContent;

  return { root, chosen, rows, row, count };
}

describe("a pick list", () => {
  test("searches the names, the descriptions and the marks past seven choices", async () => {
    const list = opened([]);
    const search = list.root.querySelector("[data-pick-search]");

    await type(search, "reads");
    expect(list.rows()).toEqual(["a"]);
    await type(search, "built");
    expect(list.rows()).toEqual(["a"]);
    await type(search, "nothing");
    expect(list.root.querySelector("[data-empty]")?.textContent).toBe("common.status.no_match");
    expect(opened([], ITEMS.slice(0, 7)).root.querySelector("[data-pick-search]")).toBeNull();
  });

  test("chooses and lets go by a press on a row, each row keeping its place", async () => {
    const list = opened(["c"]);
    const order = list.rows();

    await press(list.row("a"));
    expect(list.chosen.value).toEqual(["c", "a"]);
    expect(list.row("a")?.getAttribute("aria-checked")).toBe("true");
    expect(list.count()).toBe("common.label.picked_of 2/8");
    await press(list.row("c"));
    expect(list.chosen.value).toEqual(["a"]);
    expect(list.rows()).toEqual(order);
  });

  test("shows the chosen alone on a press, a row taken off then staying", async () => {
    const list = opened(["c", "d"]);

    await press(list.root.querySelector("[data-pick-only]"));
    expect(list.rows()).toEqual(["c", "d"]);
    await press(list.row("c"));
    expect(list.rows()).toEqual(["c", "d"]);
    expect(list.row("c")?.getAttribute("aria-checked")).toBe("false");
  });

  test("holds a locked row, and every row of a list held whole", async () => {
    const list = opened(["b"]);

    expect(list.row("b")?.hasAttribute("disabled")).toBe(true);
    await press(list.row("a"));
    expect(list.chosen.value).toEqual(["b", "a"]);

    const held = opened([], ITEMS, true);

    expect([...held.root.querySelectorAll("[data-pick]")].every((row) => row.hasAttribute("disabled"))).toBe(true);
  });

  test("keeps a chosen value the list no longer offers, counted and marked, until it is taken off", async () => {
    const list = opened(["gone"]);

    expect(list.row("gone")?.textContent).toContain("common.label.gone_choice");
    expect(list.count()).toBe("common.label.picked_of 1/9");
    await press(list.row("a"));
    expect(list.chosen.value).toEqual(["gone", "a"]);
    await press(list.row("gone"));
    expect(list.chosen.value).toEqual(["a"]);
    expect(list.row("gone")).toBeNull();
  });
});
