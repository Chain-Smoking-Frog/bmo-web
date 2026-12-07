import { useOwnerChecks } from "~/domain/owner-checks";
import { useOpenQuestions, type QuestionCard } from "~/domain/questions";
import type { OwnerCheck } from "#shared/types";
import type { Translate } from "#shared/wording";

/** The side panel's tabs (docs/web.md, 「The side panel」). */
export type SideTab = "notices" | "todo" | "artifacts";

/** The tab the side panel shows, one for the aside and the drawer alike, kept for the browser's session. */
export function useSideTab() {
  return useState<SideTab>("side-tab", () => "todo");
}

/** What waits on the owner (docs/web.md, 「The side panel」): the questions put to him and the checks left to him on
 * items whose work is done, read once for every place that shows them. */
export interface OwnerNotices {
  questions: ComputedRef<QuestionCard[]>;
  checks: ComputedRef<OwnerCheck[]>;
  count: ComputedRef<number>;
}

export function useOwnerNotices(t: Translate): OwnerNotices {
  const { open } = useOpenQuestions(t);
  const { checks } = useOwnerChecks();

  return {
    questions: open,
    checks,
    count: computed(() => open.value.length + checks.value.length)
  };
}

/** The share page the artifacts tab shows, none before one is opened. */
export function useSideShare() {
  return useState<{ href: string; title: string } | null>("side-share", () => null);
}

/** Whether an address is one of the console's share pages, `<base>/<bundle>/share/<key>`, which open in the side
 * panel rather than leaving the console (docs/web.md, 「The side panel」). */
export function sharePage(href: string, origin: string, base: string): boolean {
  let url: URL;

  try {
    url = new URL(href, origin);
  } catch {
    return false;
  }

  const root = base.endsWith("/") ? base : `${base}/`;

  return url.origin === origin && url.pathname.startsWith(root) && /^[^/]+\/share\/[^/]+\/?$/.test(url.pathname.slice(root.length));
}

/** A press on a link to a share page anywhere in the console opens it in the artifacts tab, the drawer opened for it
 * where the side panel is not beside the page. */
export function useShareLinksInSide(openDrawer: () => void): void {
  const share = useSideShare();
  const tab = useSideTab();
  const base = useRuntimeConfig().app.baseURL;

  function pressed(event: MouseEvent): void {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;

    const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;

    if (link === null || !sharePage(link.href, window.location.origin, base)) return;

    event.preventDefault();
    share.value = { href: link.href, title: link.textContent?.trim() || link.href };
    tab.value = "artifacts";
    openDrawer();
  }

  onMounted(() => document.addEventListener("click", pressed, true));
  onBeforeUnmount(() => document.removeEventListener("click", pressed, true));
}
