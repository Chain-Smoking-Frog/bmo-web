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
// The lent tab shown, kept per screen in this browser, as the console panel's own tab is kept.
const LENT_TAB_KEY = "bmo-web.lent-side-tab";
// The scope of a screen that names none of its own, as a test's layout does.
const DEFAULT_SCREEN = "";
const chosen = shallowRef<string | null>(null);
// Whether the lent sharing tab shows the share page a link opened rather than its own list.
const sharing = shallowRef(false);
// The choices each screen left on its lent tabs, kept in memory and in the browser it chose them in.
const choices = new Map<string, string>();
let choicesRead = false;
let lenderScreen: string | null = null;

function readChoices(): void {
  if (choicesRead || !import.meta.client) return;

  choicesRead = true;

  try {
    const raw = window.localStorage.getItem(LENT_TAB_KEY);

    if (raw === null) return;

    const held: unknown = JSON.parse(raw);

    if (held === null || typeof held !== "object" || Array.isArray(held)) return;

    for (const [screen, value] of Object.entries(held as Record<string, unknown>)) {
      if (typeof value === "string") choices.set(screen, value);
    }
  } catch {
    // A browser that refuses storage keeps each choice in memory for this visit.
  }
}

function rememberChoice(screen: string, value: string): void {
  choices.set(screen, value);

  if (!import.meta.client) return;

  try {
    window.localStorage.setItem(LENT_TAB_KEY, JSON.stringify(Object.fromEntries(choices)));
  } catch {
    // A browser that refuses storage still keeps the choice for this visit.
  }
}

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
      if (next !== null) rememberChoice(lenderScreen ?? DEFAULT_SCREEN, next);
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
 *  beside the page, or its drawer opened on a narrow screen. `screenOf` names the screen standing now, whose choice
 *  is kept apart from every other screen's. */
export function provideConsoleSidePanel(reveal: () => void, openQuestions?: () => void, screenOf?: () => string): void {
  provide<ConsoleSidePanelOffer>(CONSOLE_SIDE_PANEL, {
    lend: (tabs) => {
      const screen = screenOf?.() ?? DEFAULT_SCREEN;

      readChoices();
      if (lenderScreen !== screen) sharing.value = false;
      lenderScreen = screen;
      chosen.value = choices.get(screen) ?? null;
      lender.value = tabs;

      return () => {
        if (lender.value === tabs) {
          lender.value = null;
          lenderScreen = null;
        }
      };
    },
    choose: (value) => {
      chosen.value = value;
      rememberChoice(lenderScreen ?? DEFAULT_SCREEN, value);
      sharing.value = false;
      reveal();
    },
    ...(openQuestions === undefined ? {} : { openQuestions })
  });
}
