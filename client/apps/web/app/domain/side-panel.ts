import { getCurrentInstance } from "vue";

import { useHeldItems } from "~/domain/held-items";
import { markedFirst, useNoticeMarks } from "~/domain/notice-marks";
import { noticeKeys, unreadCount, useNoticeReads } from "~/domain/notice-reads";
import { useOwnerChecks } from "~/domain/owner-checks";
import { shareInLent } from "~/domain/side-lend";
import { useSystemNotices, type SystemNotice } from "~/domain/system-notices";
import { useOpenQuestions, type QuestionCard } from "~/domain/questions";
import type { HeldItem, OwnerCheck } from "#shared/types";
import type { Translate } from "#shared/wording";

/** The side panel's tabs (docs/web.md, 「The side panel」). */
export type SideTab = "notices" | "todo" | "artifacts";

// The tab the reader chose, kept in the browser they chose it in, as the panel's width and folding are, so the panel
// stands on the tab they left it.
const SIDE_TAB_KEY = "bmo-web.side-tab";

let restoredTab = false;

/** The tab the side panel shows, one for the aside and the drawer alike: the choice is kept in the browser it was
 * made in, so the panel opens on the tab the reader last left it — folded and opened again, the browser reloaded —
 * and it is TODO until another is chosen. */
export function useSideTab() {
  const kept = useState<SideTab>("side-tab", () => "todo");

  // The choice kept in this browser is put back once the component asking for it has mounted: the server drew the
  // default, and a value put back before hydration leaves the attributes the server drew standing on the elements.
  if (import.meta.client && !restoredTab) {
    restoredTab = true;

    const restore = (): void => {
      const held = readSideTab();

      if (held !== null) kept.value = held;
    };

    if (getCurrentInstance() === null) restore();
    else onMounted(restore);
  }

  return computed<SideTab>({
    get: () => kept.value,
    set: (next) => {
      kept.value = next;
      storeSideTab(next);
    }
  });
}

function isSideTab(value: unknown): value is SideTab {
  return value === "notices" || value === "todo" || value === "artifacts";
}

function readSideTab(): SideTab | null {
  try {
    const raw = window.localStorage.getItem(SIDE_TAB_KEY);

    if (raw === null) return null;

    const held: unknown = JSON.parse(raw);

    return isSideTab(held) ? held : null;
  } catch {
    return null;
  }
}

function storeSideTab(tab: SideTab): void {
  if (!import.meta.client) return;

  try {
    window.localStorage.setItem(SIDE_TAB_KEY, JSON.stringify(tab));
  } catch {
    // A browser that refuses storage still keeps the choice for this visit.
  }
}

/** What waits on the owner (docs/web.md, 「The side panel」): the system's notices, the questions put to him, the checks
 * left to him on items whose work is done and the held items with what each waits for, read once for every place that
 * shows them. Those the reader marked important stand first among their own kind. The count takes a held item only
 * once every moment it waits for has ended, since then it waits on a decision alone, and only the notices the reader
 * has not marked read. */
export interface OwnerNotices {
  system: ComputedRef<SystemNotice[]>;
  /** Reads the accounts the system's notices come from again. */
  rereadSystem: () => void;
  questions: ComputedRef<QuestionCard[]>;
  checks: ComputedRef<OwnerCheck[]>;
  held: ComputedRef<HeldItem[]>;
  count: ComputedRef<number>;
  /** Whether a notice, by its key, is one the reader has not marked read. */
  unread: (key: string) => boolean;
  /** Marks every notice in the list read and answers how many were unread; throws where it could not be kept. */
  readAll: () => Promise<number>;
  /** Whether the reader marked a notice important, by its key. */
  important: (key: string) => boolean;
  /** Whether the kept marks have come, before which none can be changed. */
  markable: ComputedRef<boolean>;
  /** Marks or unmarks a notice as important; throws where it could not be kept. */
  mark: (key: string) => Promise<void>;
}

