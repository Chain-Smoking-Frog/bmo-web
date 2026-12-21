import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { computed, createSSRApp, defineComponent, h } from "vue";
import { renderToString } from "vue/server-renderer";

import "../../support/render-page";
import { stepLook } from "../../../apps/web/app/domain/stepper";

import type { Component } from "vue";
import type { Stage } from "../../../apps/web/app/domain/stepper";

// The one vertical stepper work progress is read on (docs/web.md, 「The progress stepper」): a stage a step, with its
// dot, title, owner, model and time, a stage of several tasks holding them as sub-stages, and no body that folds. The
// component is rendered as the server renders it, with the library's stepper and icon stood in for; where it stands
// is read off the files that ship.

Object.assign(globalThis, { computed, useI18n: () => ({ t: (key: string) => key }) });

const read = async (path: string): Promise<string> => Bun.file(new URL(path, import.meta.url)).text();
const logView = await read("../../../apps/web/app/components/AgentLogView.vue");
const workView = await read("../../../apps/web/app/components/WorkView.vue");
const detail = await read("../../../apps/web/app/components/TodoItemDetail.vue");
const Stepper = ((await import(new URL("../../../apps/web/app/components/StageStepper.vue", import.meta.url).pathname)) as { default: Component }).default;

// The library's stepper draws every item's indicator, title and description slots, as the library's does.
const UStepper = defineComponent({
  props: { items: { type: Array, required: true } },
  setup(props, { slots }) {
    return () =>
      h(
        "ol",
        (props.items as { value: string }[]).map((item) =>
          h("li", { "data-item": item.value }, [slots.indicator?.({ item }), slots.title?.({ item }), slots.description?.({ item })])
        )
      );
  }
});
const UIcon = defineComponent({
  props: { name: { type: String, required: true } },
  setup(props) {
    return () => h("i", { "data-icon": props.name });
  }
});

const sub = (key: string, state: Stage["state"]): Stage => ({ key, state, stateLabel: `state-${state}`, title: `sub-${key}`, owner: "scout", model: "model-a", seconds: 5, waited: null, rejections: 0, figures: null, unrecorded: false, runningFrom: null, subs: [] });
const STAGES: Stage[] = [
  { key: "a", state: "done", stateLabel: "state-done", title: "stage-a", owner: "scout", model: "model-a", seconds: 75, waited: null, rejections: 0, figures: null, unrecorded: false, runningFrom: null, subs: [sub("a1", "done"), sub("a2", "done")] },
  { key: "b", state: "running", stateLabel: "state-running", title: "stage-b", owner: "builder", model: "model-b", seconds: 3, waited: null, rejections: 2, figures: null, unrecorded: false, runningFrom: null, subs: [] },
  { key: "c", state: "pending", stateLabel: "state-pending", title: "stage-c", owner: "builder", model: "", seconds: null, waited: null, rejections: 0, figures: null, unrecorded: false, runningFrom: null, subs: [] }
];

// The shared kinds' labels, as the key-reading translator writes each named figure.
const KINDS = ["usage.label.figure", "usage.label.figure"];

// A stage whose runs reported everything, one whose road reported no tokens, and one the runs named none for.
const WITH_FIGURES: Stage[] = [
  {
    ...STAGES[0]!,
    key: "full",
    figures: { seconds: 120, tools: 7, spent: { inputTokens: 1000, outputTokens: 500, cacheReadTokens: 200, cacheWriteTokens: 20 } },
    subs: []
  },
  { ...STAGES[0]!, key: "no-tokens", figures: { seconds: 60, tools: null, spent: null }, subs: [] },
  { ...STAGES[2]!, key: "bare", figures: null, subs: [] }
];

beforeAll(() => {
  GlobalRegistrator.register();
});

afterAll(async () => {
  await GlobalRegistrator.unregister();
});

async function render(stages: readonly Stage[]): Promise<HTMLElement> {
  const app = createSSRApp({ render: () => h(Stepper, { stages, label: "stages-label" }) });

  app.component("UStepper", UStepper);
  app.component("UIcon", UIcon);
  app.component("UBadge", defineComponent({ props: { label: String }, setup: (props) => () => h("span", { "data-stage-rejections": "" }, props.label) }));
  app.component("UTooltip", defineComponent({ props: { text: String }, setup: (props, { slots }) => () => h("span", { "data-tooltip": props.text }, slots.default?.()) }));
  // The console's shared kinds bar, stood in for by what it was handed: its own tests hold how it draws.
  app.component("UsageSplit", defineComponent({ props: { tally: Object }, setup: (props) => () => h("span", { "data-usage-split": JSON.stringify(props.tally) }) }));
  app.config.globalProperties.$t = (key: string) => key;

  const holder = document.createElement("div");

  holder.innerHTML = await renderToString(app);

  return holder;
}

const shown_tip_of = (holder: HTMLElement, key: string): string | null | undefined =>
  holder.querySelector(`[data-item="${key}"] [data-stage-figures]`)?.parentElement?.getAttribute("data-tooltip");

