import { describe, expect, test } from "bun:test";
import { defineComponent, h } from "vue";

import { load, mounted, press, useDocument } from "../component-mount";

useDocument();

const ConfirmDialog = await load("ConfirmDialog");
const UModal = defineComponent({ setup: (_, { slots }) => () => h("div", slots.footer?.()) });

describe("the question asked before an action", () => {
  test("answers yes through the confirm button and no through cancel", async () => {
    const answers: boolean[] = [];
    const root = mounted(() => h(ConfirmDialog, { title: "Delete it?", confirm: "Delete", onClose: (taken: boolean) => answers.push(taken) }), { UModal });
    const button = (label: string) => [...root.querySelectorAll("button")].find((one) => one.textContent === label)!;

    await press(button("common.action.cancel"));
    await press(button("Delete"));

    expect(answers).toEqual([false, true]);
  });
});
