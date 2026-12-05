import { getRequestURL, removeResponseHeader, setResponseHeader, setResponseHeaders } from "h3";

import { embeddedRoomPage } from "../../app/domain/room-embed";
import { shareAddressOf } from "../utils/share-heads";

import type { H3Event } from "h3";

// The lines every answer of the console carries for the browser (docs/web.md, 「Access」): a file is read as the type
// it is answered as, an address of the console reaches no other site as a referrer, and no other site frames a
// console page. Strict transport is the reverse proxy's to set.

/** The console's own lines, by the name each is answered under. */
export const CONSOLE_HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "same-origin",
  "content-security-policy": "frame-ancestors 'none'"
} as const;

/** The framing an embedded room's page and a share page carry, which the console alone may frame (docs/web.md,
 * 「Access」). */
export const EMBEDDED_ROOM_FRAMING = "frame-ancestors 'self'";

// A request's path read under the console's base path.
function underBase(url: URL, base: string): string {
  const root = base.replace(/\/+$/, "");

  return root !== "" && url.pathname.startsWith(`${root}/`) ? url.pathname.slice(root.length) : url.pathname;
}

/** Whether a request asks a room's page embedded (docs/web.md, 「A room embedded」), its path read under the
 * console's base path. */
export function embeddedRoom(url: URL, base: string): boolean {
  return embeddedRoomPage(underBase(url, base), url.searchParams.getAll("embed"));
}

/** Whether a request asks a share page, which the side panel's artifacts tab frames (docs/web.md, 「The side
 * panel」). */
export function sharePageAsked(url: URL, base: string): boolean {
  return shareAddressOf(underBase(url, base)) !== null;
}

// The console's base path, as the server's settings name it; the root where none is read, as in a test of the hook.
function consoleBase(): string {
  return typeof useRuntimeConfig === "function" ? useRuntimeConfig().app.baseURL : "/";
}

/** Sets the console's lines on an answer as its request arrives, so a line the route sets after — a relayed unit's
 * own — stands in place of the console's; an embedded room's page may be framed by the console. */
export function standConsoleHeaders(event: H3Event): void {
  setResponseHeaders(event, CONSOLE_HEADERS);

  const url = getRequestURL(event);

  if (embeddedRoom(url, consoleBase()) || sharePageAsked(url, consoleBase())) setResponseHeader(event, "content-security-policy", EMBEDDED_ROOM_FRAMING);
}

/** Takes off the name of the framework that drew an answer, which the page renderer sets as it draws. */
export function dropPoweredBy(event: H3Event): void {
  removeResponseHeader(event, "x-powered-by");
}

/** The hooks the two lines stand on, as the server's app carries them. */
export interface ResponseHooks {
  hook(name: "request" | "beforeResponse", run: (event: H3Event) => void): unknown;
}

/** Stands the console's lines on the server's request hook and the framework's name's removal on its response hook. */
export function standResponseHeaders(nitro: { hooks: ResponseHooks }): void {
  nitro.hooks.hook("request", standConsoleHeaders);
  nitro.hooks.hook("beforeResponse", dropPoweredBy);
}

export default defineNitroPlugin(standResponseHeaders);
