import { describe, expect, mock, test } from "bun:test";
import { defineComponent, h, ref } from "vue";

import { load, mounted, press, settled, type, useDocument } from "../component-mount";

import type { PropType } from "vue";

// The records of a settings screen (docs/web.md, 「Settings screens」), the table stood in for.

const narrow = ref(false);
const screen = await import("bmo-ui/app/domain/screen");

mock.module("bmo-ui/app/domain/screen", () => ({ ...screen, useNarrow: () => narrow }));
useDocument();

const SettingsList = await load("SettingsList");

interface Row {
  id: string;
  name: string;
  note: string;
}

const Table = defineComponent({
  props: { data: { type: Array as PropType<Row[]>, required: true }, columns: { type: Array as PropType<{ accessorKey?: keyof Row; id?: string }[]>, required: true } },
  emits: ["select"],
  setup: (props, { slots, emit }) => () =>
    h(
      "table",
      props.data.map((row) =>
        h(
          "tr",
          { "data-row": row.id, onClick: () => emit("select", row) },
          props.columns.map((column) => {
            const id = column.id ?? column.accessorKey!;

            return h("td", { "data-column": id }, slots[`${id}-cell`]?.({ row: { original: row }, getValue: () => row[column.accessorKey!] }));
          })
        )
      )
    )
});

const rowsOf = (count: number): Row[] => Array.from({ length: count }, (_, at) => ({ id: `r${at}`, name: `record ${at}`, note: at === 3 ? "tucked" : "" }));

function opened(props: Record<string, unknown>, slots: Record<string, unknown> = {}) {
  const held = ref<Record<string, unknown>>({
    rows: rowsOf(9),
    columns: [{ accessorKey: "name", header: "name" }],
    rowKey: (row: Row) => row.id,
    fields: (row: Row) => [{ label: "", text: row.name, shown: true }, { label: "note", text: row.note, shown: false }],
    empty: "nothing kept",
    loadingLabel: "loading",
    ...props
  });
  const root = mounted(() => h(SettingsList, held.value, slots), {
    SettingsTable: Table,
    SearchHit: defineComponent({ props: { match: Object }, setup: (given) => () => (given.match?.hidden ? h("p", { "data-hit": "" }, given.match.hidden.label) : null) }),
    FailedRead: defineComponent({ props: { message: String }, emits: ["retry"], setup: (given, { emit }) => () => h("button", { "data-failed": "", onClick: () => emit("retry") }, given.message) })
  });
  const rows = () => [...root.querySelectorAll("[data-row], [data-list-row]")].map((row) => row.getAttribute("data-row") ?? row.getAttribute("data-list-row"));

  return { root, held, rows };
}

describe("a settings list", () => {
  test("counts its rows and searches them, hidden texts among them, past seven", async () => {
    const list = opened({});

    expect(list.root.querySelector("[data-list-count]")?.textContent).toBe("common.label.count 9");
    await type(list.root.querySelector("[data-list-search]"), "record 2");
    expect(list.rows()).toEqual(["r2"]);
    await type(list.root.querySelector("[data-list-search]"), "tucked");
    expect(list.rows()).toEqual(["r3"]);
    expect(list.root.querySelector("[data-hit]")?.textContent).toBe("note");
    await type(list.root.querySelector("[data-list-search]"), "none such");
    expect(list.root.querySelector("[data-empty]")?.textContent).toBe("common.status.no_match");

    // Rows down to seven take the search away, and its words with it.
    list.held.value = { ...list.held.value, rows: rowsOf(7) };
    await settled();
    expect(list.root.querySelector("[data-list-search]")).toBeNull();
    expect(list.rows()).toHaveLength(7);
  });

  test("says in one place that it is being read, that the read failed and that it is empty", async () => {
    const list = opened({ rows: null });

    expect(list.root.querySelector("[data-failed]")).toBeNull();
    expect(list.root.querySelector("table, [data-empty]")).toBeNull();

    let retried = 0;

    list.held.value = { ...list.held.value, failure: "unread", onRetry: () => (retried += 1) };
    await settled();
    await press(list.root.querySelector("[data-failed]"));
    expect(retried).toBe(1);

    list.held.value = { ...list.held.value, rows: rowsOf(2) };
    await settled();
    expect(list.root.querySelector("[data-failed]")?.textContent).toBe("unread");
    expect(list.rows()).toEqual(["r0", "r1"]);

    list.held.value = { ...list.held.value, rows: [], failure: "" };
    await settled();
    expect(list.root.querySelector("[data-empty]")?.textContent).toBe("nothing kept");
  });

  test("unfolds a row's texts on its press, or hands the press to a screen that takes it", async () => {
    const list = opened({ rows: rowsOf(1) });
    const text = () => list.root.querySelector("[data-column=name] .break-words")!.className;

    expect(text()).toContain("line-clamp-3");
    await press(list.root.querySelector("[data-row]"));
    expect(text()).not.toContain("line-clamp-3");

    const taken: string[] = [];
    const chosen = opened({ rows: rowsOf(1), selectable: true, onSelect: (row: Row) => taken.push(row.id) });

    await press(chosen.root.querySelector("[data-row]"));
    expect(taken).toEqual(["r0"]);
    expect(chosen.root.querySelector("[data-column=name] .break-words")!.className).toContain("line-clamp-3");
  });

  test("draws two lines and the row's presses on a narrow screen, a press on an action leaving the row alone", async () => {
    narrow.value = true;

    const taken: string[] = [];
    const list = opened(
      { rows: rowsOf(1), selectable: true, onSelect: () => taken.push("row") },
      {
        title: ({ row }: { row: Row }) => h("span", row.name),
        sub: () => h("span", "second line"),
        actions: () => h("button", { "data-action": "", onClick: () => taken.push("action") })
      }
    );

    expect(list.root.querySelector("table")).toBeNull();
    expect(list.root.querySelector("[data-list-row] [role=button]")?.textContent).toBe("record 0second line");
    expect(list.root.querySelector("[role=button] [data-action]")).toBeNull();
    await press(list.root.querySelector("[data-action]"));
    await press(list.root.querySelector("[role=button]"));
    expect(taken).toEqual(["action", "row"]);
    narrow.value = false;
  });

  test("neither counts nor searches the pages read so far", () => {
    const list = opened({ paged: true });

    expect(list.root.querySelector("[data-list-search], [data-list-count]")).toBeNull();
    expect(list.rows()).toHaveLength(9);
  });

  test("clears the words that would hide a record just saved", async () => {
    const list = ref<{ reveal: (row: Row) => void } | null>(null);
    const rows = rowsOf(9);
    const root = mounted(() => h(SettingsList, { ref: list, rows, columns: [{ accessorKey: "name", header: "name" }], rowKey: (row: Row) => row.id, fields: (row: Row) => [{ label: "", text: row.name, shown: true }], empty: "nothing kept", loadingLabel: "loading" }), { SettingsTable: Table });
    const search = () => root.querySelector<HTMLInputElement>("[data-list-search]")!;

    await type(search(), "record 2");
    list.value!.reveal(rows[2]!);
    await settled();
    expect(search().value).toBe("record 2");
    list.value!.reveal(rows[5]!);
    await settled();
    expect(search().value).toBe("");
  });
});