export function useOwnerNotices(t: Translate): OwnerNotices {
  const { open } = useOpenQuestions(t);
  const { checks } = useOwnerChecks();
  const { held } = useHeldItems();
  const system = useSystemNotices();
  const reads = useNoticeReads();
  const marks = useNoticeMarks();
  const keys = computed(() => noticeKeys(system.notices.value, open.value, checks.value, held.value));
  const important = (key: string): boolean => marks.marks.value.includes(key);
  // Every row a mark can stand on, a held item still waiting among them.
  const listed = computed(() => [
    ...open.value.map((question) => `q:${question.id}`),
    ...checks.value.map((check) => `c:${check.id}`),
    ...held.value.map((item) => `h:${item.id}`)
  ]);
  // Nothing is unread before the marks kept are known, so the lists that arrive first never flash the whole count.
  const count = computed(() => (reads.settled.value ? unreadCount(keys.value, reads.read.value) : 0));

  async function readAll(): Promise<number> {
    const marked = count.value;

    await reads.readAll(keys.value);

    return marked;
  }

  return {
    system: system.notices,
    rereadSystem: system.reread,
    questions: computed(() => markedFirst(open.value, (question) => important(`q:${question.id}`))),
    checks: computed(() => markedFirst(checks.value, (check) => important(`c:${check.id}`))),
    held: computed(() => markedFirst(held.value, (item) => important(`h:${item.id}`))),
    count,
    unread: (key) => reads.settled.value && !reads.read.value.includes(key),
    readAll,
    important,
    markable: computed(() => marks.settled.value),
    mark: (key) => marks.toggle(key, listed.value)
  };
}

/** The page the artifacts tab shows, a share page or a marked link's, none before one is opened. */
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

/** The message a room embedded in a screen hands a share page a link in it opened to the console framing it, `href`
 * and `title` beside it (docs/web.md, 「A room embedded」). */
export const SHARE_MESSAGE = "bmo-share-page";

/** The attribute that leaves a link to a share page to the browser, as a link meant to leave the side panel does,
 * such as one that opens the page in a new tab. */
export const SHARE_LEAVES_SIDE = "data-leaves-side";

/** The attribute that marks a link to another of the console's addresses to open in the side panel rather than go
 * there, as a document a screen lists does. */
export const OPENS_IN_SIDE = "data-opens-side";

/** The address the artifacts tab frames: a share page as it stands, any other console page asked embedded. */
export function framedInSide(href: string, origin: string, base: string): string {
  if (sharePage(href, origin, base)) return href;

  const url = new URL(href, origin);

  url.searchParams.set("embed", "1");

  return url.href;
}

/** A press on a link to a share page anywhere in the console, or on a link marked to open in the side panel, opens it
 * in the artifacts tab, the drawer opened for it where the side panel is not beside the page; so does a share page an
 * embedded room hands up. */
export function useShareLinksInSide(openDrawer: () => void): void {
  const share = useSideShare();
  const tab = useSideTab();
  const base = useRuntimeConfig().app.baseURL;

  function open(href: string, title: string): void {
    share.value = { href, title };
    if (!shareInLent()) tab.value = "artifacts";
    openDrawer();
  }

  function handed(event: MessageEvent): void {
    const data = event.data as { kind?: unknown; href?: unknown; title?: unknown } | null;

    if (event.origin !== window.location.origin || data === null || typeof data !== "object" || data.kind !== SHARE_MESSAGE) return;
    if (typeof data.href !== "string" || !sharePage(data.href, window.location.origin, base)) return;

    open(data.href, typeof data.title === "string" && data.title !== "" ? data.title : data.href);
  }

  function pressed(event: MouseEvent): void {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;

    const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;

    if (link === null || link.hasAttribute(SHARE_LEAVES_SIDE)) return;

    const marked = link.hasAttribute(OPENS_IN_SIDE) && link.origin === window.location.origin;

    if (!marked && !sharePage(link.href, window.location.origin, base)) return;

    event.preventDefault();
    open(link.href, link.textContent?.trim() || link.href);
  }

  onMounted(() => {
    document.addEventListener("click", pressed, true);
    window.addEventListener("message", handed);
  });
  onBeforeUnmount(() => {
    document.removeEventListener("click", pressed, true);
    window.removeEventListener("message", handed);
  });
}
