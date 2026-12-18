import type { DrawerProps } from "@nuxt/ui";
import type { Ref } from "vue";

/** What a `UDrawer` is handed so that, once opened, it stays built and is only hidden while closed; before that
 * nothing of it stands (docs/web.md, 「The side panel」). */
export function useKeptDrawer(open: Ref<boolean>) {
  const opened = ref(false);
  const gone = ref(false);
  let opener: HTMLElement | null = null;

  watch(
    open,
    (now) => {
      if (!now) return;

      gone.value = false;

      if (import.meta.client) {
        opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        // The library hands the focus back to whatever held it as the content was built, which a kept drawer does
        // once: it is left none to remember, and each opening's own is handed back here.
        if (!opened.value) opener?.blur();
      }

      opened.value = true;
    },
    { immediate: true }
  );

  return computed(() => ({
    unmountOnHide: !opened.value,
    // Off the screen it drops the library's layer mark: the back gesture reads a marked, closed layer as one still
    // leaving, and would wait on it for good.
    content: gone.value ? ({ "data-dismissable-layer": undefined } as DrawerProps["content"]) : undefined,
    "onAfter:leave": () => {
      if (open.value) return;

      gone.value = true;

      const holding = document.activeElement;

      if (holding === document.body || holding?.closest("[role=dialog][data-state=closed]")) opener?.focus({ preventScroll: true });
    }
  }));
}
