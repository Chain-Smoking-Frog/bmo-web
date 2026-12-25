import { computed, markRaw, provide, shallowReactive } from "vue";

import type { ConsolePanel, ConsoleScreen } from "#shared/console-bundles";
import type { ConsoleBundleModule } from "bmo-ui/shared/console-manifest";
import type { Component, ComputedRef, Ref } from "vue";

/** The key a screen reads the panels of the reader's bundles by (docs/web.md, 「Panels」). */
export const CONSOLE_PANELS = "bmo-console-panels";

export interface DrawnPanel {
  service: string;
  name: string;
  title: string;
  icon: string;
  component: Component;
}

export interface ConsolePanelOffer {
  at: (place: string) => ComputedRef<DrawnPanel[]>;
  // Whether a panel's bundle was asked for and did not load, for a screen that lists a panel before it is drawn.
  missing: (service: string, name: string) => boolean;
}

export const NO_PANELS: ConsolePanelOffer = { at: () => computed(() => []), missing: () => false };

/** The panels the reader's screens declare at a place, known before any bundle has loaded. */
export function declaredPanels(screens: readonly ConsoleScreen[], place: string): (ConsolePanel & { service: string })[] {
  return screens.flatMap((screen) => (screen.panels ?? []).filter((panel) => panel.place === place));
}

type BundleLoad = (screen: ConsoleScreen) => Promise<ConsoleBundleModule>;

/** Offers the panels of the reader's bundles to every screen under the layout. */
export function provideConsolePanels(screens: Readonly<Ref<readonly ConsoleScreen[]>>, load: BundleLoad): void {
  provide(CONSOLE_PANELS, consolePanels(screens, load));
}

/** The panels of the screens at a place, each listed once its bundle has loaded and left out where it does not. */
export function consolePanels(screens: Readonly<Ref<readonly ConsoleScreen[]>>, load: BundleLoad): ConsolePanelOffer {
  const loaded = shallowReactive(new Map<string, Component>());
  const asked = new Set<string>();
  const failed = shallowReactive(new Set<string>());

  async function ask(key: string, screen: ConsoleScreen, panel: ConsolePanel): Promise<void> {
    try {
      const component = (await load(screen)).panels?.[panel.name];

      if (component === undefined) throw new Error("the module exports no such panel");

      loaded.set(key, markRaw(component));
    } catch (error) {
      failed.add(`${panel.service}/${panel.name}`);
      console.error(`console bundles: the panel ${panel.name} of ${screen.name} is left out:`, error);
    }
  }

  function drawn(screen: ConsoleScreen, panel: ConsolePanel): DrawnPanel[] {
    const key = `${screen.module} ${panel.name}`;

    // A bundle is loaded in the browser alone.
    if (!asked.has(key) && "window" in globalThis) {
      asked.add(key);
      void ask(key, screen, panel);
    }

    const component = loaded.get(key);

    return component === undefined ? [] : [{ service: panel.service, name: panel.name, title: panel.title, icon: panel.icon, component }];
  }

  return {
    missing: (service, name) => failed.has(`${service}/${name}`),
    at: (place) =>
      computed(() => screens.value.flatMap((screen) => (screen.panels ?? []).filter((panel) => panel.place === place).flatMap((panel) => drawn(screen, panel))))
  };
}