describe("the stage stepper", () => {
  test("a stage wears its state's dot, its title, its owner, its model and its time", async () => {
    const shown = await render(STAGES);
    const items = [...shown.querySelectorAll("[data-item]")];

    expect(items.map((item) => item.getAttribute("data-item"))).toEqual(["a", "b", "c"]);
    expect(items.map((item) => item.querySelector("i")?.getAttribute("data-icon"))).toEqual(STAGES.map((stage) => stepLook(stage.state).icon));
    expect(items[0]!.textContent).toContain("stage-a");
    expect(items[0]!.textContent).toContain("scout · model-a");
    expect(items[1]!.querySelector("[data-stage]")?.getAttribute("data-stage")).toBe("running");
    // A stage not begun carries no time.
    expect(items[2]!.querySelector(".tabular-nums")).toBeNull();
  });

  test("a stage its review sent back says how many times, and one never sent back says nothing", async () => {
    const shown = await render(STAGES);

    expect(shown.querySelector('[data-item="b"] [data-stage-rejections]')?.textContent).toBe("todo.label.step_rejections");
    expect(shown.querySelector('[data-item="a"] [data-stage-rejections]')).toBeNull();
  });

  test("a stage of several tasks holds them as sub-stages, each pressable on its own", async () => {
    const shown = await render(STAGES);
    const subs = [...shown.querySelectorAll('[data-item="a"] [data-substage]')];

    expect(subs.map((one) => one.textContent?.includes("sub-a"))).toEqual([true, true]);
    expect(shown.querySelectorAll("[data-substage]").length).toBe(2);
  });

  test("a reader who cannot see the list is told how many stages the work holds", async () => {
    const shown = await render(STAGES);
    const spoken = shown.querySelector("[data-stage-progress]");

    expect(spoken?.getAttribute("role")).toBe("status");
    expect(spoken?.className).toContain("sr-only");
    expect(spoken?.textContent).toBe("common.status.stages_total");
    // It leads the stages it counts, standing beside the list rather than inside it.
    expect(shown.querySelector("[data-stage-stepper]")?.firstElementChild).toBe(spoken);
    expect(spoken?.nextElementSibling?.querySelector("[data-item]")).not.toBeNull();
  });

  test("a stage whose runs reported says its tokens whole and its calls, the kinds apart, the whole behind them", async () => {
    const shown = await render(WITH_FIGURES);
    const full = shown.querySelector('[data-item="full"] [data-stage-figures]');

    expect(full?.textContent).toBe(["todo.label.step_tokens", "agents.label.job_tools"].join(" · "));
    expect(shown_tip_of(shown, "full")).toBe(["todo.label.step_time", "usage.label.total", "agents.label.job_tools"].join(" · "));
    // Under it the four kinds apart, as the console's shared kinds bar of the stage's own tokens and their whole.
    const bar = shown.querySelector('[data-item="full"] [data-stage-tokens] [data-usage-split]')?.getAttribute("data-usage-split");

    expect(JSON.parse(bar ?? "null")).toEqual({ ...WITH_FIGURES[0]!.figures!.spent, tokens: 1720 });
    // What no run reported reads as a dash; the span still stands behind the tooltip.
    const bare = shown.querySelector('[data-item="no-tokens"] [data-stage-figures]');

    expect(bare?.textContent).toBe("— · —");
    expect(shown_tip_of(shown, "no-tokens")).toBe("todo.label.step_time");
    expect(shown.querySelector('[data-item="no-tokens"] [data-stage-tokens]')).toBeNull();
    // A stage the runs name no figures for stands neither line-word nor dash.
    expect(shown.querySelector('[data-item="bare"] [data-stage-figures]')).toBeNull();
    // A reader who cannot see the line hears the figures beside the state and the title.
    expect(shown.querySelector('[data-item="full"] [data-stage]')?.getAttribute("aria-label")).toBe(
      ["state-done", "stage-a", "todo.label.step_time", "todo.label.step_tokens · agents.label.job_tools", ...KINDS].join(" · ")
    );
    expect(shown.querySelector('[data-item="bare"] [data-stage]')?.getAttribute("aria-label")).toBe("state-pending · stage-c");
  });

  test("a stage its job waited for says the time worked and the wait apart, to the eye, the tooltip and the ear", async () => {
    const shown = await render([{ ...STAGES[0]!, waited: 40, subs: [] }, { ...STAGES[1]!, seconds: null, waited: 40 }, { ...STAGES[2]!, waited: 0 }]);
    const said = (key: string) => shown.querySelector(`[data-item="${key}"] [data-stage-waited]`);
    const both = "todo.label.step_time · todo.label.step_waited";

    expect(said("a")?.textContent).toBe(both);
    expect(said("a")?.parentElement?.getAttribute("data-tooltip")).toBe(both);
    expect(shown.querySelector('[data-item="a"] [data-stage]')?.getAttribute("aria-label")).toBe(`state-done · stage-a · ${both}`);
    expect(said("b")?.textContent).toBe("todo.label.step_waited");
    expect(said("c")).toBeNull();
  });

  test("no stage folds and none has a body", async () => {
    const shown = await render(STAGES);

    expect(shown.querySelector("[aria-expanded]")).toBeNull();
    expect(shown.querySelector("[data-collapsible]")).toBeNull();
  });

  test("stands in an item's progress and in the work view, and a log is no stepper", () => {
    expect(detail).toContain('<StageStepper v-if="plannedStages.length > 0"');
    expect(workView).toContain(':stages="stages"');
    expect(logView).not.toContain("Stepper");
  });
});
