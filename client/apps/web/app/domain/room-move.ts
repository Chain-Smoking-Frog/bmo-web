import { toUnixSeconds } from "bmo-ui/app/domain/time";

import { TAB_OPENED } from "./room-removal";

import type { BotEvent, ExactMessageId, MovedRoom, ReplyQuote } from "#shared/types";
import type { PickedFile } from "./attachments";
import type { HandedSecret } from "./secret-form";

// A room its chat service gave another number (docs/web.md, 「A room given another number」): which room an event says
// that of, where the room is now, and what a screen on its way there hands the one that takes its place. The words and
// the lines kept in the browser are moved where each is kept (`drafts.ts`, `outbox-store.ts`).

/**
 * The room a `room-moved` event says was given another number, by the number it was under, or null. As with a
 * registration's removal, one from before the tab opened moves nothing.
 */
export function movedRoom(event: BotEvent, openedAt = TAB_OPENED): number | null {
  return event.type === "room-moved" && toUnixSeconds(event.at) >= openedAt ? event.chatId : null;
}

/** Whether a read or a send was refused as one of a room that does not stand. */
export function roomMissing(error: unknown): boolean {
  return (error as { statusCode?: number } | null)?.statusCode === 404;
}

/** Where a room's old number leads and where the message named stands there, or null where it leads nowhere the reader
 * reads. A question that could not be asked fails. */
export async function roomMovedTo(chatId: number, messageId: ExactMessageId | null): Promise<MovedRoom | null> {
  try {
    return await $fetch<MovedRoom>(`/api/rooms/${chatId}/moved`, { query: { at: messageId ?? undefined } });
  } catch (error) {
    if (roomMissing(error)) return null;

    throw error;
  }
}

/** What stands in the input box and is kept nowhere: the files attached and the secrets put in. */
export interface ComposerTray {
  files: PickedFile[];
  handed: HandedSecret[];
}

/** What a screen hands the screen of the room's new number. */
export interface CarriedBox {
  tray: ComposerTray | null;
  reply: ReplyQuote | null;
}

const carried = new Map<number, CarriedBox>();

export function carryBox(chatId: number, box: CarriedBox): void {
  carried.set(chatId, box);
}

/** What was handed to the room's screen, given once. */
export function carriedBox(chatId: number): CarriedBox | null {
  const box = carried.get(chatId) ?? null;

  carried.delete(chatId);

  return box;
}
