import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { computed, createSSRApp, defineComponent, h, nextTick, readonly, ref, watch } from "vue";
import { renderToString } from "vue/server-renderer";

import "../../support/render-page";
import { moneyText } from "../../../apps/web/app/domain/usage";

import type { Component } from "vue";
import type { UsageView } from "../../../apps/web/shared/types";

// The title bar's usage panel (docs/web.md, 「Usage in the title bar」).

const UsageMeters = ((await import(new URL("../../../apps/web/app/components/UsageMeters.vue", import.meta.url).pathname)) as { default: Component }).default;
const UsageFigures = ((await import(new URL("../../../apps/web/app/components/UsageFigures.vue", import.meta.url).pathname)) as { default: Component }).default;

// The view the panel reads in this file's rendered check: one road that keeps a balance and nothing else.
let panelView: UsageView = {
  active: null,
  roads: [{ provider: "provider-y", label: "Provider Y", balance: { amount: 3, currency: "USD", seenAt: 0, requests: null } }],
  accounts: [],
  agents: [],
  contexts: [],
  platform: null,
  people: []
};

const translate = (key: string, named?: Record<string, unknown>): string => (named === undefined ? key : `${key}${JSON.stringify(named)}`);
const realSetInterval = globalThis.setInterval;
const globals: Record<string, unknown> = globalThis;

beforeAll(() => {
  GlobalRegistrator.register();
  globals.setInterval = () => 0;
  Object.assign(globalThis, {
    computed,
    ref,
    watch,
    readonly,
    nextTick,
    inject: () => null,
    provide: () => {},
    onMounted: () => {},
    onScopeDispose: () => {},
    useState: <T>(_key: string, init?: () => T) => ref(init?.()),
    useI18n: () => ({ t: translate }),
    useFetch: (url: string) => ({ data: ref(url === "/api/usage" ? panelView : []), refresh: async () => {}, status: ref("success"), error: ref(null) }),
    useNuxtData: () => ({ data: ref(null) }),
    $fetch: async () => ({ state: { pins: [] } })
  });
});

afterAll(async () => {
  globalThis.setInterval = realSetInterval;
  await GlobalRegistrator.unregister();
});

const slot = defineComponent({ setup: (_, { slots }) => () => h("div", [slots.default?.(), slots.content?.()]) });

async function renderPanel(view: UsageView): Promise<HTMLElement> {
  panelView = view;
  const app = createSSRApp({ render: () => h(UsageMeters) });

  app.config.globalProperties.$t = (key: string) => translate(key);
  app.component("UsageFigures", UsageFigures);
  for (const name of ["UPopover", "UTooltip", "UButton", "UIcon", "SkeletonStatus", "SkeletonBar", "UAlert", "ContentSkeleton", "SkeletonLine", "ReadFailure", "EmptyState", "USeparator", "UsagePinButton", "UsageTitleSegment", "UsageSourcesSection", "UProgress", "HintTip"]) {
    app.component(name, slot);
  }

  const holder = document.createElement("div");

  holder.innerHTML = await renderToString(app);

  return holder;
}

describe("a provider that keeps a balance on its own road", () => {
  test("stands in the panel under its name, with its balance as a row of its own", async () => {
    const balance = { amount: 3, currency: "USD", seenAt: 0, requests: null };
    const shown = await renderPanel({
      active: null,
      roads: [{ provider: "provider-y", label: "Provider Y", balance }],
      accounts: [],
      agents: [],
      contexts: [],
      platform: null,
      people: []
    });
    const text = shown.textContent ?? "";

    expect(text).toContain("Provider Y");
    expect(text).toContain("usage.label.balance");
    expect(text).toContain(moneyText(balance));
  });
});
