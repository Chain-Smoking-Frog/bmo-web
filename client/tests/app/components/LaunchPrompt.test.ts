import { beforeAll, describe, expect, test } from "bun:test";
import { defineComponent, h, ref } from "vue";

import { globalsRestoredAfter } from "../../support/globals";
import { load, mounted, press, useDocument } from "../component-mount";

useDocument();
globalsRestoredAfter(["$fetch", "useState", "useUserSession"]);

const sent: { url: string; body: unknown }[] = [];

beforeAll(() => {
  Object.assign(globalThis, {
    $fetch: async (url: string, options: { body: unknown }) => void sent.push({ url, body: options.body }),
    useState: (_key: string, initial: () => unknown) => ref(initial()),
    useUserSession: () => ({ user: ref({ id: 1 }) })
  });
});

const LaunchPrompt = await load("LaunchPrompt");
const ChatComposer = defineComponent({
  emits: ["submit"],
  setup(_, { emit, expose }) {
    expose({ clear: () => undefined });

    return () => h("button", { onClick: () => emit("submit", { text: "  hi  ", files: [] }) });
  }
});

describe("what is typed on a worker's screen", () => {
  test("is sent once to that worker and launches nothing", async () => {
    const root = mounted(() => h(LaunchPrompt, { agent: "worker", worker: "w-1", link: "reachable" }), { ChatComposer });

    await press(root.querySelector("button"));

    expect(sent).toEqual([{ url: "/api/worker-word", body: { text: "hi", worker: "w-1" } }]);
  });
});
