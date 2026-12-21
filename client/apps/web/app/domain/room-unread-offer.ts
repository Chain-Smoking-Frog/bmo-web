import { onScopeDispose, provide, reactive, readonly, watch } from "vue";

import { useLiveRefresh } from "./events";
import { coalesced } from "./sidebar-unread";

// The room unread counts the console offers a screen a unit brings (docs/web.md, 「Sidebar」; bmo-ui's
// `docs/console-bundles.md`, the room unread counts): the signed-in reader's own, kept current from the stream, so a
// bundle draws a count with a room the room list leaves out.

/** The key a screen a unit brings reads the console's room unread counts by. */
export const CONSOLE_ROOM_UNREAD = "bmo-console-room-unread";

type RoomIds = () => readonly (number | string)[];

/** What the console offers: the counts of the rooms a read names, by room id. */
export interface ConsoleRoomUnreadOffer {
  counts: (rooms: RoomIds) => Readonly<Record<string, number>>;
}

/** The counts of every room some screen is asking for, held in one record and read through `read`. */
export function roomUnreadCounts(read: (ids: readonly string[]) => Promise<Record<string, number>>) {
  const asked = new Set<RoomIds>();
  const held = reactive<Record<string, number>>({});
  const wanted = (): string[] => [...new Set([...asked].flatMap((rooms) => rooms().map(String)))];

  const refresh = coalesced(async () => {
    const ids = wanted();

    if (ids.length === 0) return;

    try {
      const answer = await read(ids);

      for (const id of ids) held[id] = answer[id] ?? 0;
    } catch {
      // A console that did not answer leaves every count standing.
    }
  });

  return {
    counts(rooms: RoomIds): Readonly<Record<string, number>> {
      asked.add(rooms);
      onScopeDispose(() => void asked.delete(rooms));
      watch(() => rooms().map(String).join(","), () => void refresh(), { immediate: true });

      return readonly(held);
    },
    holds: (chatId: number): boolean => wanted().includes(String(chatId)),
    refresh
  };
}

/** Offers the counts to every screen under the layout. */
export function provideConsoleRoomUnread(): void {
  const store = roomUnreadCounts((ids) => $fetch<Record<string, number>>("/api/rooms/unread", { query: { rooms: ids.join(",") } }));

  useLiveRefresh(() => void store.refresh(), { on: ["message", "room-read", "room-cleared"], where: (event) => store.holds(event.chatId) });
  provide<ConsoleRoomUnreadOffer>(CONSOLE_ROOM_UNREAD, { counts: store.counts });
}
