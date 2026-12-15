import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { computed, defineComponent, h, inject, nextTick, onMounted, onScopeDispose, provide, readonly, ref, shallowRef, watch } from "vue";

import "../../support/render-page";
import { createApp } from "../document-app";

import type { Component, PropType } from "vue";
import type { MapNode } from "../../../apps/web/app/domain/research-map";
import type { ResearchRunDetail, ResearchRunMap } from "../../../apps/web/shared/research";

// A run's mind map in its sheet (docs/web.md, 「Research screen」): an empty line while the run has no map, the map
// with what it lacks marked once it has one, read again each time the run is. The canvas is stood in for.

const reads: string[] = [];
let answer: ResearchRunMap | null = null;

const View = ((await import(new URL("../../../apps/web/app/components/ResearchRunMapView.vue", import.meta.url).pathname)) as { default: Component }).default;

beforeAll(() => {
  GlobalRegistrator.register();
  Object.assign(globalThis, {
    computed,
    inject,
    nextTick,
    onMounted,
    onScopeDispose,
    provide,
    readonly,
    ref,
    shallowRef,
    watch,
    useI18n: () => ({ t: (key: string) => key }),
    useRuntimeConfig: () => ({ app: { baseURL: "/" } }),
    // The failed-read helper listens to the console's event stream, which no test stands.
    EventSource: class {
      addEventListener(): void {}
      close(): void {}
    },
    $fetch: async (path: string) => {
      reads.push(path);
      if (answer === null) throw { statusCode: 404, data: { message: "no map yet" } };

      return answer;
    }
  });
});

afterAll(async () => {
  await GlobalRegistrator.unregister();
});

const settled = async (): Promise<void> => {
  for (let turn = 0; turn < 5; turn += 1) await nextTick();
};

const detail = (): ResearchRunDetail => ({ run: { runId: 7 } as ResearchRunDetail["run"], lines: [] });

describe("a run's mind map", () => {
  test("says there is none, then draws it as the run is read again", async () => {
    const shown = ref(detail());
    const app = createApp({ render: () => h(View, { detail: shown.value }) });
    const root = document.createElement("div");

    app.config.globalProperties.$t = (key: string) => key;
    app.component("EmptyState", defineComponent({ props: { text: { type: String, required: true } }, setup: (props) => () => h("p", { "data-empty": "" }, props.text) }));
    app.component("ReadFailure", defineComponent({ setup: () => () => h("span") }));
    app.component("SkeletonStatus", defineComponent({ setup: () => () => h("span") }));
    app.component("SkeletonBar", defineComponent({ setup: () => () => h("span") }));
    app.component(
      "ResearchMapCanvas",
      defineComponent({
        props: { subject: { type: String, required: true }, nodes: { type: Array as PropType<MapNode[]>, required: true } },
        setup: (props) => () => h("ul", { "data-subject": props.subject }, props.nodes.map((one) => h("li", `${one.title}:${one.note ?? ""}`)))
      })
    );
    document.body.replaceChildren(root);
    app.mount(root);
    await settled();
    expect(root.querySelector("[data-empty]")?.textContent).toBe("no map yet");

    answer = { subject: "a thing", nodes: [{ key: "a", name: "A", parent: null, required: true, stands: false }], links: [] };
    shown.value = detail();
    await settled();

    expect(reads).toEqual(["/api/research/runs/7/map", "/api/research/runs/7/map"]);
    expect(root.querySelector("[data-subject]")?.getAttribute("data-subject")).toBe("a thing");
    expect(root.querySelector("li")?.textContent).toBe("A:research.label.node_missing");
    expect(root.querySelector("[data-empty]")).toBeNull();
    app.unmount();
  });
});
