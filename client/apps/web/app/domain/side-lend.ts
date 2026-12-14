import { computed, provide, shallowRef } from "vue";

import type { Component, ComputedRef, InjectionKey } from "vue";

/** The key a screen a unit brings borrows the console's side panel by (docs/web.md, 「The side panel」): where it is
 *  provided, the screen lends the panel tabs of its own, which stand in place of the console's three while the screen
 *  stands, and draws no right-hand panel of its own. */
export const CONSOLE_SIDE_PANEL = "bmo-console-side-panel";

/** One tab a screen lends the panel: its value, label and icon, a count drawn as a badge on the tab and on the folded
 *  strip, `wide` for one that stands at the artifacts tab's half-screen width, `shares` for the one a share page a
 *  link opens is read in, and the component drawn under it with its props. */
export interface LentSideTab {
  value: string;
  label: string;
  icon: string;
  count?: number;
  wide?: boolean;
  shares?: boolean;
  component: Component;
  props?: Record<string, unknown>;
}

/** What the console offers a screen of its side panel. `lend` takes the screen's tabs, read again as they change,
 *  and answers the release the screen calls as it goes; `choose` shows one lent tab, the panel unfolded or its drawer
 *  opened; `openQuestions`, offered where the reader answers questions, opens the place they are answered in. */
export interface ConsoleSidePanelOffer {
  lend: (tabs: () => LentSideTab[]) => () => void;
  choose: (value: string) => void;
  openQuestions?: () => void;
}

/** Where the panel a lent tab is drawn in stands, provided by the panel to what it draws. */
export const SIDE_PLACE: InjectionKey<"aside" | "drawer"> = Symbol("side-place");

// The tabs lent by the screen standing now, none while no screen lends any; one set at a time, the last lent.
const lender = shallowRef<(() => LentSideTab[]) | null>(null);
// The lent tab shown, kept across screens that lend a tab of the same value.
const chosen = shallowRef<string | null>(null);
// Whether the lent sharing tab shows the share page a link opened rather than its own list.
const sharing = shallowRef(false);

/** The tabs lent now, `null` while no screen lends any. */
export function useLentTabs(): ComputedRef<LentSideTab[] | null> {
  return computed(() => {
    const tabs = lender.value?.() ?? [];

    return tabs.length > 0 ? tabs : null;
  });
}

/** The lent tab shown: the one chosen where it is still lent, else the first. */
export function useLentTab() {
  const tabs = useLentTabs();

  return computed<string | null>({
    get: () => {
      const lent = tabs.value;

      if (lent === null) return null;

      return lent.some((one) => one.value === chosen.value) ? chosen.value : (lent[0]?.value ?? null);
    },
    set: (next) => {
      chosen.value = next;
      sharing.value = false;
    }
  });
}

/** Whether the lent sharing tab shows the share page a link opened. */
export function useLentSharing() {
  return sharing;
}

/** Where a screen lends a tab that reads shares, a share page a link opened goes to it: that tab chosen and the page
 *  shown in it. Answers whether one took it. */
export function shareInLent(): boolean {
  const tab = lender.value?.().find((one) => one.shares === true);

  if (tab === undefined) return false;

  chosen.value = tab.value;
  sharing.value = true;

  return true;
}

/** Offers the side panel to every screen under the layout. `reveal` shows the panel wherever it stands: unfolded
 *  beside the page, or its drawer opened on a narrow screen. */
export function provideConsoleSidePanel(reveal: () => void, openQuestions?: () => void): void {
  provide<ConsoleSidePanelOffer>(CONSOLE_SIDE_PANEL, {
    lend: (tabs) => {
      lender.value = tabs;

      return () => {
        if (lender.value === tabs) lender.value = null;
      };
    },
    choose: (value) => {
      chosen.value = value;
      sharing.value = false;
      reveal();
    },
    ...(openQuestions === undefined ? {} : { openQuestions })
  });
}
