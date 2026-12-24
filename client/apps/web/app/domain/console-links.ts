import { secretRequestOfLink } from "../../shared/secret-kinds";
import { screenAt } from "./console-screens";
import { sharePage } from "./side-panel";

import type { ConsoleScreen } from "../../shared/console-bundles";
import type { LentSideTab } from "./side-lend";

// How a pressed link to the console is opened, decided from plain facts about the press and about the page it was
// made on.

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

/** An address read as one of the console's own, null where it stands under none of them. */
export function consoleAddress(href: string, bases: readonly string[], origin: string, baseURL: string): ConsoleAddress | null {
  let url: URL;

  try {
    url = new URL(href);
  } catch {
    return null;
  }

  // The longest base path holding the address, where one base stands below another.
  const root = bases
    .filter((base) => URL.canParse(base))
    .map((base) => new URL(base))
    .filter((own) => own.origin === url.origin)
    .map((own) => own.pathname.replace(/\/*$/, "/"))
    .filter((path) => `${url.pathname}/`.startsWith(path))
    .sort((one, other) => other.length - one.length)[0];

  if (root === undefined) return null;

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
