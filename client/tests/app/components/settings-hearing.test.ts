import { beforeAll, describe, expect, mock, test } from "bun:test";
import { defineComponent, h, onMounted } from "vue";

import { globalsRestoredAfter } from "../../support/globals";
import { load, mounted, press, settled, type, useDocument } from "../component-mount";

import type { Component } from "vue";

useDocument();
globalsRestoredAfter(["$fetch", "onMounted"]);

let answer = false;

// The question stands on Nuxt's own modules, so its answer is the test's.
mock.module(new URL("../../../apps/web/app/domain/confirm.ts", import.meta.url).pathname, () => ({ useConfirm: () => async () => answer }));

const sent: { method: string; query?: unknown }[] = [];

beforeAll(() => {
  Object.assign(globalThis, {
    onMounted,
    $fetch: async (_url: string, options?: { method: string; query?: unknown }) => {
      if (options !== undefined) sent.push({ method: options.method, query: options.query });

      return [{ heard: "wrong", meant: "right", hitCount: 0 }];
    }
  });
});

const SettingsHearing = await load("SettingsHearing");

const passed = (tag: string) => defineComponent({ inheritAttrs: false, setup: (_, { attrs, slots }) => () => h(tag, attrs, slots.default?.()) });
const STAND_INS: Record<string, Component> = {
  SettingsGroup: defineComponent({ setup: (_, { slots }) => () => h("div", [slots.aside?.(), slots.default?.()]) }),
  SettingsList: defineComponent({
    props: { rows: { type: Array, required: true } },
    setup: (props, { slots }) => () => h("ul", props.rows.map((row) => h("li", slots.actions?.({ row }))))
  }),
  SettingsDialog: passed("div"),
  IconButton: passed("button"),
  UForm: passed("form"),
  UFormField: passed("div"),
  UAlert: passed("div"),
  FailedRead: passed("div"),
  SkeletonBar: passed("div")
};

async function opened(): Promise<HTMLElement> {
  sent.length = 0;

  const root = mounted(() => h(SettingsHearing), STAND_INS);

  await settled();

  return root;
}

describe("the hearing corrections", () => {
  test("are deleted by one request, and only once the question is answered yes", async () => {
    const root = await opened();

    answer = false;
    await press(root.querySelector("[data-hearing-delete]"));
    expect(sent).toEqual([]);

    answer = true;
    await press(root.querySelector("[data-hearing-delete]"));
    expect(sent).toEqual([{ method: "DELETE", query: { heard: "wrong" } }]);
  });

  test("are not written with either side empty", async () => {
    const root = await opened();
    const input = (side: string) => root.querySelector(`[data-hearing-input="${side}"]`);
    const submit = async () => {
      root.querySelector("form")!.dispatchEvent(new Event("submit"));
      await settled();
    };

    for (const [heard, meant] of [["", "right"], ["wrong", ""]] as const) {
      await type(input("heard"), heard);
      await type(input("meant"), meant);
      await submit();
    }

    expect(sent).toEqual([]);

    await type(input("meant"), "right");
    await submit();
    expect(sent.map((one) => one.method)).toEqual(["PUT"]);
  });
});
