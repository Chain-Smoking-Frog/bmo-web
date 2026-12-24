import { joinURL, withLeadingSlash, withoutBase, withTrailingSlash } from "ufo";

import { exactMessageIdOf } from "./message-ids";

import type { ExactMessageId } from "./types";

export const ORGANIZATION_PATH = "/organization";

/** The node of the administrator's tree standing for the platform itself, above every company, and the value of
 * `?company=` that chooses it (docs/web.md, 「System and organisation」). */
export const PLATFORM_NODE = "platform";

// The platform's logins and keys in an address: the organisation screen's supply page with the platform chosen, at that
// tab (docs/web.md, 「System and organisation」, the supply page).
export const ACCOUNTS_ADDRESS = `${ORGANIZATION_PATH}?company=${PLATFORM_NODE}&tab=supply-credentials`;

// Where a notification goes when it is pressed. The server writes these into a push and the
// browser opens them, so both sides read the one set of rules rather than each spelling out
// paths of its own.
//
// The console lives under one base path, the one its configuration names as `app.baseURL`
// (docs/web.md, 「Where it opens」), in the browser's address and in the service worker's scope
// alike. Every address below is built under the base its caller reads from that configuration, so
// none of them names a base of its own.

// The base as the manifest and a service worker's scope write it: beginning and ending with a slash.
export function consoleBase(baseURL: string): string {
  return withTrailingSlash(withLeadingSlash(baseURL));
}

// An address the browser opened, as a route inside the app: the router already works below the
// base, so the base is taken off. An address outside the base is handed on as it is.
export function routeOf(baseURL: string, address: string): string {
  return withoutBase(address, consoleBase(baseURL));
}

// The owner's room, which is where the queue's panel stands. A console that does not know which
// chat is theirs opens the home page instead — every room is one press from there, and a guessed
// number would open somebody else's room.
export function ownerRoomPath(baseURL: string, ownerChatId: number | null): string {
  return ownerChatId === null ? consoleBase(baseURL) : roomPath(baseURL, ownerChatId);
}

// One room's screen.
export function roomPath(baseURL: string, chatId: number): string {
  return joinURL(consoleBase(baseURL), roomRoute(chatId));
}

// One item of the queue, with the panel opened on it. The panel reads the number off the address
// and opens that row, so a notification about a question or a report lands on the thing it is
// about rather than on a list to search through.
export function todoPath(baseURL: string, ownerChatId: number | null, todoId: number): string {
  return `${ownerRoomPath(baseURL, ownerChatId)}?todo=${todoId}`;
}

// One question on the room its card is answered in: the room reads the number off the address, unfolds the questions
// window and brings that card into view. Where the room is not known the question's item opens instead, the other place
// its card stands, and a question asked with no item opens the home page.
export function questionPath(baseURL: string, room: number | null, question: { id: number; todoId: number }): string {
  if (room !== null) return joinURL(consoleBase(baseURL), questionRoute(room, question.id));

  return question.todoId === 0 ? consoleBase(baseURL) : todoPath(baseURL, null, question.todoId);
}

// The same question as a route inside the app.
export function questionRoute(room: number, id: number): string {
  return `${roomRoute(room)}?question=${id}`;
}

// The question an address names; anything that is not a whole positive number names none.
export function questionOfQuery(value: unknown): number | null {
  return positiveQueryId(value);
}

// The item a path names, for the panel reading its own address back. Anything that is not a
// whole positive number names no item.
export function todoOfQuery(value: unknown): number | null {
  return positiveQueryId(value);
}

// Query values are decimal text, not the permissive numeric prefixes accepted by parseInt.
function positiveQueryId(value: unknown): number | null {
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) return null;
  const id = Number(value);

  return Number.isSafeInteger(id) ? id : null;
}

// The same room as a route inside the app rather than as an address. The router already works
// below the console's own base, so handing it a path that carries the base puts it on twice and
// the screen lands nowhere. Anything outside the app — a notification the browser opens — wants
// the full address instead, which is what the one above is for.
export function roomRoute(chatId: number): string {
  return `/rooms/${chatId}`;
}

// The message an address names by its exact id, for a room reading its own address back. A room numbers its
// messages from both ends — Telegram's above zero, the archive's own below it — so either is one.
export function messageOfQuery(value: unknown): ExactMessageId | null {
  const id = typeof value === "string" ? exactMessageIdOf(value) : null;

  return id === "0" ? null : id;
}
