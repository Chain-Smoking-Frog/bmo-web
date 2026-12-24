import { secretRequestOfLink } from "../../shared/secret-kinds";
import { screenAt, useConsoleScreens } from "./console-screens";
import { useConsoleBases } from "./secret-form";
import { useLentTabs } from "./side-lend";
import { OPENS_IN_SIDE, SHARE_LEAVES_SIDE, sharePage, sideOpener } from "./side-panel";

import type { ConsoleScreen } from "../../shared/console-bundles";
import type { LentSideTab } from "./side-lend";

// How a pressed link to the console is opened (docs/web.md, 「The side panel」): decided from plain facts about the
// press and about the page it was made on, and carried out by the one handler the app installs.

/** The message a framed page hands a pressed link to the top window by, `href` and `title` beside it. */
export const LINK_MESSAGE = "bmo-link-open";

/** A press on a link, as its anchor and its event read. */
export interface LinkPress {
  /** The address in full. */
  href: string;
  target: string;
  button: number;
  /** Whether Ctrl, Cmd, Shift or Alt was held. */
  modified: boolean;
  /** Whether something already took the press. */
  handled: boolean;
  opensInSide: boolean;
  leavesSide: boolean;
  download: boolean;
  /** Whether it is a link to an item. */
  item: boolean;
  inBubble: boolean;
}

/** The page a link was pressed on. */
export interface LinkPage {
  /** The console's own addresses. */
  bases: readonly string[];
  origin: string;
  baseURL: string;
  /** The route's path, without the base path. */
  path: string;
  signedIn: boolean;
  framed: boolean;
  screens: readonly ConsoleScreen[];
  /** Whether the router has a page at a path. */
  matches: (path: string) => boolean;
  /** Whether something stands that opens the side panel. */
  opener: boolean;
  /** The tabs a screen lends the side panel, null while none does. */
  lent: readonly LentSideTab[] | null;
}

export interface ConsoleAddress {
  /** The address in full, at the origin and base path the console is being read at. */
  href: string;
  /** The router's path. */
  path: string;
  /** The router's path with the address's query and hash. */
  to: string;
}

export type LinkDecision = { way: "leave" } | ({ way: "side" | "go" | "up" } & ConsoleAddress);

const LEAVE: LinkDecision = { way: "leave" };

// The base path of the console's own address an address stands under, the longest where one stands below another.
function consoleRoot(url: URL, bases: readonly string[]): string | null {
  return (
    bases
      .filter((base) => URL.canParse(base))
      .map((base) => new URL(base))
      .filter((own) => own.origin === url.origin)
      .map((own) => own.pathname.replace(/\/*$/, "/"))
      .filter((path) => `${url.pathname}/`.startsWith(path))
      .sort((one, other) => other.length - one.length)[0] ?? null
  );
}

/** Whether an address leads outside the console, as a link that opens in a new tab is read out. */
export function useLeavesConsole(): (href: string) => boolean {
  const bases = useConsoleBases();

  return (href) => !URL.canParse(href) || consoleRoot(new URL(href), bases.value) === null;
}

/** An address read as one of the console's own, null where it stands under none of them. */
export function consoleAddress(href: string, bases: readonly string[], origin: string, baseURL: string): ConsoleAddress | null {
  let url: URL;

  try {
    url = new URL(href);
  } catch {
    return null;
  }

  const root = consoleRoot(url, bases);

  if (root === null) return null;

  const path = `/${url.pathname.slice(root.length)}`;
  const to = `${path}${url.search}${url.hash}`;

  return { href: new URL(`${origin}${baseURL.replace(/\/+$/, "")}${to}`).href, path, to };
}

/** What becomes of a press: left to the browser, opened in the side panel, gone to in this window, or handed to the
 * window framing this one. */
export function linkDecision(press: LinkPress, page: LinkPage): LinkDecision {
  if (press.button !== 0 || press.modified || press.handled || press.leavesSide || press.download || press.item) return LEAVE;

  const address = consoleAddress(press.href, page.bases, page.origin, page.baseURL);

  if (address === null) return LEAVE;

  const share = sharePage(address.href, page.origin, page.baseURL);
  const screen = screenAt(page.screens, address.path);
  const routed = screen !== null || page.matches(address.path);

  // A share page opens in the side panel even where its screen is not among the reader's.
  if (!routed && !share) return LEAVE;
  // The message the link stands in takes a secret request itself.
  if (press.inBubble && secretRequestOfLink(press.href, page.bases) !== null) return LEAVE;
  if (!page.signedIn && !page.framed) return LEAVE;

  if (page.framed) return press.target === "" && address.path === page.path ? LEAVE : { way: "up", ...address };

  const lentShares = page.lent?.some((tab) => tab.shares === true) === true;
  const below = screen?.tabbed === true && address.path.replace(/\/+$/, "") !== screen.screenPath;

  // Lent tabs none of which reads shares leave the panel no place for a page.
  if (page.opener && (page.lent === null || lentShares) && (share || press.opensInSide || (lentShares && below))) {
    return { way: "side", ...address };
  }

  return routed && press.target === "_blank" ? { way: "go", ...address } : LEAVE;
}

/** Installs the one handler of pressed links, and of those framed pages hand up, while the app stands. */
export function useConsoleLinks(): void {
  const router = useRouter();
  const { baseURL } = useRuntimeConfig().app;
  const { loggedIn } = useUserSession();
  const bases = useConsoleBases();
  const screens = useConsoleScreens();
  const lent = useLentTabs();
  const todoOpen = useState<boolean>("todo-open", () => false);

  const decide = (press: LinkPress): LinkDecision =>
    linkDecision(press, {
      bases: bases.value,
      origin: window.location.origin,
      baseURL,
      path: router.currentRoute.value.path,
      signedIn: loggedIn.value,
      framed: window.top !== window,
      screens: screens.value,
      matches: (path) => router.resolve(path).matched.length > 0,
      opener: sideOpener() !== null,
      lent: lent.value
    });

  function carryOut(decision: Exclude<LinkDecision, { way: "leave" }>, title: string): void {
    if (decision.way === "up") {
      window.top?.postMessage({ kind: LINK_MESSAGE, href: decision.href, title }, window.location.origin);
    } else if (decision.way === "side") {
      sideOpener()?.(decision.href, title);
    } else {
      todoOpen.value = false;
      void router.push(decision.to);
    }
  }

  function pressed(event: MouseEvent): void {
    const link = event.target instanceof Element ? event.target.closest("a[href]") : null;

    if (!(link instanceof HTMLAnchorElement)) return;

    const decision = decide({
      href: link.href,
      target: link.target,
      button: event.button,
      modified: event.ctrlKey || event.metaKey || event.shiftKey || event.altKey,
      handled: event.defaultPrevented,
      opensInSide: link.hasAttribute(OPENS_IN_SIDE),
      leavesSide: link.hasAttribute(SHARE_LEAVES_SIDE),
      download: link.hasAttribute("download"),
      item: link.hasAttribute("data-todo"),
      inBubble: link.closest("[data-bubble]") !== null
    });

    if (decision.way === "leave") return;

    event.preventDefault();
    carryOut(decision, link.getAttribute(OPENS_IN_SIDE) || link.textContent?.trim() || link.getAttribute("aria-label") || decision.href);
  }

  function handed(event: MessageEvent): void {
    const data = event.data as { kind?: unknown; href?: unknown; title?: unknown } | null;

    if (window.top !== window || event.origin !== window.location.origin) return;
    if (data?.kind !== LINK_MESSAGE || typeof data.href !== "string") return;

    const address = consoleAddress(data.href, bases.value, window.location.origin, baseURL);

    if (address === null) return;

    const decision = decide({ href: address.href, target: "_blank", button: 0, modified: false, handled: false, opensInSide: false, leavesSide: false, download: false, item: false, inBubble: false });

    // The frame has already taken the press, so what nothing else opens is loaded in this window.
    if (decision.way === "leave") window.location.assign(address.href);
    else carryOut(decision, typeof data.title === "string" && data.title !== "" ? data.title : address.href);
  }

  // Heard as the press goes down the tree, before a handler on the way can stop it.
  onMounted(() => {
    document.addEventListener("click", pressed, true);
    window.addEventListener("message", handed);
  });
  onBeforeUnmount(() => {
    document.removeEventListener("click", pressed, true);
    window.removeEventListener("message", handed);
  });
}
